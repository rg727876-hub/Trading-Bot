# Strategy V1

`EmaRsiMacdStrategy` implements the initial signal-only strategy. It never sizes, approves, or
executes an order.

- **BUY**: EMA 20 is above EMA 50, RSI 14 is above 50, and MACD is above its signal line.
- **SELL**: EMA 20 is below EMA 50.
- **HOLD**: every other situation, including less than 100 candles of history (EMA 50 is
  SMA-seeded at candle 50 and needs time to converge).

Signals include the action, symbol, timestamp, and the calculated indicator values as metadata.
They intentionally do not include a confidence score because this strategy does not calculate one.

The strategy accepts one symbol and timeframe per evaluation. `evaluateSeries` returns the signal
for every candle in one pass and is used by the backtest.
