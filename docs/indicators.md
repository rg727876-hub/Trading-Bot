# Indicators

All indicator arithmetic uses `decimal.js`, avoiding JavaScript binary floating-point errors.

- **EMA** is seeded with the SMA of its first `period` prices (TA-Lib/TradingView convention).
  Output stays aligned to the input; warm-up entries are `undefined`.
- **RSI 14** applies Wilder smoothing. Entries before enough price changes are `undefined`; a flat
  market returns 50 once warmed up.
- **MACD 12/26/9** is calculated from SMA-seeded EMAs. Entries are `undefined` until the signal
  line is warmed up (the first 33 values for 12/26/9).
- **ATR 14** applies Wilder smoothing to true ranges. Entries before the warm-up period are
  `undefined`.

`IndicatorService` provides the V1 parameter set but contains no signal or trading rules. Those
rules belong to strategies. Every indicator is causal: the value at index `i` depends only on
inputs `0..i`.
