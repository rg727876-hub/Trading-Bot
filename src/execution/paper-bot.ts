import { Decimal } from 'decimal.js';

import { calculateMaximumDrawdown } from '../analytics/drawdown.js';
import type { TradingSettings } from '../config/env.js';
import type { Candle } from '../market/candle.js';
import type { BotStatus } from '../risk/risk-manager.js';
import type { Signal, Strategy } from '../strategies/strategy.js';
import { EntryPlanner } from './entry-planner.js';
import { type PaperTrade, PaperTradingEngine } from './paper-trading.js';

export type BotJournalEventType =
  | 'BOT_STARTED'
  | 'BOT_PAUSED'
  | 'BOT_STOPPED'
  | 'SIGNAL_GENERATED'
  | 'TRADE_OPENED'
  | 'TRADE_CLOSED'
  | 'STOP_LOSS_TRIGGERED'
  | 'TAKE_PROFIT_TRIGGERED';

export interface BotJournalEvent {
  message: string;
  metadata?: Record<string, string>;
  symbol?: string;
  type: BotJournalEventType;
}

/** Where the bot records what happened; failures never interrupt trading. */
export interface BotJournal {
  recordBalance(snapshot: { balance: Decimal; equity: Decimal; timestamp: Date }): Promise<void>;
  recordEvent(event: BotJournalEvent): Promise<void>;
  recordTrade(trade: PaperTrade): Promise<void>;
}

export interface PaperTradingBotOptions {
  journal?: BotJournal;
  /** Overrides settings.initialBalance, e.g. with a balance restored from the journal. */
  initialBalance?: Decimal.Value;
  /** Keeps memory bounded; must exceed the strategy's warm-up length. */
  maxHistory?: number;
  onError?: (error: unknown) => void;
  settings: TradingSettings;
  strategy: Strategy;
  symbol: string;
  timeframe: string;
}

/**
 * Live paper-trading loop driven by closed candles. The first batch only warms
 * up indicator history. Afterwards, every new candle is checked for protective
 * exits, then evaluated; entries and signal exits fill at that candle's close
 * and only happen while RUNNING. Open positions keep their stop and target
 * while PAUSED or STOPPED.
 */
export class PaperTradingBot {
  public readonly paper: PaperTradingEngine;
  public readonly symbol: string;
  public readonly timeframe: string;
  private readonly candles: Candle[] = [];
  private readonly equityCurve: Decimal[];
  private readonly maxHistory: number;
  private readonly planner: EntryPlanner;
  private botStatus: BotStatus = 'STOPPED';
  private latestSignal: Signal | undefined;
  private pending: Promise<void> = Promise.resolve();
  private warmedUp = false;

  public constructor(private readonly options: PaperTradingBotOptions) {
    this.symbol = options.symbol;
    this.timeframe = options.timeframe;
    this.maxHistory = options.maxHistory ?? 500;
    this.paper = new PaperTradingEngine({
      feeRate: options.settings.feeRate,
      initialBalance: options.initialBalance ?? options.settings.initialBalance,
    });
    this.planner = new EntryPlanner(options.settings);
    this.equityCurve = [this.paper.balance];
  }

  public get status(): BotStatus {
    return this.botStatus;
  }

  public get lastSignal(): Signal | undefined {
    return this.latestSignal;
  }

  public get history(): readonly Candle[] {
    return this.candles;
  }

  public get equity(): Decimal {
    const last = this.candles[this.candles.length - 1];
    return last === undefined ? this.paper.balance : this.paper.equity(last.close);
  }

  public get maxDrawdown(): Decimal {
    return calculateMaximumDrawdown(this.equityCurve);
  }

  public get equityHistory(): readonly Decimal[] {
    return this.equityCurve;
  }

  public start(): void {
    this.setStatus('RUNNING', 'BOT_STARTED');
  }

  public pause(): void {
    this.setStatus('PAUSED', 'BOT_PAUSED');
  }

  public stop(): void {
    this.setStatus('STOPPED', 'BOT_STOPPED');
  }

