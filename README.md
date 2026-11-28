# Trading Bot

Experimental algorithmic trading platform built for backtesting and paper trading.

> This project never places real orders in its MVP. Historical or simulated results are not a guarantee of future performance.

## Status

The project is in its bootstrap phase. Its default and only execution mode is `paper`.

## Technology

- Node.js and TypeScript (strict mode)
- Fastify, Zod and Pino
- Prisma with PostgreSQL/Supabase planned for persistence
- Vitest, ESLint and Prettier

## Requirements

- Node.js 22 or newer
- npm

## Installation

```bash
npm install
```

## Environments

No `.env` file, not even an example, is versioned. Create `.env.development` and/or `.env.test`
locally (both are git-ignored) with the variables below.

Only two environments are accepted:

- `development` uses the database identity `trading-bot-dev`.
- `test` uses the database identity `trading-bot-test`.

The configuration validator rejects a mismatch, so a test run cannot be configured with the
development database name.

| Variable                  | Required | Default | Description                                         |
| ------------------------- | -------- | ------- | --------------------------------------------------- |
| `NODE_ENV`                | yes      | —       | `development` or `test`                             |
| `TRADING_MODE`            | yes      | —       | Must be `paper`                                     |
| `DATABASE_NAME`           | yes      | —       | `trading-bot-dev` or `trading-bot-test`             |
| `DATABASE_URL`            | yes      | —       | PostgreSQL connection string                        |
| `PORT`                    | no       | `3000`  | API port (binds to `127.0.0.1`)                     |
| `PAPER_INITIAL_BALANCE`   | no       | `1000`  | Virtual starting balance                            |
| `PAPER_FEE_RATE`          | no       | `0.001` | Fee per side (0.1 %)                                |
| `RISK_PER_TRADE`          | no       | `0.01`  | Fraction of capital risked per trade                |
| `RISK_REWARD`             | no       | `2`     | Take-profit distance as a multiple of the risk      |
| `STOP_LOSS_PERCENTAGE`    | no       | `0.02`  | Fixed stop distance from entry                      |
| `MARKET_SYMBOL`           | no       | `BTCUSDT` | Symbol shown and traded by the paper bot          |
| `MARKET_TIMEFRAME`        | no       | `1h`    | Candle timeframe                                    |
| `TELEGRAM_ENABLED`        | no       | `false` | See [docs/telegram.md](docs/telegram.md)            |
| `TELEGRAM_BOT_TOKEN`      | no       | —       | Required when Telegram is enabled                   |
| `TELEGRAM_CHAT_ID`        | no       | —       | Required when Telegram is enabled                   |

Never commit `.env*` files or database credentials.

## Scripts

```bash
npm run dev
npm run build
npm run start
npm run test
npm run test:watch
npm run test:coverage
npm run lint
npm run format
npm run typecheck
```

## Safety

- Paper trading is the only supported mode in this MVP.
- No exchange adapter or live-order functionality is implemented.
- TEST and DEVELOPMENT database configuration will be introduced as separate, guarded environments before persistence is added.

## Development approach

The codebase follows TDD: write a failing test, implement the smallest correct behavior, then refactor while keeping the suite green.
