import { describe, expect, it } from 'vitest';

import { RiskManager } from '../../src/risk/risk-manager.js';

const manager = new RiskManager({ maxOpenPositions: 1, riskPerTrade: '0.01' });
const validRequest = {
  availableBalance: '1000',
  botStatus: 'RUNNING' as const,
  entryPrice: '100',
  openPositions: 0,
  quantity: '2',
  signal: { action: 'BUY' as const, symbol: 'BTCUSDT', timestamp: new Date() },
  stopLoss: '95',
};

describe('RiskManager', () => {
  it('approves a valid order at the configured 1% risk limit', () => {
    expect(manager.validate(validRequest)).toEqual({ approved: true });
  });

  it.each([
    ['INVALID_SIGNAL', { signal: { ...validRequest.signal, action: 'HOLD' as const } }],
    ['BOT_PAUSED', { botStatus: 'PAUSED' as const }],
    ['MAX_POSITIONS_REACHED', { openPositions: 1 }],
    ['INSUFFICIENT_BALANCE', { quantity: '11' }],
    ['INVALID_PRICE', { entryPrice: '0' }],
    ['INVALID_QUANTITY', { quantity: '0' }],
    ['RISK_LIMIT_EXCEEDED', { quantity: '3' }],
  ])('rejects %s', (reason, changes) => {
    expect(manager.validate({ ...validRequest, ...changes })).toEqual({ approved: false, reason });
  });

  it('includes the entry fee in the balance check', () => {
    const withFees = new RiskManager({ feeRate: '0.01', maxOpenPositions: 1, riskPerTrade: '1' });

    // 10 × 100 = 1000 fits without fees, but 1000 + 1% fee does not.
    expect(withFees.validate({ ...validRequest, quantity: '10' })).toEqual({
      approved: false,
      reason: 'INSUFFICIENT_BALANCE',
    });
  });

  it('includes round-trip fees in the risk limit', () => {
    const withFees = new RiskManager({
      feeRate: '0.001',
      maxOpenPositions: 1,
      riskPerTrade: '0.01',
    });

    // Without fees 2 units risk exactly 10; with fees they risk 10.39.
    expect(withFees.validate(validRequest)).toEqual({
      approved: false,
      reason: 'RISK_LIMIT_EXCEEDED',
    });
  });
});
