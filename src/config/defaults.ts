import type { TradingSettings } from './env.js';

/** Single source for the trading defaults used by the env parser and the API. */
export const defaultTradingSettings: TradingSettings = {
  feeRate: '0.001',
  initialBalance: '1000',
  maxOpenPositions: 1,
  riskPerTrade: '0.01',
  riskReward: '2',
  stopLossPercentage: '0.02',
};

export const defaultMarket = { symbol: 'BTCUSDT', timeframe: '1h' } as const;
