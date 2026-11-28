import { IndicatorService, type IndicatorSnapshot } from '../indicators/indicator-service.js';
import type { Candle } from '../market/candle.js';
import type { Signal, Strategy } from './strategy.js';

/**
 * EMA50 is SMA-seeded at candle 50; waiting for 100 candles lets it converge
 * so early signals are not biased by the seed.
 */
const MINIMUM_CANDLES = 100;

export class StrategyInputError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'StrategyInputError';
  }
}

/** V1 signal rules only; execution and risk controls remain outside this strategy. */
export class EmaRsiMacdStrategy implements Strategy {
  private readonly indicators: IndicatorService;

  public constructor(indicators = new IndicatorService()) {
    this.indicators = indicators;
  }

  public evaluate(candles: readonly Candle[]): Signal {
    const latestCandle = assertSingleMarket(candles);
    if (candles.length < MINIMUM_CANDLES) {
      return createSignal('HOLD', latestCandle, { reason: 'INSUFFICIENT_DATA' });
    }
    return decide(this.indicators.calculate(candles), candles.length - 1, latestCandle);
  }

  public evaluateSeries(candles: readonly Candle[]): Signal[] {
    if (candles.length === 0) return [];
    assertSingleMarket(candles);
    // Every indicator is causal, so one pass over the full series yields the
    // same values at index i as a pass over candles[0..i].
    const values = this.indicators.calculate(candles);
    return candles.map((candle, index) =>
      index + 1 < MINIMUM_CANDLES
        ? createSignal('HOLD', candle, { reason: 'INSUFFICIENT_DATA' })
        : decide(values, index, candle),
    );
  }
}

function decide(values: IndicatorSnapshot, index: number, candle: Candle): Signal {
  const ema20 = values.ema20[index];
  const ema50 = values.ema50[index];
  const rsi = values.rsi14[index];
  const macd = values.macd[index];

  if (ema20 === undefined || ema50 === undefined || rsi === undefined || macd === undefined) {
    return createSignal('HOLD', candle, { reason: 'INSUFFICIENT_DATA' });
  }

  const metadata = {
    ema20: ema20.toString(),
    ema50: ema50.toString(),
    macd: macd.macd.toString(),
    rsi: rsi.toString(),
    signal: macd.signal.toString(),
  };

  if (ema20.lt(ema50)) return createSignal('SELL', candle, metadata);
  if (ema20.gt(ema50) && rsi.gt(50) && macd.macd.gt(macd.signal)) {
    return createSignal('BUY', candle, metadata);
  }
  return createSignal('HOLD', candle, metadata);
}

function createSignal(
  action: Signal['action'],
  candle: Candle,
  metadata: Record<string, string>,
): Signal {
  return { action, metadata, symbol: candle.symbol, timestamp: candle.timestamp };
}

function assertSingleMarket(candles: readonly Candle[]): Candle {
  const latestCandle = candles[candles.length - 1];
  if (latestCandle === undefined) {
    throw new StrategyInputError('A strategy requires at least one candle.');
  }
  const hasDifferentMarket = candles.some(
    (candle) =>
      candle.symbol !== latestCandle.symbol || candle.timeframe !== latestCandle.timeframe,
  );
  if (hasDifferentMarket) {
    throw new StrategyInputError('Strategy candles must belong to one symbol and timeframe.');
  }
  return latestCandle;
}
