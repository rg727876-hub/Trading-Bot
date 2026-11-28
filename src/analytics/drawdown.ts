import { Decimal } from 'decimal.js';

/** Returns the largest absolute equity decline from any prior peak. */
export function calculateMaximumDrawdown(equity: readonly Decimal.Value[]): Decimal {
  return scanDrawdowns(equity, (peak, current) => peak.minus(current));
}

/** Returns the largest decline from any prior peak, as a percentage of that peak. */
export function calculateMaximumDrawdownPercent(equity: readonly Decimal.Value[]): Decimal {
  return scanDrawdowns(equity, (peak, current) =>
    peak.lte(0) ? new Decimal(0) : peak.minus(current).div(peak).mul(100),
  );
}

function scanDrawdowns(
  equity: readonly Decimal.Value[],
  measure: (peak: Decimal, current: Decimal) => Decimal,
): Decimal {
  let peak: Decimal | undefined;
  let maximumDrawdown = new Decimal(0);

  for (const value of equity) {
    const current = new Decimal(value);
    if (peak === undefined || current.gt(peak)) {
      peak = current;
      continue;
    }
    maximumDrawdown = Decimal.max(maximumDrawdown, measure(peak, current));
  }

  return maximumDrawdown;
}
