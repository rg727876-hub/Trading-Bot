import type { Candle } from '../market/candle.js';

export type SignalAction = 'BUY' | 'SELL' | 'HOLD';

export interface Signal {
  action: SignalAction;
  metadata: Record<string, string>;
  symbol: string;
  timestamp: Date;
}

export interface Strategy {
  /** Signal for the latest candle, using only the candles given. */
  evaluate(candles: readonly Candle[]): Signal;
  /**
   * Optional O(n) path for backtests: element `i` must equal
   * `evaluate(candles.slice(0, i + 1))`, so it never uses future candles.
   */
  evaluateSeries?(candles: readonly Candle[]): Signal[];
}
