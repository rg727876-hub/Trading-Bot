import { Decimal } from 'decimal.js';

import {
  calculateMaximumDrawdown,
  calculateMaximumDrawdownPercent,
} from '../analytics/drawdown.js';
import { calculatePerformanceMetrics, type PerformanceMetrics } from '../analytics/metrics.js';
import { EntryPlanner, type EntryPlanConfig } from '../execution/entry-planner.js';
import {
  PaperTradingEngine,
  type PaperTrade,
  type PaperTradingConfig,
} from '../execution/paper-trading.js';
import type { Candle } from '../market/candle.js';
import type { Signal, Strategy } from '../strategies/strategy.js';

export interface BacktestConfig extends PaperTradingConfig, EntryPlanConfig {}

export interface BacktestResult {
  equityCurve: Decimal[];
  finalBalance: Decimal;
  initialBalance: Decimal;
  maxDrawdown: Decimal;
  /** Largest peak-to-trough equity decline, as a percentage of the peak. */
  maxDrawdownPercent: Decimal;
  metrics: PerformanceMetrics;
  /** (final − initial) / initial × 100. */
  totalReturnPercent: Decimal;
  trades: readonly PaperTrade[];
}

export class BacktestDataError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'BacktestDataError';
  }
}

/**
 * Evaluates signals from prior candles and executes only on the next candle's
 * opening price. This makes future candle data unavailable to strategy logic.
 */
export class BacktestEngine {
  private readonly planner: EntryPlanner;

  public constructor(
    private readonly strategy: Strategy,
    private readonly config: BacktestConfig,
  ) {
    this.planner = new EntryPlanner(config);
  }

  public run(candles: readonly Candle[]): BacktestResult {
    assertValidDataset(candles);
    const paper = new PaperTradingEngine(this.config);
    const equityCurve: Decimal[] = [];
    const signalAt = this.createSignalSource(candles);

    for (let index = 0; index < candles.length; index += 1) {
      const candle = candles[index] as Candle;
      if (paper.processCandle(candle) !== undefined) {
        equityCurve.push(paper.balance);
        continue;
      }

      if (index > 0) {
        // Signal from candles[0..index−1], executed at this candle's open.
        const signal = signalAt(index - 1);
        if (signal.action === 'SELL' && paper.position !== undefined) {
          paper.closePosition({
            price: candle.open,
            reason: 'SIGNAL',
            timestamp: candle.timestamp,
          });
        }
        if (signal.action === 'BUY' && paper.position === undefined) {
          this.openRiskApprovedPosition(paper, signal, candle);
          // The rest of the entry candle can already hit the stop or target.
          paper.processCandle(candle);
        }
      }

      equityCurve.push(paper.equity(candle.close));
    }

    const finalCandle = candles[candles.length - 1];
    if (paper.position !== undefined && finalCandle !== undefined) {
      paper.closePosition({
        price: finalCandle.close,
        reason: 'BACKTEST_END',
        timestamp: finalCandle.timestamp,
      });
      equityCurve.push(paper.balance);
    }

    const initialBalance = new Decimal(this.config.initialBalance);
    const trades = paper.trades;
    return {
      equityCurve,
      finalBalance: paper.balance,
      initialBalance,
      maxDrawdown: calculateMaximumDrawdown(equityCurve),
      maxDrawdownPercent: calculateMaximumDrawdownPercent(equityCurve),
      metrics: calculatePerformanceMetrics(trades),
      totalReturnPercent: initialBalance.isZero()
        ? new Decimal(0)
        : paper.balance.minus(initialBalance).div(initialBalance).mul(100),
      trades,
    };
  }

  /** Uses the strategy's O(n) series when available, else evaluates each prefix. */
  private createSignalSource(candles: readonly Candle[]): (index: number) => Signal {
    const series = this.strategy.evaluateSeries?.(candles);
    if (series !== undefined) return (index) => series[index] as Signal;
    return (index) => this.strategy.evaluate(candles.slice(0, index + 1));
  }

  private openRiskApprovedPosition(paper: PaperTradingEngine, signal: Signal, candle: Candle) {
    const plan = this.planner.plan({
      availableBalance: paper.balance,
      botStatus: 'RUNNING',
      entryPrice: candle.open,
      openPositions: paper.openPositionCount,
      signal,
      timestamp: candle.timestamp,
    });
    if (plan.approved) paper.openPosition(plan.order);
  }
}

function assertValidDataset(candles: readonly Candle[]): void {
  for (let index = 1; index < candles.length; index += 1) {
    const previous = candles[index - 1] as Candle;
    const current = candles[index] as Candle;
    if (current.timestamp.getTime() <= previous.timestamp.getTime()) {
      throw new BacktestDataError('Backtest candles must be strictly chronological.');
    }
    if (current.symbol !== previous.symbol || current.timeframe !== previous.timeframe) {
      throw new BacktestDataError('Backtest candles must belong to one market and timeframe.');
    }
  }
}
