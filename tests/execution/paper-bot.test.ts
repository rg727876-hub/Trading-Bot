import { describe, expect, it, vi } from 'vitest';

import { type BotJournal, PaperTradingBot } from '../../src/execution/paper-bot.js';
import { createCandle } from '../../src/market/candle.js';
import type { Signal, SignalAction, Strategy } from '../../src/strategies/strategy.js';

const candle = (hour: number, close = 100, low = close - 1, high = close + 1) =>
  createCandle({
    close: close.toString(),
    high: high.toString(),
    low: low.toString(),
    open: close.toString(),
    symbol: 'BTCUSDT',
    timeframe: '1h',
    timestamp: new Date(Date.UTC(2026, 0, 1, hour)),
    volume: '1',
  });

class ScriptedStrategy implements Strategy {
  public action: SignalAction = 'HOLD';
  public evaluate(candles: readonly ReturnType<typeof candle>[]): Signal {
    const latest = candles[candles.length - 1]!;
    return {
      action: this.action,
      metadata: {},
      symbol: latest.symbol,
      timestamp: latest.timestamp,
    };
  }
}

const settings = {
  feeRate: '0',
  initialBalance: '1000',
  maxOpenPositions: 1 as const,
  riskPerTrade: '0.01',
  riskReward: '2',
  stopLossPercentage: '0.05',
};

function memoryJournal(): BotJournal & { events: string[] } {
  const events: string[] = [];
  return {
    events,
    recordBalance: async () => undefined,
    recordEvent: async (event) => void events.push(event.type),
    recordTrade: async () => undefined,
  };
}

function createBot(strategy = new ScriptedStrategy(), journal = memoryJournal()) {
  const bot = new PaperTradingBot({
    journal,
    settings,
    strategy,
    symbol: 'BTCUSDT',
    timeframe: '1h',
  });
  return { bot, journal, strategy };
}

describe('PaperTradingBot', () => {
  it('uses the first batch only as warm-up history and never trades on it', async () => {
    const { bot, strategy } = createBot();
    strategy.action = 'BUY';
    bot.start();

    await bot.ingest([candle(0), candle(1), candle(2)]);

    expect(bot.paper.position).toBeUndefined();
    expect(bot.lastSignal?.action).toBe('BUY');
    expect(bot.history).toHaveLength(3);
  });

  it('opens a risk-approved position at the close of a new candle while running', async () => {
    const { bot, journal, strategy } = createBot();
    await bot.ingest([candle(0)]);
    bot.start();
    strategy.action = 'BUY';

    await bot.ingest([candle(0), candle(1, 100)]);

    expect(bot.paper.position).toMatchObject({ symbol: 'BTCUSDT' });
    expect(bot.paper.position?.entryPrice.toString()).toBe('100');
    expect(bot.paper.position?.quantity.toString()).toBe('2');
    expect(journal.events).toEqual(['BOT_STARTED', 'SIGNAL_GENERATED', 'TRADE_OPENED']);
  });

  it('ignores candles it has already processed', async () => {
    const { bot } = createBot();
    await bot.ingest([candle(0), candle(1)]);

    expect(await bot.ingest([candle(0), candle(1)])).toEqual({ processed: 0 });
    expect(await bot.ingest([candle(1), candle(2)])).toEqual({ processed: 1 });
  });

  it('does not open positions while paused but still enforces the stop loss', async () => {
    const { bot, journal, strategy } = createBot();
    await bot.ingest([candle(0)]);
    bot.start();
    strategy.action = 'BUY';
    await bot.ingest([candle(1, 100)]);
    bot.pause();

    await bot.ingest([candle(2, 94, 93, 95)]);
    expect(bot.paper.trades[0]).toMatchObject({ exitReason: 'STOP_LOSS' });

    await bot.ingest([candle(3, 94)]);
    expect(bot.paper.position).toBeUndefined();
    expect(journal.events).toContain('STOP_LOSS_TRIGGERED');
  });

  it('closes the position on a SELL signal while running', async () => {
    const { bot, strategy } = createBot();
    await bot.ingest([candle(0)]);
    bot.start();
    strategy.action = 'BUY';
    await bot.ingest([candle(1, 100)]);
    strategy.action = 'SELL';

    await bot.ingest([candle(2, 103)]);

    expect(bot.paper.trades[0]).toMatchObject({ exitReason: 'SIGNAL' });
    expect(bot.paper.trades[0]?.profitLoss.toString()).toBe('6');
  });

  it('tracks mark-to-market equity and drawdown', async () => {
    const { bot, strategy } = createBot();
    await bot.ingest([candle(0)]);
    bot.start();
    strategy.action = 'BUY';
    await bot.ingest([candle(1, 100)]);
    strategy.action = 'HOLD';
    await bot.ingest([candle(2, 98, 97, 99)]);

    expect(bot.equity.toString()).toBe('996');
    expect(bot.maxDrawdown.toString()).toBe('4');
  });

  it('reports journal failures without interrupting trading', async () => {
    const onError = vi.fn();
    const journal = { ...memoryJournal(), recordEvent: vi.fn().mockRejectedValue(new Error('db')) };
    const strategy = new ScriptedStrategy();
    const bot = new PaperTradingBot({
      journal,
      onError,
      settings,
      strategy,
      symbol: 'BTCUSDT',
      timeframe: '1h',
    });
    await bot.ingest([candle(0)]);
    bot.start();
    strategy.action = 'BUY';

    await expect(bot.ingest([candle(1)])).resolves.toEqual({ processed: 1 });
    await bot.flush();
    expect(bot.paper.position).toBeDefined();
    expect(onError).toHaveBeenCalled();
  });
});
