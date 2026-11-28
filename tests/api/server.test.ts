import { afterEach, describe, expect, it } from 'vitest';

import { createApiServer } from '../../src/api/server.js';
import { HistoricalDataProvider } from '../../src/market/historical-data-provider.js';
import { createCandle } from '../../src/market/candle.js';
import { defaultTradingSettings } from '../../src/config/defaults.js';
import { PaperTradingBot } from '../../src/execution/paper-bot.js';
import { EmaRsiMacdStrategy } from '../../src/strategies/ema-rsi-macd.strategy.js';

const servers: Array<ReturnType<typeof createApiServer>> = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

function createServer() {
  const server = createApiServer({
    marketDataProvider: new HistoricalDataProvider([
      createCandle({
        close: '101',
        high: '102',
        low: '99',
        open: '100',
        symbol: 'BTCUSDT',
        timeframe: '1h',
        timestamp: new Date('2026-01-01T00:00:00.000Z'),
        volume: '10',
      }),
    ]),
  });
  servers.push(server);
  return server;
}

describe('API server', () => {
  it('reports paper mode and bot status', async () => {
    const response = await createServer().inject({ method: 'GET', url: '/api/status' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      mode: 'paper',
      signal: null,
      status: 'STOPPED',
      symbol: 'BTCUSDT',
      timeframe: '1h',
    });
  });

  it('allows only paper bot lifecycle controls', async () => {
    const server = createServer();

    await expect(server.inject({ method: 'POST', url: '/api/bot/start' })).resolves.toMatchObject({
      statusCode: 200,
    });
    expect((await server.inject({ method: 'GET', url: '/api/status' })).json()).toMatchObject({
      mode: 'paper',
      status: 'RUNNING',
    });
    await server.inject({ method: 'POST', url: '/api/bot/pause' });
    expect((await server.inject({ method: 'GET', url: '/api/status' })).json()).toMatchObject({
      mode: 'paper',
      status: 'PAUSED',
    });
    await server.inject({ method: 'POST', url: '/api/bot/stop' });
    expect((await server.inject({ method: 'GET', url: '/api/status' })).json()).toMatchObject({
      mode: 'paper',
      status: 'STOPPED',
    });
  });

  it('returns virtual balance, positions, trades, performance, and historical market data', async () => {
    const server = createServer();

    expect((await server.inject({ method: 'GET', url: '/api/balance' })).json()).toEqual({
      balance: '1000',
      equity: '1000',
    });
    expect((await server.inject({ method: 'GET', url: '/api/positions' })).json()).toEqual([]);
    expect((await server.inject({ method: 'GET', url: '/api/trades' })).json()).toEqual([]);
    expect((await server.inject({ method: 'GET', url: '/api/performance' })).json()).toMatchObject({
      maxDrawdown: '0',
      maxDrawdownPercent: '0',
      totalTrades: 0,
    });
    expect(
      (await server.inject({ method: 'GET', url: '/api/market/BTCUSDT?timeframe=1h' })).json(),
    ).toEqual([expect.objectContaining({ close: '101', symbol: 'BTCUSDT' })]);
  });

  it('validates backtest input and executes a valid local backtest', async () => {
    const server = createServer();

    expect(
      (await server.inject({ method: 'POST', url: '/api/backtest', payload: {} })).statusCode,
    ).toBe(400);

    const response = await server.inject({
      method: 'POST',
      url: '/api/backtest',
      payload: {
        candles: [
          {
            close: '101',
            high: '102',
            low: '99',
            open: '100',
            timestamp: '2026-01-01T00:00:00.000Z',
            volume: '10',
          },
        ],
        symbol: 'BTCUSDT',
        timeframe: '1h',
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      finalBalance: '1000',
      maxDrawdownPercent: '0',
      metrics: { totalTrades: 0 },
      totalReturnPercent: '0',
    });
  });

  it('rejects oversized backtests before running them', async () => {
    const candle = {
      close: '101',
      high: '102',
      low: '99',
      open: '100',
      timestamp: '2026-01-01T00:00:00.000Z',
      volume: '10',
    };
    const response = await createServer().inject({
      method: 'POST',
      url: '/api/backtest',
      payload: {
        candles: Array.from({ length: 10_001 }, () => candle),
        symbol: 'BTCUSDT',
        timeframe: '1h',
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it('serves the bot market from its own candle history and exposes the latest signal', async () => {
    const bot = new PaperTradingBot({
      settings: defaultTradingSettings,
      strategy: new EmaRsiMacdStrategy(),
      symbol: 'ETHUSDT',
      timeframe: '15m',
    });
    await bot.ingest([
      createCandle({
        close: '2001',
        high: '2002',
        low: '1999',
        open: '2000',
        symbol: 'ETHUSDT',
        timeframe: '15m',
        timestamp: new Date('2026-01-01T00:00:00.000Z'),
        volume: '5',
      }),
    ]);
    const server = createApiServer({ bot });
    servers.push(server);

    expect((await server.inject({ method: 'GET', url: '/api/status' })).json()).toMatchObject({
      signal: { action: 'HOLD', reason: 'INSUFFICIENT_DATA' },
      symbol: 'ETHUSDT',
      timeframe: '15m',
    });
    expect(
      (await server.inject({ method: 'GET', url: '/api/market/ETHUSDT?timeframe=15m' })).json(),
    ).toEqual([expect.objectContaining({ close: '2001' })]);
  });
});
