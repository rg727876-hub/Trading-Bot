import { describe, expect, it } from 'vitest';

import { calculateMacd, IndicatorInputError } from '../../src/indicators/macd.js';

describe('calculateMacd', () => {
  it('calculates MACD, signal and histogram from SMA-seeded EMAs', () => {
    const values = calculateMacd(['1', '2', '3', '4', '6'], 2, 3, 2);

    expect(values).toHaveLength(5);
    // The slow EMA starts at index 2 and the signal needs two MACD values more.
    expect(values.slice(0, 3)).toEqual([undefined, undefined, undefined]);
    expect(values[3]?.macd.toString()).toBe('0.5');
    expect(values[3]?.signal.toString()).toBe('0.5');
    expect(values[4]?.macd.toFixed(6)).toBe('0.666667');
    expect(values[4]?.signal.toFixed(6)).toBe('0.611111');
    expect(values[4]?.histogram.toFixed(6)).toBe('0.055556');
  });

  it('returns zero values for constant prices once warmed up', () => {
    expect(
      calculateMacd(['10', '10', '10', '10'], 2, 3, 2).map((value) => value?.histogram.toString()),
    ).toEqual([undefined, undefined, undefined, '0']);
  });

  it('rejects periods where fast is not less than slow', () => {
    expect(() => calculateMacd(['1', '2'], 3, 3, 2)).toThrow(IndicatorInputError);
  });
});
