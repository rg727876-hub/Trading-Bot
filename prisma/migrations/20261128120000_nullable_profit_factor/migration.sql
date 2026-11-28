-- profitFactor is undefined when a backtest has no losing trades; store NULL instead of 0.
ALTER TABLE "BacktestResult" ALTER COLUMN "profitFactor" DROP NOT NULL;
UPDATE "BacktestResult" SET "profitFactor" = NULL WHERE "losingTrades" = 0;
