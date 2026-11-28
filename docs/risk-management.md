# Risk management

Risk validation is a mandatory, pure step between a `BUY` signal and paper execution. It does not
place orders or mutate a portfolio.

The V1 `RiskManager` rejects a request with an explicit reason when the signal is invalid, the bot
is not running, the position limit has been reached, balance is insufficient, price/quantity is
invalid, or the potential loss at stop exceeds `riskPerTrade`.

`calculatePositionSize` uses:

```text
risk per unit = |entry price − stop loss| + fee rate × (entry price + stop loss)
position size = capital × risk per trade / risk per unit
```

Fees on both sides count as risk, so hitting the stop loses at most `capital × risk per trade`.
The `RiskManager` uses the same formula for its limit and adds the entry fee to its balance
check. When a tight stop sizes the position beyond the balance, `EntryPlanner` caps it to the
largest affordable quantity instead of discarding the trade.

All calculations use `decimal.js`. A zero risk configuration intentionally returns a zero size;
the Risk Manager then rejects any non-positive proposed quantity.

V1 provides a fixed-percentage stop loss and a risk/reward take profit. ATR-based protection is
deliberately deferred, keeping the two approaches separate.
