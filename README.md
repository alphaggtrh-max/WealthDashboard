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
- `/research` — EODHD historical prices and company fundamentals
- `/news` — Public financial headlines and FRED macro observations
- `/settings` — Provider configuration status

The previous HTML workspaces remain available at `/terminal.html`, `/portfolio.html` and `/portfolio-tracker.html` during migration.

## Environment variables

Set these in Vercel → Project → Settings → Environment Variables:

- `EODHistoricalData` — EOD Historical Data API token
- `FINNHUB_API_KEY` — optional quote fallback
- `TRADING212_API_KEY` — Trading 212 API key
- `TRADING212_API_SECRET` — Trading 212 API secret
- `TRADING212_ENV` — `live` or `demo`

Never expose provider secrets in client-side code. Trading 212 integration is read-only.

## API endpoints

The existing Vercel serverless endpoints remain in place:

- `/api/market` — quotes, provider status and FRED macro observations
- `/api/history` — EODHD daily historical prices
- `/api/company` — EODHD company fundamentals
- `/api/news` — public RSS aggregation
- `/api/trading212` — read-only Trading 212 account summary and positions

Quote refresh cadence, real-time exchange entitlements, history depth and rate limits depend on provider plans. Historical charts use daily data, not intraday ticks.

This is a personal research workspace, not investment advice.
