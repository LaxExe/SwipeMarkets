# SwipeMarkets

A mobile-first, read-only prediction market discovery and news platform built for speed, signal, and zero clutter. Inspired by modern short-form feeds, **SwipeMarkets** turns live Polymarket events, multi-outcome probability charts, and matched GDELT news headlines into a personalized, gesture-driven browsing experience backed by Next.js 15, Cloud Firestore, and Vercel Schedules.

**Live app:** [swipe-markets.vercel.app](https://swipe-markets.vercel.app) | **Website:** [lakshman-codes.github.io](https://lakshman-codes.github.io) | **Author:** [Lakshman on GitHub](https://github.com/LaxExe)

> [!NOTE]
> **Read-Only Discovery Platform:** SwipeMarkets is strictly read-only. It never handles wallets, deposits, authentication credentials for exchanges, or order execution — it aggregates public market probabilities and related journalism for fast market intelligence.

---

## Table of Contents

- [Key Features](#key-features)
- [Complete System Architecture & How It Works](#complete-system-architecture--how-it-works)
  - [High-Level Architecture Diagram](#high-level-architecture-diagram)
  - [Pipeline 1: Polymarket Ingestion & Normalization](#pipeline-1-polymarket-ingestion--normalization)
  - [Pipeline 2: News Matching & Headline Grounding](#pipeline-2-news-matching--headline-grounding)
  - [Pipeline 3: Personalized Interest Graph & Ranking Engine](#pipeline-3-personalized-interest-graph--ranking-engine)
  - [Pipeline 4: Dual-Backend Storage Layer (Firestore & Local JSON)](#pipeline-4-dual-backend-storage-layer-firestore--local-json)
  - [Pipeline 5: Scheduled Sync Workers](#pipeline-5-scheduled-sync-workers)
- [App Screens & Navigation](#app-screens--navigation)
- [API Reference](#api-reference)
- [Tech Stack](#tech-stack)
- [How to Build & Run](#how-to-build--run)
  - [Prerequisites](#prerequisites)
  - [Local Development (Fixtures Mode)](#local-development-fixtures-mode)
  - [Live Mode & Firebase / Vercel Deployment](#live-mode--firebase--vercel-deployment)
- [Running Tests & Quality Checks](#running-tests--quality-checks)
- [Repository Architecture](#repository-architecture)
- [Security & Privacy](#security--privacy)
- [About the Author](#about-the-author)

---

## Key Features

- **Vertical Swipe Discovery Feed**: Full-screen market cards (`For You`, `Trending`, `Sports`, `Explore`, `News`, `Profile`) with spring-physics gestures via `motion`, keyboard support, and cursor-based pagination.
- **Live Polymarket Odds & Price History**: Pulls event metadata, outcome probabilities, 24h movers, trade activity, and historical price series from Polymarket's Gamma, Data, and CLOB APIs.
- **Automated News Matching**: Pairs each prediction market event with relevant breaking headlines from GDELT using keyword extraction, entity matching, and per-event search term overrides.
- **Personalized Ranking Engine**: Tracks implicit impressions, swipes, saves, and hidden items per anonymous signed device cookie to build an evolving interest weight map and balanced feed mix.
- **Custom Topic Feeds**: Build, preview, and subscribe to custom keyword/tag feeds (`/feed/[feedId]`) with instant search and filtering.
- **Sports & League Hub**: Dedicated sports tab with league filtering and live event odds.
- **Dual-Mode Data Pipeline**: Runs seamlessly in `DATA_MODE=fixtures` (using real captured Polymarket snapshots in `fixtures/polymarket/` with a visible `Sample data` badge) or `DATA_MODE=live` against production providers.
- **Server-Only Firestore Security**: All client-side Firestore SDK access is denied by `firestore.rules`; every read and write flows through validated Next.js API route handlers using `firebase-admin`.
- **PWA & Offline Resilience**: Includes a service worker (`public/sw.js`) and TanStack Query caching for snappy repeat loads.

---

## Complete System Architecture & How It Works

### High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    Next.js 15 App Router (Frontend)                     │
│  /(tabs): For You · Explore · Trending · Sports · News · Profile · /m   │
│  TanStack Query · Zustand · Motion · Tailwind CSS v4 · Service Worker   │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTP / JSON (Signed Device Cookie)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     Next.js Route Handlers (/api/*)                     │
│  Feed & Ranking · Search · Events & Prices · News · Custom Feeds        │
│  Signals & Impressions · Saved & Hidden · Onboarding · Health           │
└──────────────────┬────────────────────────────────┬─────────────────────┘
                   │                                │
                   ▼                                ▼
┌──────────────────────────────────┐  ┌───────────────────────────────────┐
│  Ranking & Matching Engines      │  │  DataStore Abstraction            │
│  - buildEffectiveWeightMap()     │  │  - FirestoreDataStore (prod)      │
│  - scoreCandidates()             │  │  - LocalDataStore (dev/fixtures)  │
│  - buildFeedPageMix()            │  │  - Zod schema validation          │
│  - GDELT keyword news matcher    │  │                                   │
└──────────────────────────────────┘  └─────────────────┬─────────────────┘
                                                        ▲
                                                        │ Scheduled Sync
┌───────────────────────────────────────────────────────┴─────────────────┐
│              Sync Jobs (Vercel Schedules / Local Worker)                │
│  sync-events (*/5m) · sync-hot-prices (*m) · sync-tags (6h) · cleanup   │
│  Providers: Polymarket Gamma · Data API · CLOB · GDELT Doc API          │
└─────────────────────────────────────────────────────────────────────────┘
```

### Pipeline 1: Polymarket Ingestion & Normalization

Market ingestion lives under `src/server/providers/polymarket/`. Every upstream payload from Gamma (`gamma-api.polymarket.com`), Data API (`data-api.polymarket.com`), and CLOB (`clob.polymarket.com`) is validated against strict Zod schemas derived from real captured fixtures (`fixtures/polymarket/*.json`). Events are normalized into unified `EventDoc` and `MarketDoc` records and transformed into UI-ready card views via `buildCardView()`.

### Pipeline 2: News Matching & Headline Grounding

The news matching engine (`src/server/matching/` and `src/server/providers/news/`) extracts high-signal keywords and entities from market titles, queries the GDELT Document API with enforced request throttling (`NEWS_MIN_INTERVAL_MS`), caches query results, and links relevant articles to events (`ArticleDoc` / `ArticleLinkDoc`). Users and operators can refine query terms per event via `/api/events/[id]/news-terms`.

### Pipeline 3: Personalized Interest Graph & Ranking Engine

Personalization (`src/server/ranking/`) operates without requiring user accounts:
1. Each browser receives an HMAC-signed device cookie (`/api/device`) signed with `DEVICE_SECRET`.
2. User actions — onboarding picks, swipes (`/api/signals`), impressions (`/api/impressions`), saves (`/api/saved`), and hides (`/api/hidden`) — update per-device interest weights.
3. On each `/api/feed` request, `buildEffectiveWeightMap()`, `scoreCandidates()`, and `buildFeedPageMix()` rank active events, exclude recently seen items, and interleave exploration candidates with high-affinity markets.

### Pipeline 4: Dual-Backend Storage Layer (Firestore & Local JSON)

All persistence goes through the `DataStore` interface (`src/server/db/store.ts`):
- **`FirestoreDataStore`**: Production backend powered by `firebase-admin` and Cloud Firestore (`firestore.rules`, `firestore.indexes.json`).
- **`LocalDataStore`**: Zero-dependency JSON file store (`LOCAL_DB_PATH`, automatically falling back to `/tmp` on serverless runtimes) used for local development, fixture demos, and automated CI tests.

### Pipeline 5: Scheduled Sync Workers

Background data refreshes are defined in `vercel.json` using `@vercel/schedules` and mirrored in `src/worker/` for local execution:
- `sync-events` (`*/5 * * * *`): Fetches and upserts active Polymarket events and markets.
- `sync-hot-prices` (`* * * * *`): Refreshes live odds on trending and high-activity events.
- `sync-tags` (`0 */6 * * *`): Syncs category and topic taxonomy tags.
- `cleanup` (`0 4 * * *`): Prunes expired cache entries, old impressions, and stale records.

---

## App Screens & Navigation

| Route | Purpose |
| --- | --- |
| `/` | Personalized **For You** vertical swipe feed |
| `/explore`, `/explore/reel` | Category discovery grid and full-screen explore reel |
| `/trending` | Top movers and highest-volume active markets |
| `/sports` | Sports markets filtered by league |
| `/news` | Aggregated market-moving news stories linked to live odds |
| `/feed/[feedId]` | Custom user-defined topic feed |
| `/m/[slug]` | Full market detail view with probability chart, activity, and matched news |
| `/profile` | Saved markets, custom feeds, interest weights, and reset controls |
| `/welcome` | First-run onboarding interest picker |

---

## API Reference

| Endpoint Group | Routes | Description |
| --- | --- | --- |
| **Feed & Discovery** | `GET /api/feed`, `/api/explore`, `/api/trending`, `/api/movers`, `/api/search` | Ranked feed pages, trending markets, 24h movers, and full-text search |
| **Events & Prices** | `GET /api/events/[id]`, `/history`, `/activity`, `/news`, `/api/prices` | Event details, price history series, trade activity, and matched headlines |
| **Sports** | `GET /api/sports`, `/api/sports/leagues` | League list and sports market listings |
| **News** | `GET /api/news`, `/api/news/article`, `/api/news/images` | Market-linked news feed and article metadata |
| **Personalization** | `/api/device`, `/api/onboarding`, `/api/signals`, `/api/impressions`, `/api/interests`, `/api/saved`, `/api/hidden` | Signed device session, swipe/impression telemetry, interest management, bookmarks, and hides |
| **Custom Feeds** | `GET/POST /api/feeds`, `/api/feeds/[id]`, `/api/feeds/preview` | Create, preview, update, and delete custom keyword/tag feeds |
| **Schedules & Health** | `/api/schedules/*`, `GET /api/health` | Private scheduled sync endpoints and service health check |

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15 (App Router), React 19, TypeScript 5.7 |
| Styling & Motion | Tailwind CSS v4, `motion`, Lucide icons, IBM Plex Sans |
| State & Data Fetching | TanStack React Query v5, Zustand v5 |
| Validation & Logging | Zod, Pino |
| Database | Firebase Cloud Firestore (`firebase-admin`) / Local JSON Store |
| Scheduling & Hosting | Vercel, `@vercel/schedules` |
| Testing | Vitest, Testing Library, MSW, Playwright, `@axe-core/playwright` |

---

## How to Build & Run

### Prerequisites

- **Node.js 22 LTS** (see `.nvmrc`)
- **pnpm** (`corepack enable`)

### Local Development (Fixtures Mode)

```bash
pnpm install
cp .env.example .env
pnpm db:seed
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). With `DATA_MODE="fixtures"` (the default in `.env.example`), the app loads real captured Polymarket fixtures from `fixtures/polymarket/` and displays a **Sample data** indicator.

### Live Mode & Firebase / Vercel Deployment

1. **Configure Cloud Firestore (optional for persistent production storage)**:
   - Create a Firebase project and enable Cloud Firestore.
   - Deploy rules and indexes:
     ```bash
     npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes
     ```
   - Set `DB_BACKEND="firestore"`, `DATA_MODE="live"`, `DEVICE_SECRET` (32+ random bytes), and `FIREBASE_SERVICE_ACCOUNT_JSON` in your environment variables.
2. **Run locally in live mode with the background sync worker**:
   ```bash
   DATA_MODE=live pnpm dev:all
   ```
3. **Production build**:
   ```bash
   pnpm build && pnpm start
   ```

---

## Running Tests & Quality Checks

| Command | Description |
| --- | --- |
| `pnpm lint` | Run ESLint across the codebase |
| `pnpm typecheck` | Run strict TypeScript type checking (`tsc --noEmit`) |
| `pnpm test` | Run Vitest unit, contract, and API test suites |
| `pnpm test:e2e` | Run Playwright end-to-end and accessibility (`@axe-core/playwright`) tests |
| `pnpm check` | Full CI gate (`lint` + `typecheck` + `test`) |
| `pnpm fixtures:capture` | Capture fresh Polymarket & GDELT fixtures (strips trader identity fields) |

---

## Repository Architecture

```
SwipeMarkets/
├── vercel.json                   # Vercel Functions & @vercel/schedules definitions
├── firebase.json                 # Firestore rules & index config
├── firestore.rules               # Deny-all client access rules (server Admin SDK only)
├── firestore.indexes.json        # Composite Firestore query indexes
├── fixtures/polymarket/          # Real captured Polymarket JSON fixtures for offline dev/CI
├── scripts/
│   ├── seed.ts                   # Seed data store from captured fixtures
│   └── capture-fixtures.ts       # Capture & sanitize fresh provider fixtures
├── tests/                        # Unit, contract, API, and Playwright E2E tests
└── src/
    ├── app/
    │   ├── (tabs)/               # Main tabbed views (For You, Explore, Trending, Sports, News, Profile)
    │   ├── m/[slug]/             # Individual market detail page
    │   ├── welcome/              # Onboarding screen
    │   └── api/                  # REST route handlers & private scheduled sync routes
    ├── components/               # Shared UI primitives and navigation chrome
    ├── features/                 # Domain UI modules (feed, explore, detail, news, sports, profile)
    ├── stores/                   # Zustand client state stores
    ├── shared/                   # Shared TypeScript contracts and constants
    ├── server/
    │   ├── db/                   # DataStore interface, FirestoreDataStore, LocalDataStore
    │   ├── providers/            # Polymarket (Gamma, Data, CLOB) & GDELT news clients
    │   ├── ranking/              # Interest weights, candidate scoring, and feed mixing
    │   ├── matching/             # Keyword extraction and news-to-event matching
    │   ├── search/               # Search & custom feed query evaluation
    │   └── http/                 # Signed device cookies, rate limiting, and request guards
    └── worker/                   # Standalone local sync worker and job runners
```

---

## Security & Privacy

- **Zero Client Database Access**: `firestore.rules` explicitly denies all direct client reads and writes; all data access is mediated by validated Next.js API routes.
- **No PII or Exchange Credentials**: Trader identity fields are stripped when capturing fixtures, and no wallets, login passwords, or trading keys are ever requested or stored.
- **Signed Anonymous Sessions**: Device preferences and saved markets are tied to an HMAC-signed cookie using `DEVICE_SECRET`.

---

## About the Author

Built by Lakshman, a first-year Computer Engineering student at the University of Waterloo. See more of my work at [lakshman-codes.github.io](https://lakshman-codes.github.io).
