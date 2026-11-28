import type { MarketDataProvider } from '../market/market-data.js';
import type { PaperTradingBot } from './paper-bot.js';

export interface MarketPollerOptions {
  bot: PaperTradingBot;
  intervalMs: number;
  onError?: (error: unknown) => void;
  provider: MarketDataProvider;
}

/**
 * Feeds the bot with closed candles on a fixed interval. Runs never overlap:
 * a slow request delays the next tick instead of stacking up.
 */
export function startMarketPolling(options: MarketPollerOptions): { stop(): Promise<void> } {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> = Promise.resolve();

  const tick = async (): Promise<void> => {
    try {
      const candles = await options.provider.getCandles({
        symbol: options.bot.symbol,
        timeframe: options.bot.timeframe,
      });
      await options.bot.ingest(candles);
    } catch (error) {
      options.onError?.(error);
    }
  };

  const schedule = (delay: number): void => {
    if (stopped) return;
    timer = setTimeout(() => {
      running = tick().finally(() => schedule(options.intervalMs));
    }, delay);
  };

  schedule(0);
  return {
    async stop() {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      await running;
    },
  };
}
