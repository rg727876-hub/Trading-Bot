# Live paper bot

`PaperTradingBot` runs the V1 strategy against live candles without ever placing a real order.

## Data

With `MARKET_DATA_SOURCE=binance`, `startMarketPolling` requests Binance's public klines every
`MARKET_POLL_SECONDS` (default 60). The adapter needs no API key and has no order capability;
candles still forming are discarded. With the default `MARKET_DATA_SOURCE=none` the bot receives
no data and stays idle.

## Cycle

1. The first batch only warms up indicator history; no trades are taken on past candles.
2. For every new closed candle:
   - the open position is checked against its stop loss and take profit;
   - the strategy is evaluated on the updated history;
   - while `RUNNING`, a `SELL` closes the position and a `BUY` opens one through the same
     `EntryPlanner` the backtest uses. Fills happen at the candle's close.
3. `PAUSED` and `STOPPED` block new entries and signal exits, but stops and targets on an open
   position are still enforced.

## Persistence

When the database is reachable, events, closed trades and balance snapshots are written through
the Prisma journal. On restart the bot resumes from the last balance snapshot. Snapshots are only
taken while flat, so a position open at shutdown is not restored. Journal failures are logged and
never interrupt trading; without a database the bot runs in memory only.
