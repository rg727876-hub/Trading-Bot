import { Decimal } from 'decimal.js';
import { z } from 'zod';

import { defaultMarket, defaultTradingSettings as defaults } from './defaults.js';

const databaseNameByEnvironment = {
  development: 'trading-bot-dev',
  test: 'trading-bot-test',
} as const;

/** Candle intervals accepted by the read-only market data adapters. */
export const SUPPORTED_TIMEFRAMES = [
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '6h',
  '8h',
  '12h',
  '1d',
  '3d',
  '1w',
] as const;
export type Timeframe = (typeof SUPPORTED_TIMEFRAMES)[number];

const decimalString = (check: (value: Decimal) => boolean, message: string) =>
  z.string().refine((raw) => {
    try {
      const value = new Decimal(raw);
      return value.isFinite() && check(value);
    } catch {
      return false;
    }
  }, message);

const environmentSchema = z.object({
  DATABASE_NAME: z.string().min(1),
  DATABASE_URL: z.string().url(),
  NODE_ENV: z.enum(['development', 'test']),
  TRADING_MODE: z.literal('paper'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  PAPER_INITIAL_BALANCE: decimalString((v) => v.gt(0), 'must be > 0').default(
    defaults.initialBalance,
  ),
  PAPER_FEE_RATE: decimalString((v) => v.gte(0) && v.lt(0.1), 'must be in [0, 0.1)').default(
    defaults.feeRate,
  ),
  RISK_PER_TRADE: decimalString((v) => v.gt(0) && v.lte(1), 'must be in (0, 1]').default(
    defaults.riskPerTrade,
  ),
  RISK_REWARD: decimalString((v) => v.gt(0), 'must be > 0').default(defaults.riskReward),
  STOP_LOSS_PERCENTAGE: decimalString((v) => v.gt(0) && v.lt(1), 'must be in (0, 1)').default(
    defaults.stopLossPercentage,
  ),
  MARKET_DATA_SOURCE: z.enum(['none', 'binance']).default('none'),
  MARKET_SYMBOL: z
    .string()
    .regex(/^[A-Z0-9]{2,20}$/)
    .default(defaultMarket.symbol),
  MARKET_TIMEFRAME: z.enum(SUPPORTED_TIMEFRAMES).default(defaultMarket.timeframe),
  MARKET_POLL_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
});

export type AppEnvironment = keyof typeof databaseNameByEnvironment;

export interface TradingSettings {
  feeRate: string;
  initialBalance: string;
  /** The V1 paper engine holds a single long position. */
  maxOpenPositions: 1;
  riskPerTrade: string;
  riskReward: string;
  stopLossPercentage: string;
}

export interface AppConfig {
  database: {
    name: string;
    url: string;
  };
  environment: AppEnvironment;
  market: {
    dataSource: 'none' | 'binance';
    pollSeconds: number;
    symbol: string;
    timeframe: Timeframe;
  };
  server: { port: number };
  trading: TradingSettings;
  tradingMode: 'paper';
}

export class ConfigValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ConfigValidationError';
  }
}

export function parseEnvironment(environment: Record<string, string | undefined>): AppConfig {
  const parsed = environmentSchema.safeParse(environment);

  if (!parsed.success) {
    throw new ConfigValidationError(`Invalid environment configuration: ${parsed.error.message}`);
  }

  const env = parsed.data;
  const expectedDatabaseName = databaseNameByEnvironment[env.NODE_ENV];
  if (env.DATABASE_NAME !== expectedDatabaseName) {
    throw new ConfigValidationError(
      `Environment "${env.NODE_ENV}" must use database "${expectedDatabaseName}".`,
    );
  }

  return {
    database: { name: env.DATABASE_NAME, url: env.DATABASE_URL },
    environment: env.NODE_ENV,
    market: {
      dataSource: env.MARKET_DATA_SOURCE,
      pollSeconds: env.MARKET_POLL_SECONDS,
      symbol: env.MARKET_SYMBOL,
      timeframe: env.MARKET_TIMEFRAME,
    },
    server: { port: env.PORT },
    trading: {
      feeRate: env.PAPER_FEE_RATE,
      initialBalance: env.PAPER_INITIAL_BALANCE,
      maxOpenPositions: 1,
      riskPerTrade: env.RISK_PER_TRADE,
      riskReward: env.RISK_REWARD,
      stopLossPercentage: env.STOP_LOSS_PERCENTAGE,
    },
    tradingMode: env.TRADING_MODE,
  };
}
