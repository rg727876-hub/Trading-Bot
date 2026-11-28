import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { z } from 'zod';

import { calculateMaximumDrawdownPercent } from '../analytics/drawdown.js';
import { calculatePerformanceMetrics } from '../analytics/metrics.js';
import { BacktestEngine } from '../backtesting/backtest-engine.js';
import { defaultMarket, defaultTradingSettings } from '../config/defaults.js';
import type { TradingSettings } from '../config/env.js';
import { PaperTradingBot } from '../execution/paper-bot.js';
import type { PaperPosition, PaperTrade } from '../execution/paper-trading.js';
import { type Candle, createCandle } from '../market/candle.js';
import { HistoricalDataProvider } from '../market/historical-data-provider.js';
import type { MarketDataProvider } from '../market/market-data.js';
import type { NotificationEvent } from '../notifications/telegram.js';
import { EmaRsiMacdStrategy } from '../strategies/ema-rsi-macd.strategy.js';

/** Upper bound for a synchronous backtest request, to keep the API responsive. */
export const MAX_BACKTEST_CANDLES = 10_000;

export interface ApiServerDependencies {
  bot?: PaperTradingBot;
  /** Fastify logger options; silent by default so tests stay quiet. */
  logger?: boolean | { level: string };
  marketDataProvider?: MarketDataProvider;
  notifier?: { notify(event: NotificationEvent): Promise<void> };
  settings?: TradingSettings;
}

const candleSchema = z
  .object({
    close: z.string().min(1),
    high: z.string().min(1),
    low: z.string().min(1),
    open: z.string().min(1),
    timestamp: z.string().datetime({ offset: true }),
    volume: z.string().min(1),
  })
  .strict();

const backtestSchema = z
  .object({
    candles: z.array(candleSchema).max(MAX_BACKTEST_CANDLES),
    symbol: z.string().trim().min(1),
    timeframe: z.string().trim().min(1),
  })
  .strict();

const marketParamsSchema = z.object({ symbol: z.string().trim().min(1) });
const marketQuerySchema = z.object({ timeframe: z.string().trim().min(1).default('1h') });

