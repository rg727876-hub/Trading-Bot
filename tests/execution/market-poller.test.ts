import { afterEach, describe, expect, it, vi } from 'vitest';

import { startMarketPolling } from '../../src/execution/market-poller.js';
import { PaperTradingBot } from '../../src/execution/paper-bot.js';
import { defaultTradingSettings } from '../../src/config/defaults.js';
import { createCandle } from '../../src/market/candle.js';
import { EmaRsiMacdStrategy } from '../../src/strategies/ema-rsi-macd.strategy.js';

const candle = (hour: number) =>
  createCandle({
    close: '100',
    high: '101',
    low: '99',
    open: '100',
    symbol: 'BTCUSDT',
    timeframe: '1h',
    timestamp: new Date(Date.UTC(2026, 0, 1, hour)),
    volume: '1',
  });

const createBot = () =>
  new PaperTradingBot({
    settings: defaultTradingSettings,
    strategy: new EmaRsiMacdStrategy(),
    symbol: 'BTCUSDT',
    timeframe: '1h',
  });

afterEach(() => {
  vi.useRealTimers();
});

describe('startMarketPolling', () => {
  it('polls immediately, then on every interval, feeding the bot new candles', async () => {
    vi.useFakeTimers();
    const bot = createBot();
    const getCandles = vi
      .fn()
      .mockResolvedValueOnce([candle(0)])
      .mockResolvedValueOnce([candle(0), candle(1)]);

    const poller = startMarketPolling({ bot, intervalMs: 60_000, provider: { getCandles } });
    await vi.advanceTimersByTimeAsync(0);
    expect(bot.history).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(bot.history).toHaveLength(2);
    expect(getCandles).toHaveBeenCalledWith({ symbol: 'BTCUSDT', timeframe: '1h' });

    await poller.stop();
  });

  it('reports provider errors and keeps polling', async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const getCandles = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([candle(0)]);

    const poller = startMarketPolling({
      bot: createBot(),
      intervalMs: 1_000,
      onError,
      provider: { getCandles },
    });
    await vi.advanceTimersByTimeAsync(1_000);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(getCandles).toHaveBeenCalledTimes(2);
    await poller.stop();
  });
});
