import { Decimal } from 'decimal.js';

import { emaOf } from './ema.js';
import { assertValidPeriod, IndicatorInputError, parsePrices } from './indicator-input.js';

export { IndicatorInputError } from './indicator-input.js';

export interface MacdValue {
  histogram: Decimal;
  macd: Decimal;
  signal: Decimal;
}

/**
 * MACD from SMA-seeded EMAs. Entries stay undefined until the signal line has
 * its own full warm-up, i.e. the first `slowPeriod + signalPeriod − 2` values.
 */
export function calculateMacd(
  prices: readonly Decimal.Value[],
  fastPeriod: number,
  slowPeriod: number,
  signalPeriod: number,
): Array<MacdValue | undefined> {
  assertValidPeriod(fastPeriod);
  assertValidPeriod(slowPeriod);
  assertValidPeriod(signalPeriod);
  if (fastPeriod >= slowPeriod) {
    throw new IndicatorInputError('MACD fast period must be less than the slow period.');
  }

  const values = parsePrices(prices);
  const result: Array<MacdValue | undefined> = Array.from(
    { length: values.length },
    () => undefined,
  );
  const fast = emaOf(values, fastPeriod);
  const slow = emaOf(values, slowPeriod);

  const firstMacdIndex = slowPeriod - 1;
  if (values.length <= firstMacdIndex) return result;

  const macdLine = values
    .slice(firstMacdIndex)
    .map((_, offset) =>
      (fast[firstMacdIndex + offset] as Decimal).minus(slow[firstMacdIndex + offset] as Decimal),
    );
  const signalLine = emaOf(macdLine, signalPeriod);

  macdLine.forEach((macd, offset) => {
    const signal = signalLine[offset];
    if (signal === undefined) return;
    result[firstMacdIndex + offset] = { histogram: macd.minus(signal), macd, signal };
  });
  return result;
}
