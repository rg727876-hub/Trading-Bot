import { Decimal } from 'decimal.js';

import {
  calculateFixedPercentageStopLoss,
  calculateRiskRewardTakeProfit,
} from '../risk/protective-prices.js';
import { calculatePositionSize } from '../risk/position-sizing.js';
import { type BotStatus, type RiskRejectionReason, RiskManager } from '../risk/risk-manager.js';
import type { Signal } from '../strategies/strategy.js';
import type { OpenPaperPositionInput } from './paper-trading.js';

export interface EntryPlanConfig {
  feeRate: Decimal.Value;
  maxOpenPositions: number;
  riskPerTrade: Decimal.Value;
  riskReward: Decimal.Value;
  stopLossPercentage: Decimal.Value;
}

export interface EntryPlanRequest {
  availableBalance: Decimal;
  botStatus: BotStatus;
  entryPrice: Decimal;
  openPositions: number;
  signal: Signal;
  timestamp: Date;
}

export type EntryPlan =
  | { approved: true; order: OpenPaperPositionInput }
  | { approved: false; reason: RiskRejectionReason };

/**
 * Turns a BUY signal into a risk-approved paper order: fixed-percentage stop,
 * risk/reward take profit, fee-aware sizing capped to the affordable quantity,
 * and a final RiskManager check. Shared by the backtest and the live paper bot.
 */
export class EntryPlanner {
  private readonly feeRate: Decimal;
  private readonly riskManager: RiskManager;

  public constructor(private readonly config: EntryPlanConfig) {
    this.feeRate = new Decimal(config.feeRate);
    this.riskManager = new RiskManager({
      feeRate: config.feeRate,
      maxOpenPositions: config.maxOpenPositions,
      riskPerTrade: config.riskPerTrade,
    });
  }

  public plan(request: EntryPlanRequest): EntryPlan {
    const { availableBalance, entryPrice } = request;
    const stopLoss = calculateFixedPercentageStopLoss({
      entryPrice,
      percentage: this.config.stopLossPercentage,
      side: 'BUY',
    });
    const takeProfit = calculateRiskRewardTakeProfit({
      entryPrice,
      riskReward: this.config.riskReward,
      side: 'BUY',
      stopLoss,
    });
    const riskSized = calculatePositionSize({
      capital: availableBalance,
      entryPrice,
      feeRate: this.feeRate,
      riskPerTrade: this.config.riskPerTrade,
      stopLoss,
    });
    // A tight stop can size beyond the balance; take the largest affordable size instead.
    const affordable = availableBalance.div(entryPrice.mul(this.feeRate.plus(1)));
    const quantity = Decimal.min(riskSized, affordable).toDecimalPlaces(8, Decimal.ROUND_DOWN);

    const validation = this.riskManager.validate({
      availableBalance,
      botStatus: request.botStatus,
      entryPrice,
      openPositions: request.openPositions,
      quantity,
      signal: request.signal,
      stopLoss,
    });
    if (!validation.approved) return validation;

    return {
      approved: true,
      order: {
        entryPrice,
        quantity,
        stopLoss,
        symbol: request.signal.symbol,
        takeProfit,
        timestamp: request.timestamp,
      },
    };
  }
}
