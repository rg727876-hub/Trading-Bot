# Trading Bot

Experimental algorithmic trading platform built for backtesting and paper trading.

> This project never places real orders. Historical or simulated results are not a guarantee of
> future performance.

## Status

The only execution mode is `paper`. Implemented so far:

- Market data validation, a local historical provider and a read-only Binance klines adapter.
- EMA, RSI, MACD and ATR indicators with `decimal.js`.
- Strategy V1 (EMA 20/50 + RSI 14 + MACD 12/26/9).
- Fee-aware risk management, position sizing, stop loss and take profit.
- Backtesting without look-ahead, with realistic gap fills and percentage metrics.
- A live paper bot fed by closed candles, persisted through Prisma when a database is reachable.
- REST API, React dashboard and optional Telegram lifecycle notifications.

See [docs/](docs/) for each module.

## Technology

- Node.js and TypeScript (strict mode)
- Fastify, Zod and Pino
- Prisma with PostgreSQL/Supabase
- React + Vite dashboard
- Vitest, ESLint and Prettier

## Requirements

- Node.js 22 or newer
- npm

## Installation

```bash
npm install
npm --prefix frontend install
npx prisma migrate deploy   # against the database in DATABASE_URL
```

## Environments

No `.env` file, not even an example, is versioned. Create `.env.development` and/or `.env.test`
locally (both are git-ignored) with the variables below. The app loads `.env.<NODE_ENV>` and
validates everything at startup.

Only two environments are accepted:

- `development` uses the database identity `trading-bot-dev`.
- `test` uses the database identity `trading-bot-test`.

The configuration validator rejects a mismatch, so a test run cannot be configured with the
development database name.

| Variable                | Required | Default   | Description                                      |
| ----------------------- | -------- | --------- | ------------------------------------------------ |
| `NODE_ENV`              | yes      | —         | `development` or `test`                          |
| `TRADING_MODE`          | yes      | —         | Must be `paper`                                  |
| `DATABASE_NAME`         | yes      | —         | `trading-bot-dev` or `trading-bot-test`          |
| `DATABASE_URL`          | yes      | —         | PostgreSQL connection string                     |
| `PORT`                  | no       | `3000`    | API port (binds to `127.0.0.1`)                  |
| `PAPER_INITIAL_BALANCE` | no       | `1000`    | Virtual starting balance                         |
| `PAPER_FEE_RATE`        | no       | `0.001`   | Fee per side (0.1 %)                             |
| `RISK_PER_TRADE`        | no       | `0.01`    | Fraction of capital risked per trade, fees incl. |
| `RISK_REWARD`           | no       | `2`       | Take-profit distance as a multiple of the risk   |
| `STOP_LOSS_PERCENTAGE`  | no       | `0.02`    | Fixed stop distance from entry                   |
| `MARKET_DATA_SOURCE`    | no       | `none`    | `none` or `binance` (public, read-only klines)   |
| `MARKET_SYMBOL`         | no       | `BTCUSDT` | Symbol shown and traded by the paper bot         |
| `MARKET_TIMEFRAME`      | no       | `1h`      | Candle timeframe (`1m` … `1w`)                   |
| `MARKET_POLL_SECONDS`   | no       | `60`      | How often new candles are requested              |
| `TELEGRAM_ENABLED`      | no       | `false`   | See [docs/telegram.md](docs/telegram.md)         |
| `TELEGRAM_BOT_TOKEN`    | no       | —         | Required when Telegram is enabled                |
| `TELEGRAM_CHAT_ID`      | no       | —         | Required when Telegram is enabled                |

Never commit `.env*` files or database credentials.

## Scripts

```bash
npm run dev                # API with live reload
npm run dashboard:dev      # dashboard (proxies /api to the API)
npm run build
npm run start
npm run test               # unit tests, no database or network needed
npm run test:integration   # database tests; needs a reachable TEST database (.env.test)
npm run test:watch
npm run test:coverage
npm run dashboard:test
npm run lint
npm run format
npm run typecheck
```

## Safety

- Paper trading is the only supported mode; it cannot be changed through configuration.
- The only exchange integration reads public market data. There is no API key handling and no
  order submission code.
- TEST and DEVELOPMENT databases are separate, guarded environments.

## Development approach

The codebase follows TDD: write a failing test, implement the smallest correct behavior, then
refactor while keeping the suite green.
