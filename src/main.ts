import { PrismaClient } from '@prisma/client';
import pino from 'pino';

import { createApiServer } from './api/server.js';
import { loadConfiguration } from './config/config.js';
import { ConfigValidationError, type TradingSettings } from './config/env.js';
import { createPrismaJournal, type PrismaBotJournal } from './database/prisma-journal.js';
import { startMarketPolling } from './execution/market-poller.js';
import { PaperTradingBot } from './execution/paper-bot.js';
import { BinanceMarketDataProvider } from './market/binance-data-provider.js';
import { HistoricalDataProvider } from './market/historical-data-provider.js';
import { TelegramNotifier } from './notifications/telegram.js';
import { getRuntimeMode } from './runtime-mode.js';
import { EmaRsiMacdStrategy } from './strategies/ema-rsi-macd.strategy.js';

const logger = pino({ name: 'trading-bot' });

async function main(): Promise<void> {
  const environment = process.env.NODE_ENV ?? 'development';
  if (environment !== 'development' && environment !== 'test') {
    throw new ConfigValidationError(`Unsupported NODE_ENV "${environment}".`);
  }
  // Loads .env.<environment> and validates every setting before anything starts.
  const config = loadConfiguration(environment);

  const prisma = new PrismaClient({ datasources: { db: { url: config.database.url } } });
  const journal = await connectJournal(prisma, config.trading);
  const restoredBalance = await journal?.lastBalance().catch(() => undefined);

  const bot = new PaperTradingBot({
    initialBalance: restoredBalance ?? config.trading.initialBalance,
    journal,
    onError: (error) => logger.warn({ err: error, event: 'JOURNAL_WRITE_FAILED' }),
    settings: config.trading,
    strategy: new EmaRsiMacdStrategy(),
    symbol: config.market.symbol,
    timeframe: config.market.timeframe,
  });

  const provider =
    config.market.dataSource === 'binance'
      ? new BinanceMarketDataProvider()
      : new HistoricalDataProvider([]);
  const poller =
    config.market.dataSource === 'none'
      ? undefined
      : startMarketPolling({
          bot,
          intervalMs: config.market.pollSeconds * 1000,
          onError: (error) => logger.warn({ err: error, event: 'MARKET_POLL_FAILED' }),
          provider,
        });

  const app = createApiServer({
    bot,
    logger: { level: 'info' },
    marketDataProvider: provider,
    notifier: new TelegramNotifier(process.env),
    settings: config.trading,
  });
  await app.listen({ host: '127.0.0.1', port: config.server.port });
  logger.info(
    {
      balance: bot.paper.balance.toString(),
      dataSource: config.market.dataSource,
      event: 'API_STARTED',
      market: `${config.market.symbol}:${config.market.timeframe}`,
      mode: getRuntimeMode(),
      persistence: journal !== undefined,
      port: config.server.port,
    },
    'Paper trading API initialized',
  );

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ event: 'SHUTDOWN', signal }, 'Shutting down');
    await poller?.stop();
    await app.close();
    await bot.flush();
    await prisma.$disconnect();
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

/** Persistence is optional at runtime: without a reachable database the bot runs in memory. */
async function connectJournal(
  prisma: PrismaClient,
  trading: TradingSettings,
): Promise<PrismaBotJournal | undefined> {
  try {
    return await createPrismaJournal(prisma, {
      configuration: Object.fromEntries(Object.entries(trading).map(([k, v]) => [k, String(v)])),
      name: 'EMA_RSI_MACD',
      version: '1',
    });
  } catch (error) {
    logger.warn(
      { err: error, event: 'PERSISTENCE_DISABLED' },
      'Database unavailable; paper trading state will not be persisted',
    );
    return undefined;
  }
}

void main().catch((error: unknown) => {
  logger.error({ err: error, event: 'API_START_FAILED' }, 'Paper trading API failed to start');
  process.exitCode = 1;
});
