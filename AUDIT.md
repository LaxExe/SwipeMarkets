# SwipeMarkets — Quality & Compliance Audit (`AUDIT.md`)

**Date:** 2026-11-30  
**Scope:** Phases 0–8 (Foundation, Data Layer, Reels Feed UI, News & Movers, Ranking & Personalisation, Explore & Sports, Profile / Custom Feeds / Share + OG, PWA & Polish, Audit)

## Non-negotiable Rules Verification (§3)

| # | Rule | Status | Evidence |
| --- | --- | --- | --- |
| R1 | Read public data only (no trading/order/auth/wallet endpoints) | PASS | `tests/unit/searchAndFeeds.test.ts` static denylist scan across `src/` |
| R2 | Browser talks only to our backend (no third-party API/CDN/font/analytics calls) | PASS | Fonts self-hosted via `@fontsource/ibm-plex-sans`; Firestore accessed server-side only via `firebase-admin` with default-deny `firestore.rules`; strict `connect-src 'self'` CSP in `next.config.ts` |
| R3 | Never invent markets, prices or headlines; visible "Sample data" badge in fixtures mode | PASS | `SampleDataBadge` rendered in `src/app/(tabs)/layout.tsx` when `DATA_MODE=fixtures`; fixtures captured from real Polymarket APIs |
| R4 | Show odds as market prices ("MARKET PRICE" / "Market: 62%") | PASS | `OutcomeRow`, `MarketCard`, `ExploreView`, `SportsView`, `NewsFeed`, and `/m/[slug]/opengraph-image.tsx`; verified by `tests/unit/copyLint.test.ts` |
| R5 | News beside price move is "Published around this time", never causal | PASS | `PriceChart.tsx`, `StoryViewer.tsx`, and `tests/unit/copyLint.test.ts` |
| R6 | Headlines return only `url, title, domain, publishedAt` (no body/images/summaries) | PASS | `serializeHeadline()` in `src/server/matching/headlines.ts`; verified by `tests/unit/news.test.ts` |
| R7 | No trader identities (strip wallets, tx hashes, names, profiles at ingestion) | PASS | `SafeTradeSchema` strips `proxy_wallet`, `transaction_hash`, `name`, `pseudonym`; `search.ts` omits `profiles`; verified by `tests/contract/polymarket.test.ts` & `tests/unit/api/feed.test.ts` |
| R8 | All outside text is plain text; `https:` links only with `rel="noopener noreferrer nofollow"` | PASS | `react/no-danger` ESLint rule + R1 scan; `canonicalizeUrl()` rejects `javascript:` & IP hosts (`tests/unit/news.test.ts`) |
| R9 | No casino styling, confetti, countdowns, or hype copy | PASS | Neutral `#0B0B0C` dark tokens, green/red data-only, verified by `tests/unit/copyLint.test.ts` |
| R10 | Every gesture has a visible button and keyboard shortcut | PASS | `MarketCard` (`✕`/`♥`/Rail/Details), `ReelsView` (`J/K/↑/↓/L/→/H/←/S/Enter/M`), `StoryViewer` (`←/→/Space/Esc`), `PwaSupport` (`?` shortcuts modal) |

## Automated Quality Gates

- `pnpm lint` (ESLint + `react/no-danger`): PASS
- `pnpm typecheck` (TypeScript `strict: true`): PASS
- `pnpm test` (Vitest unit, contract, and API suites): PASS
- `pnpm build` (Next.js 15 production build): PASS (`/` First Load JS < 180 KB budget)
