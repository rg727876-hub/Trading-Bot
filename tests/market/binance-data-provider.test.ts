import { describe, expect, it, vi } from 'vitest';

import {
  BinanceMarketDataProvider,
  MarketDataUnavailableError,
} from '../../src/market/binance-data-provider.js';

const hour = 3_600_000;
const kline = (openTime: number, close: string) => [
  openTime,
  '100',
  '110',
  '90',
  close,
  '12.5',
  openTime + hour - 1,
  '0',
  1,
  '0',
  '0',
  '0',
];

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('BinanceMarketDataProvider', () => {
  it('requests public klines and returns only closed candles', async () => {
    const now = 3 * hour + 10;
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        jsonResponse([kline(hour, '101'), kline(2 * hour, '102'), kline(3 * hour, '103')]),
      );
    const provider = new BinanceMarketDataProvider({ clock: () => now, limit: 3, transport });

    const candles = await provider.getCandles({ symbol: 'BTCUSDT', timeframe: '1h' });

    expect(transport).toHaveBeenCalledWith(
      'https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=3',
      expect.objectContaining({ method: 'GET' }),
    );
    // The third candle is still forming at `now`, so it is excluded.
    expect(candles.map((candle) => candle.close.toString())).toEqual(['101', '102']);
    expect(candles[0]).toMatchObject({ symbol: 'BTCUSDT', timeframe: '1h' });
    expect(candles[0]?.timestamp).toEqual(new Date(hour));
  });

  it('rejects an unsupported timeframe without calling the network', async () => {
    const transport = vi.fn<typeof fetch>();
    const provider = new BinanceMarketDataProvider({ transport });

    await expect(provider.getCandles({ symbol: 'BTCUSDT', timeframe: '7m' })).rejects.toThrow(
      MarketDataUnavailableError,
    );
    expect(transport).not.toHaveBeenCalled();
  });

  it.each([
    ['an HTTP error', jsonResponse({ code: -1121 }, 400)],
    ['a malformed payload', jsonResponse([['bad']])],
  ])('reports %s as unavailable market data', async (_, response) => {
    const provider = new BinanceMarketDataProvider({
      transport: vi.fn<typeof fetch>().mockResolvedValue(response),
    });

    await expect(provider.getCandles({ symbol: 'BTCUSDT', timeframe: '1h' })).rejects.toThrow(
      MarketDataUnavailableError,
    );
  });
});
