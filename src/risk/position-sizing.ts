import { Decimal } from 'decimal.js';

export interface PositionSizingInput {
  capital: Decimal.Value;
  entryPrice: Decimal.Value;
  /** Fee per side; round-trip fees count as part of the risk. Defaults to 0. */
  feeRate?: Decimal.Value;
  riskPerTrade: Decimal.Value;
  stopLoss: Decimal.Value;
}

export class PositionSizingInputError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'PositionSizingInputError';
  }
}

/**
 * Sizes a position so that hitting the stop, including entry and exit fees,
 * loses at most `capital × riskPerTrade`.
 */
export function calculatePositionSize(input: PositionSizingInput): Decimal {
  const { capital, entryPrice, feeRate, riskPerTrade, stopLoss } = parseInput(input);
  if (entryPrice.eq(stopLoss)) {
    throw new PositionSizingInputError('Stop loss must differ from entry price.');
  }

  return capital.mul(riskPerTrade).div(riskPerUnit(entryPrice, stopLoss, feeRate));
}

/** Loss per unit if the stop is hit: price distance plus fees on both sides. */
export function riskPerUnit(entryPrice: Decimal, stopLoss: Decimal, feeRate: Decimal): Decimal {
  return entryPrice
    .minus(stopLoss)
    .abs()
    .plus(feeRate.mul(entryPrice.plus(stopLoss)));
}

function parseInput(input: PositionSizingInput) {
  try {
    const capital = new Decimal(input.capital);
    const entryPrice = new Decimal(input.entryPrice);
    const riskPerTrade = new Decimal(input.riskPerTrade);
    const stopLoss = new Decimal(input.stopLoss);
    const feeRate = new Decimal(input.feeRate ?? 0);

    if (feeRate.lt(0)) {
      throw new PositionSizingInputError('Fee rate cannot be negative.');
    }
    if (capital.lte(0) || entryPrice.lte(0) || stopLoss.lte(0)) {
      throw new PositionSizingInputError('Capital and prices must be greater than zero.');
    }
    if (riskPerTrade.lt(0) || riskPerTrade.gt(1)) {
      throw new PositionSizingInputError('Risk per trade must be between zero and one.');
    }

    return { capital, entryPrice, feeRate, riskPerTrade, stopLoss };
  } catch (error) {
    if (error instanceof PositionSizingInputError) throw error;
    throw new PositionSizingInputError('Position sizing values must be valid decimals.');
  }
}
