import { Decimal } from 'decimal.js';

import { assertValidPeriod, parsePrices } from './indicator-input.js';

export { IndicatorInputError } from './indicator-input.js';

/**
 * EMA seeded with the SMA of the first `period` prices (TA-Lib/TradingView
 * convention). Output is aligned to the input; warm-up entries are undefined.
 */
export function calculateEma(
  prices: readonly Decimal.Value[],
  period: number,
): Array<Decimal | undefined> {
  assertValidPeriod(period);
  return emaOf(parsePrices(prices), period);
}

/** EMA over already-parsed values; shared with MACD, whose line can be negative. */
export function emaOf(values: readonly Decimal[], period: number): Array<Decimal | undefined> {
  const ema: Array<Decimal | undefined> = Array.from({ length: values.length }, () => undefined);
  if (values.length < period) return ema;

  let current = values
    .slice(0, period)
    .reduce((sum, value) => sum.plus(value), new Decimal(0))
    .div(period);
  ema[period - 1] = current;

  const multiplier = new Decimal(2).div(period + 1);
  for (let index = period; index < values.length; index += 1) {
    current = (values[index] as Decimal).minus(current).mul(multiplier).plus(current);
    ema[index] = current;
  }
  return ema;
}
