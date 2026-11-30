# SwipeMarkets

Mobile-first, read-only web app for browsing prediction markets (Polymarket) and related news headlines. Built with **Next.js 15 App Router**, **Firebase Cloud Firestore** (server-side Admin SDK), and **Vercel** (hosting + Vercel Schedules).

## Prerequisites

- Node.js 22 LTS (`.nvmrc`)
- `pnpm` (`corepack enable`)

## Quick start (local dev with fixtures)

```bash
pnpm install
cp .env.example .env
pnpm db:seed
pnpm dev
```

Open `http://localhost:3000`. In `DATA_MODE=fixtures` (default in `.env.example`), the app uses real captured Polymarket fixtures from `fixtures/polymarket/` with a visible **Sample data** badge.

## Live mode & Firebase / Vercel setup

1. **Firebase Cloud Firestore**:
   - Create a Firebase project and Cloud Firestore database.
   - Deploy security rules and indexes: `npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes`.
   - Set `DB_BACKEND="firestore"` and `FIREBASE_SERVICE_ACCOUNT_JSON` (or `FIREBASE_PROJECT_ID` + ADC) in `.env` / Vercel project environment variables.
   - All client SDK access is denied in `firestore.rules`; only server-side Next.js route handlers and sync jobs access Firestore via `firebase-admin` (Rule R2).
2. **Vercel Schedules**:
   - `vercel.json` defines private scheduled functions (`sync-events`, `sync-hot-prices`, `sync-tags`, `cleanup`) under `src/app/api/schedules/*` using `@vercel/schedules`.
   - For local live syncing without Vercel, run `DATA_MODE=live pnpm dev:all`.

## Scripts

| Script | Description |
| --- | --- |
| `pnpm dev` | Start Next.js dev server |
| `pnpm worker` | Run local sync worker (`DATA_MODE=live`) |
| `pnpm dev:all` | Run web server and local worker together |
| `pnpm db:seed` | Load captured fixtures into the configured data store |
| `pnpm fixtures:capture` | Capture fresh Polymarket & GDELT fixtures (strips trader identity fields per R7) |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Run TypeScript strict typecheck |
| `pnpm test` | Run Vitest unit, contract, and API tests |
| `pnpm test:e2e` | Run Playwright E2E tests |
| `pnpm check` | Full CI gate (`lint` + `typecheck` + `test`) |
