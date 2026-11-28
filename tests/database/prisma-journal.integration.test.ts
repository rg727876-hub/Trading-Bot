import { PrismaClient } from '@prisma/client';
import { Decimal } from 'decimal.js';
import { afterAll, describe, expect, it } from 'vitest';

import { loadConfiguration } from '../../src/config/config.js';
import { createPrismaJournal } from '../../src/database/prisma-journal.js';
import { assertSafeTestDatabaseConfiguration } from '../../src/database/test-database-guard.js';

const configuration = loadConfiguration('test');
assertSafeTestDatabaseConfiguration(configuration);

const prisma = new PrismaClient({ datasources: { db: { url: configuration.database.url } } });
const testId = `journal-${Date.now()}`;
// Far-future timestamp so this snapshot is the latest and easy to clean up.
const snapshotTime = new Date('2999-01-01T00:00:00.000Z');

afterAll(async () => {
  await prisma.trade.deleteMany({ where: { symbol: testId } });
  await prisma.botEvent.deleteMany({ where: { symbol: testId } });
  await prisma.balanceHistory.deleteMany({ where: { timestamp: snapshotTime } });
  await prisma.strategy.deleteMany({ where: { name: testId } });
  await prisma.$disconnect();
});

describe('Prisma bot journal', () => {
  it('records events, closed trades and balance snapshots, and restores the balance', async () => {
    const journal = await createPrismaJournal(prisma, {
      configuration: {},
      name: testId,
      version: '1',
    });

    await journal.recordEvent({ message: 'started', symbol: testId, type: 'BOT_STARTED' });
    await journal.recordTrade({
      entryPrice: new Decimal('100'),
      entryTime: new Date('2026-01-01T00:00:00.000Z'),
      exitPrice: new Decimal('110'),
      exitReason: 'TAKE_PROFIT',
      exitTime: new Date('2026-01-01T05:00:00.000Z'),
      fees: new Decimal('0.21'),
      id: 'trade-1',
      profitLoss: new Decimal('9.79'),
      quantity: new Decimal('1'),
      status: 'CLOSED',
      symbol: testId,
    });
    await journal.recordBalance({
      balance: new Decimal('1009.79'),
      equity: new Decimal('1009.79'),
      timestamp: snapshotTime,
    });

    expect(await prisma.botEvent.count({ where: { symbol: testId } })).toBe(1);
    expect(await prisma.trade.findFirst({ where: { symbol: testId } })).toMatchObject({
      exitReason: 'TAKE_PROFIT',
      status: 'CLOSED',
    });
    expect((await journal.lastBalance())?.toString()).toBe('1009.79');
  });
});
