import { describe, expect, it } from 'vitest';

import { ConfigValidationError, parseEnvironment } from '../../src/config/env.js';

const developmentEnvironment = {
  DATABASE_NAME: 'trading-bot-dev',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/trading-bot-dev',
  NODE_ENV: 'development',
  TRADING_MODE: 'paper',
};

describe('parseEnvironment', () => {
  it('parses a complete development configuration', () => {
    expect(parseEnvironment(developmentEnvironment)).toMatchObject({
      database: {
        name: 'trading-bot-dev',
      },
      environment: 'development',
      tradingMode: 'paper',
    });
  });

  it('parses a test configuration only when it identifies the test database', () => {
    const config = parseEnvironment({
      ...developmentEnvironment,
      DATABASE_NAME: 'trading-bot-test',
      DATABASE_URL: 'postgresql://user:password@localhost:5432/trading-bot-test',
      NODE_ENV: 'test',
    });

    expect(config.environment).toBe('test');
    expect(config.database.name).toBe('trading-bot-test');
  });

  it('rejects missing required variables', () => {
    const missingDatabaseUrl = { ...developmentEnvironment, DATABASE_URL: undefined };

    expect(() => parseEnvironment(missingDatabaseUrl)).toThrow(ConfigValidationError);
  });

  it('rejects unsupported environments', () => {
    expect(() => parseEnvironment({ ...developmentEnvironment, NODE_ENV: 'production' })).toThrow(
      ConfigValidationError,
    );
  });

  it('rejects modes other than paper trading', () => {
    expect(() => parseEnvironment({ ...developmentEnvironment, TRADING_MODE: 'live' })).toThrow(
      ConfigValidationError,
    );
  });

  it('rejects a test environment pointing to the development database', () => {
    expect(() => parseEnvironment({ ...developmentEnvironment, NODE_ENV: 'test' })).toThrow(
      ConfigValidationError,
    );
  });

  it('applies safe defaults for server, trading and market settings', () => {
    expect(parseEnvironment(developmentEnvironment)).toMatchObject({
      market: { dataSource: 'none', pollSeconds: 60, symbol: 'BTCUSDT', timeframe: '1h' },
      server: { port: 3000 },
      trading: {
        feeRate: '0.001',
        initialBalance: '1000',
        maxOpenPositions: 1,
        riskPerTrade: '0.01',
        riskReward: '2',
        stopLossPercentage: '0.02',
      },
    });
  });

  it('reads trading and market settings from the environment', () => {
    const config = parseEnvironment({
      ...developmentEnvironment,
      MARKET_DATA_SOURCE: 'binance',
      MARKET_SYMBOL: 'ETHUSDT',
      MARKET_TIMEFRAME: '15m',
      PAPER_INITIAL_BALANCE: '5000',
      PORT: '8080',
      RISK_PER_TRADE: '0.005',
    });

    expect(config.market).toMatchObject({ dataSource: 'binance', symbol: 'ETHUSDT' });
    expect(config.server.port).toBe(8080);
    expect(config.trading).toMatchObject({ initialBalance: '5000', riskPerTrade: '0.005' });
  });

  it.each([
    ['PORT', '70000'],
    ['PAPER_INITIAL_BALANCE', '-1'],
    ['PAPER_FEE_RATE', 'abc'],
    ['RISK_PER_TRADE', '1.5'],
    ['STOP_LOSS_PERCENTAGE', '1'],
    ['MARKET_DATA_SOURCE', 'exchange'],
    ['MARKET_TIMEFRAME', '7m'],
  ])('rejects an invalid %s', (name, value) => {
    expect(() => parseEnvironment({ ...developmentEnvironment, [name]: value })).toThrow(
      ConfigValidationError,
    );
  });

  it('rejects an invalid database URL', () => {
    expect(() =>
      parseEnvironment({ ...developmentEnvironment, DATABASE_URL: 'not-a-url' }),
    ).toThrow(ConfigValidationError);
  });
});
