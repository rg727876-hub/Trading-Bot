# REST API

The Fastify API runs locally at `http://127.0.0.1:3000` by default. `PORT` can change the local
listening port. It exposes only paper-trading state and does not contain exchange credentials or
order submission code.

| Method | Endpoint                           | Purpose                                              |
| ------ | ---------------------------------- | ---------------------------------------------------- |
| GET    | `/api/status`                      | Status, symbol, timeframe, last signal               |
| GET    | `/api/balance`                     | Virtual balance and mark-to-market equity            |
| GET    | `/api/positions`                   | Open paper positions                                 |
| GET    | `/api/trades`                      | Closed simulated trades                              |
| GET    | `/api/performance`                 | Metrics plus max drawdown (absolute and %)           |
| GET    | `/api/market/:symbol?timeframe=1h` | Bot candles or provider candles (503 if unavailable) |
| POST   | `/api/bot/start`                   | Let the paper bot open and close positions           |
| POST   | `/api/bot/pause`                   | No new entries; stops/targets still apply            |
| POST   | `/api/bot/stop`                    | Same as pause, reported as stopped                   |
| POST   | `/api/backtest`                    | Run a local historical backtest                      |

`POST /api/backtest` accepts a symbol, timeframe, and an array of OHLCV candle payloads. Zod
validates the request shape (at most 10 000 candles); candle construction then validates market
values before backtesting. Fees, risk and stop settings come from the environment configuration.
The response includes `totalReturnPercent` and `maxDrawdownPercent`.

Start/Pause/Stop send Telegram notifications in the background: a slow or failing notification
never delays the response, and failures are logged.
