# SwipeMarkets — Assumptions & Verified Fields Log

## 2026-11-30 · Phase 0 · Lead (Firebase + Vercel Architecture)
- **Question:** BUILD_DOC.md §8/§11 specifies Prisma (SQLite/Postgres) and a long-running Node worker, while the owner requested Firebase and Vercel.
- **Decision:**
  - **Database:** Cloud Firestore via server-side `firebase-admin` SDK (`src/server/db/firestore.ts`), with a local JSON-backed `LocalDataStore` (`src/server/db/local.ts`) when `DB_BACKEND=local` so `DATA_MODE=fixtures`, local dev, and CI tests work without cloud credentials.
  - **Security Rules:** `firestore.rules` denies all direct client SDK reads/writes (`allow read, write: if false;`), preserving Rule R2 (browser talks only to `/api/*`).
  - **Scheduling:** Vercel Schedules (`vercel.json` + `@vercel/schedules` `handleSchedule` private routes under `src/app/api/schedules/*`) for production on Vercel, plus `pnpm worker` (`src/worker/index.ts`) for local development.
  - **Hot price refresh:** Vercel Schedules uses 5-field cron (1-minute minimum for `sync-hot-prices`), and `GET /api/prices` also refreshes stale hot prices on-demand when older than 30 s.
- **Reversible:** yes · **Needs owner input:** no (approved by owner)

## 2026-11-30 · Phase 0 · Lead (Verified Polymarket API Fields from Captured Fixtures)
Verified against real responses captured on 2026-11-30 into `fixtures/polymarket/*.20261130.json`:
- `GET /events/keyset?closed=false`: returns `{ events: Event[], next_cursor?: string }`.
- `GET /markets/keyset?id=...`: returns `{ markets: Market[], next_cursor?: string }`.
- **Event `(verify)` fields confirmed:**
  - `image`, `icon`: string URLs (not rendered in UI per §24 default).
  - `tags`: array of `{ id, label, slug, ... }`.
  - `description`: string.
  - `volume24hr`: optional number (present on active events, omitted on some low-volume events → fall back to sum of markets' `volume24hr`).
  - `endDate`: ISO timestamp string.
  - `series`: optional array of series objects (`{ id, slug, ... }`) + `seriesSlug`.
  - `startDate`, `createdAt`, `creationDate`: ISO timestamp strings.
  - Sports game start time: `gameStartTime` (on sports markets/events when present; never fall back to `endDate` for "Live").
- **Market `(verify)` fields confirmed:**
  - `groupItemTitle`: string (used as outcome label on multi-market events).
  - `createdAt`: ISO timestamp string.
  - `outcomes`, `outcomePrices`, `clobTokenIds`: JSON-encoded string arrays.
  - `oneDayPriceChange`, `bestBid`, `bestAsk`, `lastTradePrice`, `volume24hr`, `liquidityNum`, `liquidity`: optional numbers/strings.
  - `resolutionStatus` / `umaResolutionStatus`: optional strings.
- **`GET /sports`:** returns array of `{ id, sport, name, tags, primaryTagId, series }` where `tags` is a comma-separated string of tag IDs (e.g. `"1,100639,1186,105925"`).
- **`GET /v2/prices-history`:** returns `{ data: [{ timestamp, price, resolution_seconds }], pagination: { limit, offset, has_more, next_cursor } }`.
- **`GET /v2/trades`:** returns `{ data: [{ side, token_id, condition_id, size, price, timestamp, outcome, ... }] }`. Trader identity fields (`proxy_wallet`, `transaction_hash`, `name`, `pseudonym`) are stripped immediately at ingestion and in fixture capture (R7).
- **GDELT DOC 2.0:** Rate-limited this host IP ("Please limit requests to one every 5 seconds", >15 s latency). Added `GoogleNewsRssProvider` (`src/server/providers/news/googleNewsRss.ts`) behind the `NewsProvider` interface (§9.3) as the default primary news provider with `GdeltProvider` as fallback (configurable via `NEWS_PROVIDER=gdelt|rss`). All headlines still pass through `serializeHeadline` (R6) and `canonicalizeUrl` (R8).
- **Reversible:** yes · **Needs owner input:** no
