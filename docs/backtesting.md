# Backtesting

`BacktestEngine` processes historical candles strictly in timestamp order. For candle `n`, a
strategy receives only candles `0..n-1`; any resulting signal is executed at candle `n`'s opening
price. The current candle is therefore unavailable to signal generation, preventing look-ahead
bias.

Strategies may implement `evaluateSeries`, which computes indicators once (O(n) instead of O(n²)).
Its element `i` must equal `evaluate(candles[0..i])`; a test enforces this for the V1 strategy.

After entering at the open, the same candle is checked against the stop and take profit. A gap
through a protective price fills at the open, not at the protective price.

The engine runs the paper-trading ledger, the shared `EntryPlanner` (risk manager, fee-aware
sizing capped to the affordable quantity), fixed-percentage stop loss, and
risk/reward take profit. A position that remains open at the final candle is closed at that
candle's close with reason `BACKTEST_END`, making final balance and realized metrics explicit.

Metrics include totals, win rate, gross profit/loss, net P&L, average win/loss, profit factor, and
expectancy. Maximum drawdown is reported as an absolute currency decline from a previous equity
peak and as a percentage of that peak (`maxDrawdownPercent`); `totalReturnPercent` reports the
return on the initial balance. All numeric values use `decimal.js`.

`persistBacktestResult` maps the calculation result to the database record through a narrow
repository interface. A backtest without losing trades stores a `null` profit factor: the ratio
is undefined, and zero would wrongly suggest a losing strategy.
