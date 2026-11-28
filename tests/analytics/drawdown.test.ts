import { describe, expect, it } from 'vitest';

import {
  calculateMaximumDrawdown,
  calculateMaximumDrawdownPercent,
} from '../../src/analytics/drawdown.js';

describe('calculateMaximumDrawdown', () => {
  it('calculates the largest absolute decline from a previous equity peak', () => {
    expect(calculateMaximumDrawdown(['100', '110', '90', '120']).toString()).toBe('20');
  });

  it('returns zero for an empty or increasing equity curve', () => {
    expect(calculateMaximumDrawdown([]).toString()).toBe('0');
    expect(calculateMaximumDrawdown(['100', '101']).toString()).toBe('0');
  });
});

describe('calculateMaximumDrawdownPercent', () => {
  it('measures the largest decline relative to its own peak', () => {
    // 200 → 150 is 25 %; 100 → 90 is only 10 % even though the first peak is lower.
    expect(calculateMaximumDrawdownPercent(['100', '90', '200', '150']).toString()).toBe('25');
  });

  it('returns zero for an empty or increasing equity curve', () => {
    expect(calculateMaximumDrawdownPercent([]).toString()).toBe('0');
    expect(calculateMaximumDrawdownPercent(['100', '101']).toString()).toBe('0');
  });
});
