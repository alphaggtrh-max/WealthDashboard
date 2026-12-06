# WealthDashboard

Personal portfolio dashboard and market-intelligence workspace.

**Start:** Open `index.html` (Personal Bloomberg Terminal). The original portfolio-first dashboard is preserved at `portfolio.html`; the established compatibility workspace is at `portfolio-tracker.html`.

## Personal Bloomberg Terminal

The terminal provides a provider-backed watchlist, benchmark monitor, historical daily-price charts, company fundamentals, global financial headlines and FRED macro indicators. It refreshes quotes every 60 seconds, news every 5 minutes and macro observations hourly.

### Market data configuration

Add `EODHistoricalData (or EODHD_API_TOKEN)` to Vercel Environment Variables. It powers quotes, historical charts, company fundamentals and the existing dividend forecast. Optionally add `FINNHUB_API_KEY` as a quote fallback. Redeploy after changing environment variables.

- `/api/market`: quotes, provider status and FRED macro observations.
- `/api/history`: historical daily prices for charting (EODHD).
- `/api/company`: company profile, valuation, operating metrics, share statistics and analyst ratings (EODHD).
- `/api/news`: public RSS headlines.

Quotes refresh every 60 seconds in the browser. Actual real-time status, exchange coverage, historical depth and rate limits depend on the provider plan and exchange entitlements. Historical charts use daily EOD data, not intraday ticks. Company fundamentals are provider-reported and may lag filings. The terminal does not claim exchange-grade consolidated real-time data, options chains or order-book depth. No synthetic prices are displayed.

Symbol formats are provider-specific; use suffixes such as `.US`, `.XETRA` or `.AS` where supported. The watchlist is stored in browser localStorage.

## Portfolio dashboard and Trading 212

The portfolio workspace retains portfolio history, positions, transaction history, allocation analytics, Trading 212 read-only sync through the existing Homeserver bridge, JSON backup/restore and the classic CSV/import workflow at `portfolio-tracker.html`. Existing local browser data remains in browser storage; export JSON regularly.

The Trading 212 bridge is read-only. API credentials remain on the Homeserver; the dashboard cannot place trades or move money.

## Dividend forecast

The CSV-based dividend forecast uses the EODHD dividend history/corporate actions endpoint and Frankfurter reference FX rates. It estimates future distributions where no future distribution has been announced and labels estimates accordingly. Tax settings are simplified and not individualized tax advice.

## Data quality and limitations

Prices, fundamentals, headlines and macro observations display source/timing information where available. Public RSS availability depends on publishers. FRED series are observations, not intraday market prices. This project is a personal research workspace, not investment advice.
