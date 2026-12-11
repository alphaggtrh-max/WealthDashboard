# WealthDashboard

Personal market-intelligence and portfolio workspace built with **Next.js App Router, React and TypeScript**.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Application

- `/` — Market overview and watchlist
- `/portfolio` — Trading 212 read-only account sync
- `/income` — monthly income, recurring expenses and budget planning
- `/notebook` — personal income and expense ledger (syncs monthly income/fixed costs)
- `/calculator` — compound-growth calculator with fees and inflation
- `/research` — EODHD historical prices and company fundamentals
- `/news` — Public financial headlines and FRED macro observations
- `/settings` — Provider configuration status

The previous HTML workspaces remain available for compatibility at `/terminal.html`, `/portfolio.html` and `/portfolio-tracker.html`. The calculator, income/budget and notebook tools now have native React routes; the full portfolio CSV/data-management workflow is still being migrated.

## Database (Neon + Prisma)

The project includes a Prisma 6 schema for portfolios, positions, transactions, watchlists, notebook ledger entries, income, recurring expenses, budget settings, calculator scenarios and app preferences. The pooled Neon connection is used at runtime via `DATABASE_URL`; `DATABASE_URL_UNPOOLED` is reserved for direct database administration and migrations. Prisma Client is generated during install.

Add both connection strings to Vercel as Production (and Preview/Development if needed) environment variables. Do not commit real connection strings. After rotating any credentials that have been exposed, set the new values in Vercel.

For the first schema setup from a trusted local environment, run `npx prisma db push`. For subsequent schema changes, create and apply migrations with `npx prisma migrate dev`, then deploy them with `npx prisma migrate deploy`.

## Environment variables

Set these in Vercel → Project → Settings → Environment Variables:

- `EODHD_API_TOKEN` — EOD Historical Data API token
- `FINNHUB_API_KEY` — primary provider for quotes, US daily candles and company profiles
- `KV_REST_API_URL` and `KV_REST_API_TOKEN` — shared Upstash Redis / Vercel KV REST credentials for the atomic EODHD daily quota counter (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`)
- `TRADING212_API_KEY` — Trading 212 API key
- `TRADING212_API_SECRET` — Trading 212 API secret
- `TRADING212_ENV` — `live` or `demo`

Never expose provider secrets in client-side code. Trading 212 integration is read-only.

## API endpoints

The existing Vercel serverless endpoints remain in place:

- `/api/market` — quotes, provider status and FRED macro observations
- `/api/history` — Neon-first daily OHLCV history; provider calls occur only on cache misses
- `/api/history-admin` — authenticated preload queue and cache status
- `/api/history-refresh` — CRON_SECRET-protected daily incremental refresh (up to 18 symbols per run)
- `/api/company` — Finnhub-first company profiles/metrics with EODHD fallback capped at 20 requests per UTC day
- `/api/news` — public RSS aggregation
- `/api/trading212` — read-only Trading 212 account summary and positions

Quote refresh cadence, real-time exchange entitlements, history depth and rate limits depend on provider plans. Historical charts use daily data, not intraday ticks. Daily bars are stored in Neon and served from the database after the first successful fetch. The Settings page can queue the portfolio, watchlist, S&P 500 and Nasdaq-100. Vercel Cron refreshes up to 18 symbols per weekday, preserving two EODHD calls from the shared 20-call daily allowance. Set `CRON_SECRET` in Vercel for the scheduled updater. `HISTORY_LOOKBACK_YEARS` defaults to 1; increase it to 5 only when the configured provider plan permits five years of daily history.

This is a personal research workspace, not investment advice.