export function createApiServer(dependencies: ApiServerDependencies = {}): FastifyInstance {
  const app = Fastify({
    // Each backtest candle is ~150 bytes of JSON; leave headroom for the maximum.
    bodyLimit: 4 * 1024 * 1024,
    logger: dependencies.logger ?? { level: 'silent' },
  });
  const settings = dependencies.settings ?? defaultTradingSettings;
  const marketDataProvider = dependencies.marketDataProvider ?? new HistoricalDataProvider([]);
  const bot =
    dependencies.bot ??
    new PaperTradingBot({
      settings,
      strategy: new EmaRsiMacdStrategy(),
      symbol: defaultMarket.symbol,
      timeframe: defaultMarket.timeframe,
    });

  // Notifications must never delay or fail a control request.
  const notify = (event: NotificationEvent): void => {
    void dependencies.notifier?.notify(event).catch((error: unknown) => {
      app.log.warn({ err: error, event: 'NOTIFICATION_FAILED' }, 'Telegram notification failed');
    });
  };

  const statusBody = () => {
    const signal = bot.lastSignal;
    return {
      mode: 'paper' as const,
      signal:
        signal === undefined
          ? null
          : {
              action: signal.action,
              reason: signal.metadata.reason,
              timestamp: signal.timestamp.toISOString(),
            },
      status: bot.status,
      symbol: bot.symbol,
      timeframe: bot.timeframe,
    };
  };

  app.get('/api/status', statusBody);
  app.get('/api/balance', () => ({
    balance: bot.paper.balance.toString(),
    equity: bot.equity.toString(),
  }));
  app.get('/api/positions', () =>
    bot.paper.position === undefined ? [] : [serializePosition(bot.paper.position)],
  );
  app.get('/api/trades', () => bot.paper.trades.map(serializeTrade));
  app.get('/api/performance', () => ({
    ...serializeMetrics(calculatePerformanceMetrics(bot.paper.trades)),
    maxDrawdown: bot.maxDrawdown.toString(),
    maxDrawdownPercent: calculateMaximumDrawdownPercent(bot.equityHistory).toString(),
  }));

  app.get('/api/market/:symbol', async (request, reply) => {
    const params = marketParamsSchema.safeParse(request.params);
    const query = marketQuerySchema.safeParse(request.query);
    if (!params.success || !query.success) return validationError(reply);

    const { symbol } = params.data;
    const { timeframe } = query.data;
    // The bot already holds the latest candles for its own market.
    if (symbol === bot.symbol && timeframe === bot.timeframe && bot.history.length > 0) {
      return bot.history.map(serializeCandle);
    }
    try {
      return (await marketDataProvider.getCandles({ symbol, timeframe })).map(serializeCandle);
    } catch (error) {
      request.log.warn({ err: error, event: 'MARKET_DATA_FAILED' }, 'Market data unavailable');
      return reply.status(503).send({ error: 'MARKET_DATA_UNAVAILABLE' });
    }
  });

  app.post('/api/bot/start', () => {
    bot.start();
    notify('BOT_STARTED');
    return statusBody();
  });
  app.post('/api/bot/pause', () => {
    bot.pause();
    notify('BOT_PAUSED');
    return statusBody();
  });
  app.post('/api/bot/stop', () => {
    bot.stop();
    notify('BOT_STOPPED');
    return statusBody();
  });

  app.post('/api/backtest', async (request, reply) => {
    const body = backtestSchema.safeParse(request.body);
    if (!body.success) return validationError(reply);

    try {
      const candles = body.data.candles.map((candle) =>
        createCandle({
          ...candle,
          symbol: body.data.symbol,
          timeframe: body.data.timeframe,
          timestamp: new Date(candle.timestamp),
        }),
      );
      const result = new BacktestEngine(new EmaRsiMacdStrategy(), settings).run(candles);

      return {
        finalBalance: result.finalBalance.toString(),
        initialBalance: result.initialBalance.toString(),
        maxDrawdown: result.maxDrawdown.toString(),
        maxDrawdownPercent: result.maxDrawdownPercent.toString(),
        metrics: serializeMetrics(result.metrics),
        totalReturnPercent: result.totalReturnPercent.toString(),
        trades: result.trades.map(serializeTrade),
      };
    } catch {
      return validationError(reply);
    }
  });

  return app;
}

function validationError(reply: FastifyReply) {
  return reply.status(400).send({ error: 'VALIDATION_ERROR' });
}

function serializeCandle(candle: Candle) {
  return {
    close: candle.close.toString(),
    high: candle.high.toString(),
    low: candle.low.toString(),
    open: candle.open.toString(),
    symbol: candle.symbol,
    timeframe: candle.timeframe,
    timestamp: candle.timestamp.toISOString(),
    volume: candle.volume.toString(),
  };
}

function serializePosition(position: PaperPosition) {
  return {
    entryPrice: position.entryPrice.toString(),
    id: position.id,
    quantity: position.quantity.toString(),
    status: position.status,
    stopLoss: position.stopLoss.toString(),
    symbol: position.symbol,
    takeProfit: position.takeProfit.toString(),
  };
}

function serializeTrade(trade: PaperTrade) {
  return {
    entryPrice: trade.entryPrice.toString(),
    entryTime: trade.entryTime.toISOString(),
    exitPrice: trade.exitPrice.toString(),
    exitReason: trade.exitReason,
    exitTime: trade.exitTime.toISOString(),
    fees: trade.fees.toString(),
    id: trade.id,
    profitLoss: trade.profitLoss.toString(),
    quantity: trade.quantity.toString(),
    status: trade.status,
    symbol: trade.symbol,
  };
}

function serializeMetrics(metrics: ReturnType<typeof calculatePerformanceMetrics>) {
  return {
    averageLoss: metrics.averageLoss.toString(),
    averageWin: metrics.averageWin.toString(),
    expectancy: metrics.expectancy.toString(),
    grossLoss: metrics.grossLoss.toString(),
    grossProfit: metrics.grossProfit.toString(),
    losingTrades: metrics.losingTrades,
    netPnl: metrics.netPnl.toString(),
    profitFactor: metrics.profitFactor?.toString() ?? null,
    totalTrades: metrics.totalTrades,
    winRate: metrics.winRate.toString(),
    winningTrades: metrics.winningTrades,
  };
}
