import { z } from 'zod';

import { SUPPORTED_TIMEFRAMES } from '../config/env.js';
import { type Candle, createCandle } from './candle.js';
import type { MarketDataProvider, MarketDataQuery } from './market-data.js';

export class MarketDataUnavailableError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'MarketDataUnavailableError';
  }
}

const klineSchema = z
  .tuple([
    z.number().int(), // open time (ms)
    z.string(), // open
    z.string(), // high
    z.string(), // low
    z.string(), // close
    z.string(), // volume
    z.number().int(), // close time (ms)
  ])
  .rest(z.unknown());
const klinesSchema = z.array(klineSchema);

export interface BinanceMarketDataOptions {
  baseUrl?: string;
  clock?: () => number;
  limit?: number;
  transport?: typeof fetch;
}

/**
 * Read-only adapter for Binance's public kline endpoint. It needs no API key
 * and has no order functionality; candles still forming are discarded.
 */
export class BinanceMarketDataProvider implements MarketDataProvider {
  private readonly baseUrl: string;
  private readonly clock: () => number;
  private readonly limit: number;
  private readonly transport: typeof fetch;

  public constructor(options: BinanceMarketDataOptions = {}) {
    this.baseUrl = options.baseUrl ?? 'https://api.binance.com';
    this.clock = options.clock ?? Date.now;
    this.limit = options.limit ?? 300;
    this.transport = options.transport ?? fetch;
  }

  public async getCandles(query: MarketDataQuery): Promise<readonly Candle[]> {
    if (!(SUPPORTED_TIMEFRAMES as readonly string[]).includes(query.timeframe)) {
      throw new MarketDataUnavailableError(`Unsupported timeframe "${query.timeframe}".`);
    }

    const url = new URL('/api/v3/klines', this.baseUrl);
    url.searchParams.set('symbol', query.symbol);
    url.searchParams.set('interval', query.timeframe);
    url.searchParams.set('limit', String(this.limit));
    if (query.start !== undefined) url.searchParams.set('startTime', String(query.start.getTime()));
    if (query.end !== undefined) url.searchParams.set('endTime', String(query.end.getTime()));

    let payload: unknown;
    try {
      const response = await this.transport(url.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      payload = await response.json();
    } catch (error) {
      throw new MarketDataUnavailableError(`Binance klines request failed: ${String(error)}`);
    }

    const parsed = klinesSchema.safeParse(payload);
    if (!parsed.success) {
      throw new MarketDataUnavailableError('Binance klines response has an unexpected shape.');
    }

    const now = this.clock();
    try {
      return parsed.data
        .filter((kline) => kline[6] < now)
        .map(([openTime, open, high, low, close, volume]) =>
          createCandle({
            close,
            high,
            low,
            open,
            symbol: query.symbol,
            timeframe: query.timeframe,
            timestamp: new Date(openTime),
            volume,
          }),
        );
    } catch (error) {
      throw new MarketDataUnavailableError(`Binance returned an invalid candle: ${String(error)}`);
    }
  }
}
