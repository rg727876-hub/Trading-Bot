import { describe, expect, it } from 'vitest';

import { IndicatorInputError, calculateEma } from '../../src/indicators/ema.js';

describe('calculateEma', () => {
  it('seeds the EMA with the SMA of the first period and leaves warm-up entries undefined', () => {
    // seed = (10 + 11 + 12) / 3 = 11; next = (13 − 11) × 0.5 + 11 = 12
    expect(calculateEma(['10', '11', '12', '13'], 3).map(String)).toEqual([
      'undefined',
      'undefined',
      '11',
      '12',
    ]);
  });

  it('returns only warm-up entries when there is less data than the period', () => {
    expect(calculateEma(['10', '11'], 3)).toEqual([undefined, undefined]);
  });

  it('returns an empty result for an empty price series', () => {
    expect(calculateEma([], 3)).toEqual([]);
  });

  it('preserves constant prices', () => {
    expect(calculateEma(['100', '100', '100'], 2).map(String)).toEqual(['undefined', '100', '100']);
  });

  it.each([0, -1, 1.5])('rejects an invalid period: %s', (period) => {
    expect(() => calculateEma(['100'], period)).toThrow(IndicatorInputError);
  });

  it('rejects invalid prices', () => {
    expect(() => calculateEma(['100', 'not-a-number'], 2)).toThrow(IndicatorInputError);
  });
});