  /** Processes closed candles newer than the last one seen; returns how many were new. */
  public async ingest(batch: readonly Candle[]): Promise<{ processed: number }> {
    const lastSeen = this.candles[this.candles.length - 1]?.timestamp.getTime() ?? -Infinity;
    const fresh = batch
      .filter((candle) => candle.symbol === this.symbol && candle.timeframe === this.timeframe)
      .filter((candle) => candle.timestamp.getTime() > lastSeen)
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    if (!this.warmedUp) {
      this.appendHistory(fresh);
      this.warmedUp = fresh.length > 0;
      if (this.candles.length > 0) this.latestSignal = this.options.strategy.evaluate(this.candles);
      return { processed: fresh.length };
    }

    for (const candle of fresh) this.processCandle(candle);
    await this.flush();
    return { processed: fresh.length };
  }

  /** Resolves once every queued journal write has finished. */
  public async flush(): Promise<void> {
    await this.pending;
  }

  private processCandle(candle: Candle): void {
    const protectiveExit = this.paper.processCandle(candle);
    if (protectiveExit !== undefined) {
      const type =
        protectiveExit.exitReason === 'STOP_LOSS' ? 'STOP_LOSS_TRIGGERED' : 'TAKE_PROFIT_TRIGGERED';
      this.recordClosedTrade(protectiveExit, type);
    }

    this.appendHistory([candle]);
    const signal = this.options.strategy.evaluate(this.candles);
    this.latestSignal = signal;

    if (this.botStatus === 'RUNNING' && signal.action !== 'HOLD') {
      this.record({
        message: `${signal.action} signal`,
        metadata: signal.metadata,
        symbol: signal.symbol,
        type: 'SIGNAL_GENERATED',
      });
      if (signal.action === 'SELL' && this.paper.position !== undefined) {
        const trade = this.paper.closePosition({
          price: candle.close,
          reason: 'SIGNAL',
          timestamp: candle.timestamp,
        });
        this.recordClosedTrade(trade, 'TRADE_CLOSED');
      }
      if (
        signal.action === 'BUY' &&
        this.paper.position === undefined &&
        protectiveExit === undefined
      ) {
        this.openPosition(signal, candle);
      }
    }

    this.equityCurve.push(this.paper.equity(candle.close));
  }

  private openPosition(signal: Signal, candle: Candle): void {
    const plan = this.planner.plan({
      availableBalance: this.paper.balance,
      botStatus: this.botStatus,
      entryPrice: candle.close,
      openPositions: this.paper.openPositionCount,
      signal,
      timestamp: candle.timestamp,
    });
    if (!plan.approved) return;

    const position = this.paper.openPosition(plan.order);
    this.record({
      message: `Opened ${position.quantity.toString()} @ ${position.entryPrice.toString()}`,
      metadata: {
        quantity: position.quantity.toString(),
        stopLoss: position.stopLoss.toString(),
        takeProfit: position.takeProfit.toString(),
      },
      symbol: position.symbol,
      type: 'TRADE_OPENED',
    });
  }

  private recordClosedTrade(trade: PaperTrade, type: BotJournalEventType): void {
    const pnl = trade.profitLoss.toString();
    this.record({
      message: `Closed @ ${trade.exitPrice.toString()} (${trade.exitReason}), P&L ${pnl}`,
      metadata: { exitReason: trade.exitReason, profitLoss: pnl },
      symbol: trade.symbol,
      type,
    });
    const balance = this.paper.balance;
    this.enqueue(async (journal) => {
      await journal.recordTrade(trade);
      await journal.recordBalance({ balance, equity: balance, timestamp: trade.exitTime });
    });
  }

  private setStatus(status: BotStatus, type: BotJournalEventType): void {
    if (this.botStatus === status) return;
    this.botStatus = status;
    this.record({ message: `Paper bot ${status.toLowerCase()}`, symbol: this.symbol, type });
  }

  private record(event: BotJournalEvent): void {
    this.enqueue((journal) => journal.recordEvent(event));
  }

  /** Journal writes run in order, one at a time, and never throw into trading code. */
  private enqueue(write: (journal: BotJournal) => Promise<void>): void {
    const journal = this.options.journal;
    if (journal === undefined) return;
    this.pending = this.pending.then(() =>
      write(journal).catch((error: unknown) => this.options.onError?.(error)),
    );
  }

  private appendHistory(candles: readonly Candle[]): void {
    this.candles.push(...candles);
    if (this.candles.length > this.maxHistory) {
      this.candles.splice(0, this.candles.length - this.maxHistory);
    }
  }
}
