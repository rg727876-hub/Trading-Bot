import { type PrismaClient, TradeSide, TradeStatus } from '@prisma/client';
import { Decimal } from 'decimal.js';

import type { BotJournal } from '../execution/paper-bot.js';

export interface StrategyIdentity {
  configuration: Record<string, string>;
  name: string;
  version: string;
}

export interface PrismaBotJournal extends BotJournal {
  /** Balance from the most recent snapshot, used to resume after a restart. */
  lastBalance(): Promise<Decimal | undefined>;
}

/**
 * Persists paper-bot activity. Balance snapshots are only taken while flat,
 * so a restart resumes from the last closed trade; an open position at
 * shutdown is not restored.
 */
export async function createPrismaJournal(
  prisma: PrismaClient,
  strategy: StrategyIdentity,
): Promise<PrismaBotJournal> {
  const { id: strategyId } = await prisma.strategy.upsert({
    create: { ...strategy, enabled: true },
    update: { configuration: strategy.configuration },
    where: { name_version: { name: strategy.name, version: strategy.version } },
  });

  return {
    async lastBalance() {
      const latest = await prisma.balanceHistory.findFirst({ orderBy: { timestamp: 'desc' } });
      return latest === null ? undefined : new Decimal(latest.balance.toString());
    },
    async recordBalance({ balance, equity, timestamp }) {
      await prisma.balanceHistory.create({
        data: { balance: balance.toString(), equity: equity.toString(), timestamp },
      });
    },
    async recordEvent(event) {
      await prisma.botEvent.create({
        data: {
          message: event.message,
          metadata: event.metadata,
          symbol: event.symbol,
          type: event.type,
        },
      });
    },
    async recordTrade(trade) {
      await prisma.trade.create({
        data: {
          entryPrice: trade.entryPrice.toString(),
          entryTime: trade.entryTime,
          exitPrice: trade.exitPrice.toString(),
          exitReason: trade.exitReason,
          exitTime: trade.exitTime,
          fees: trade.fees.toString(),
          profitLoss: trade.profitLoss.toString(),
          quantity: trade.quantity.toString(),
          side: TradeSide.BUY,
          status: TradeStatus.CLOSED,
          strategyId,
          symbol: trade.symbol,
        },
      });
    },
  };
}
