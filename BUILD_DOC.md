# SwipeMarkets — Agent Build Doc (v2.2)

> **Version 2.2 · updated November 30, 2026.** v2.1 added the app name SwipeMarkets and the design guide. v2.2 tightens the design guide (§17) for a restrained, professional look with no generic "AI" styling, and cuts unnecessary text from every screen (§5, §7). This replaces v1. It is the single source of truth for every agent that works on this project. If something here conflicts with a mockup, a code comment or an agent's assumption, **this doc wins**. If this doc is silent or ambiguous, the agent must stop, write down the question in `ASSUMPTIONS.md`, pick the most conservative option, and flag it to the lead.

---

## Table of contents

1. [How to use this doc](#1-how-to-use-this-doc)
2. [Product summary](#2-product-summary)
3. [Non-negotiable rules](#3-non-negotiable-rules)
4. [The experience (Instagram-style)](#4-the-experience-instagram-style)
5. [Screen-by-screen spec](#5-screen-by-screen-spec)
6. [Gestures, motion and feedback](#6-gestures-motion-and-feedback)
7. [Required states and copy](#7-required-states-and-copy)
8. [System architecture](#8-system-architecture)
9. [External data sources (verified Nov 2026)](#9-external-data-sources-verified-nov-2026)
10. [Data pipeline: sync, normalise, cache](#10-data-pipeline-sync-normalise-cache)
11. [Database schema (Prisma)](#11-database-schema-prisma)
12. [Shared TypeScript contracts](#12-shared-typescript-contracts)
13. [Our API (full contract)](#13-our-api-full-contract)
14. [Interests and ranking engine](#14-interests-and-ranking-engine)
15. [News matching engine](#15-news-matching-engine)
16. [Frontend architecture](#16-frontend-architecture)
17. [Design guide](#17-design-guide)
18. [Security, privacy and compliance](#18-security-privacy-and-compliance)
19. [Performance, PWA and accessibility budgets](#19-performance-pwa-and-accessibility-budgets)
20. [Testing strategy](#20-testing-strategy)
21. [Build plan: phases, agents and acceptance tests](#21-build-plan-phases-agents-and-acceptance-tests)
22. [Copy-paste prompts for each agent](#22-copy-paste-prompts-for-each-agent)
23. [Handoff, review and definition of done](#23-handoff-review-and-definition-of-done)
24. [Open items for the owner](#24-open-items-for-the-owner)
25. [Appendices](#25-appendices)

---

## 1. How to use this doc

**For the owner (you):**

1. Resolve the items in [§24 Open items](#24-open-items-for-the-owner) that block a public release. None block building the prototype.
2. Give the **Lead Agent prompt** in [§22](#22-copy-paste-prompts-for-each-agent) to your lead agent together with this whole file.
3. After Phase 0 and Phase 1 pass, hand the specialist prompts to the other agents (they can run in parallel; see the dependency graph in [§21](#21-build-plan-phases-agents-and-acceptance-tests)).
4. At the end of each phase, the agent shows you a demo script result and an assumptions list. Approve before the next phase starts.

**For every agent:**

- Read the whole doc once before writing code. Then re-read the sections listed for your phase.
- Your phase lists the folders you **own**. Do not edit files outside them except `src/shared/*` (and only after announcing the change to the lead, see [§23](#23-handoff-review-and-definition-of-done)).
- Never guess an external API field name. Capture a real response into `fixtures/`, then write the Zod schema from the fixture. Fields this doc marks **(verify)** were not confirmed in the official docs at the time of writing.
- Keep a running `ASSUMPTIONS.md` entry for anything you decided that this doc did not specify.

**Words used in this doc**

| Term | Meaning |
| --- | --- |
| Event | A Polymarket event: one question area that groups one or more markets (e.g. "Bank of Canada decision in December"). **The unit shown on a card.** |
| Market | One YES/NO question inside an event (e.g. "25 bps cut?"). Each market has outcome tokens with their own IDs. |
| Outcome | A tradeable side (Yes/No, or a named option). Has a price between 0 and 1. |
| Card | One full-screen feed item. Always represents one event. |
| Topic | A tag on an event (from Polymarket tags), lower-case slug, e.g. `bank-of-canada`. |
| Category | One of 8 fixed buckets: Politics, Sports, Crypto, Economy, Tech, Culture, World, Other. |
| Signal | A user action that changes interest weights (swipe, save, etc.). |
| Device | An anonymous browser identity (cookie). Stands in for a user account in v1. |
| Reels view | The full-screen, vertical, one-card-per-screen feed (Instagram Reels style). |
| Sheet | A bottom sheet that slides up over the current screen (Instagram comments style). |

---

## 2. Product summary

**SwipeMarkets** is a mobile-first, **read-only** web app that feels like Instagram but is about prediction markets. You flick through markets like Reels, swipe right on what interests you and left on what doesn't, and the app learns your interests, pulls in related news headlines, and builds feeds around the topics you care about.

**Who it's for:** curious people who follow news, politics, sports, tech or finance and want a quick, visual read of "what does the market think?", without betting.

**Version 1 includes**

| Area | What it is | Instagram analogue |
| --- | --- | --- |
| For You | Full-screen vertical swipe feed of market cards, personalised | Reels |
| Feed switcher | Dropdown at top of For You to switch between For You and your custom feeds | "Following / Favorites" dropdown |
| News | Scrollable feed of news stories with linked markets, plus a "Movers" stories rail on top | Home feed + Stories |
| Movers stories | Tap a ring to watch the day's biggest price moves for a topic, auto-advancing | Stories |
| Explore | Search bar, trending topic chips and a 2-column grid of markets | Explore grid |
| Sports | Sports markets grouped by game, league chips, Live / Today / Upcoming | — |
| Profile | Your interests, saved markets grid, hidden items, custom feeds as highlight circles, settings | Profile + Highlights |
| Detail sheet | Pull-up sheet with chart, rules summary, headlines, activity, similar markets | Comments sheet |
| Custom feeds | Feeds you define in plain words ("AI companies, Formula 1, Bank of Canada") | Saved collections |
| Share | Native share sheet with a link to our own market page | Share to… |
| Installable | Progressive Web App: add to home screen, full-screen, offline last feed | — |

**Out of scope for v1:** betting, wallets, deposits, trading links or "trade on…" buttons, sign-up or referral links, copying or following individual traders, showing trader names or wallets, comments or any user-generated content, push notifications, accounts and cross-device sync, native app-store builds, AI models of any kind.

**Success criteria for the prototype**

- A first-time user can pick categories, swipe 20 cards and see the feed visibly shift toward what they liked, in under 3 minutes.
- Swiping feels native at 60 fps on a mid-range phone (e.g. Pixel 6a, iPhone 12).
- At least 70% of cards show at least one relevant headline in the detail sheet (Phase 3 acceptance test).
- Every rule in §3 passes the Phase 8 audit.

---

## 3. Non-negotiable rules

Every agent must follow these. The QA agent verifies each one in Phase 8 with the check listed.

| # | Rule | Why | How QA verifies |
| --- | --- | --- | --- |
| R1 | **Read public data only.** Never call a trading, order, auth or wallet endpoint. Never ask for a wallet, key or private info. | Legal exposure; scope | `grep` the repo for `/order`, `/auth`, `api-key`, `wallet`, `privateKey`, `signature`; only allowed hits are in this doc's denylist test |
| R2 | **The browser talks only to our backend.** No direct browser calls to Polymarket, GDELT, favicon services, CDNs for fonts, or analytics. | Privacy, rate limits, swap-ability | Playwright test records all network requests; any host other than our origin fails (allowlist: our origin + Polymarket image host for `<img>` only if the owner approves, see §24) |
| R3 | **Never invent markets, prices or headlines.** Sample data is allowed only when `DATA_MODE=fixtures`, and then a visible "Sample data" badge is shown on every screen. | Trust | E2E test in fixtures mode asserts the badge on each tab; unit test asserts no hard-coded prices outside `fixtures/` |
| R4 | **Show odds as market prices.** Every price sits under a MARKET PRICE caption, or reads "Market: 62%" when it stands alone. Never "62% chance it will happen", "likely", "will win", or advice. | Not financial advice | Copy lint (§7.4) plus a component test that every price block renders its caption |
| R5 | **News beside a price move is "Published around this time"**, never "because", "caused", "why it moved", "driven by". | Correlation is not causation | Same copy lint |
| R6 | **Headlines link to the original publisher. Do not copy article text, images or summaries.** Show title, publisher domain, time only. | Copyright | Unit test on the headline serializer: only `title, domain, url, publishedAt` leave the server |
| R7 | **No trader identities.** Activity shows totals only. Drop wallet addresses and names at ingestion; never store them. | Privacy | Schema test: no `wallet`/`name`/`pseudonym` columns; ingestion unit test asserts fields are stripped |
| R8 | **All outside text is plain text.** Never render provider text as HTML. Only `https:` links, opened with `rel="noopener noreferrer nofollow"` and `target="_blank"`. | XSS / phishing | Unit test feeding `<script>` and `javascript:` URLs through serializers |
| R9 | **No casino styling.** No confetti, slot effects, flashing, countdown urgency timers, "hot streak" language or win/loss sounds. | Responsible design | §17.12 design review checklist, run in Phase 8 |
| R10 | **Every gesture has a visible button and a keyboard shortcut.** | Accessibility | E2E keyboard-only run through every tab |

The detail sheet ends with a short footer: *"Polymarket prices. Not a forecast or advice."* Profile → About carries the full line: *"Prices show what traders are paying on Polymarket. They are not facts, forecasts or advice."*

---

## 4. The experience (Instagram-style)

### 4.1 Feel

- **Full-bleed and immersive.** On a phone the app fills the screen edge to edge (respecting notches and the home indicator). There is no browser-looking chrome once installed as a PWA.
- **One thing at a time.** The For You feed shows one market per screen, like a Reel. The question is the hero.
- **Fast, physical gestures.** Cards follow your finger, tilt slightly, and snap. Everything responds within 100 ms.
- **Familiar layout.** Bottom tab bar with 5 icons, a plain top bar, rings for stories, a 3-column grid on Profile, sheets that pull up from the bottom.
- **Calm, dark, high-contrast.** No visual noise, no hype.

### 4.2 App shell

```
┌──────────────────────────────┐  ← status bar / safe-area top
│  For You ⌄                ⌕  │  ← top bar (52 px, solid --bg)
│                              │
│                              │
│        CONTENT AREA          │  ← 100dvh minus tab bar; cards are full-bleed under the top bar
│                              │
│                              │
├──────────────────────────────┤
│  ⌂     ◎     ▤     ◇     ○   │  ← bottom tab bar (56 px + safe-area bottom)
│ For   Exp-  News  Sports Pro-│
│ You   lore               file│
└──────────────────────────────┘
```

**Bottom tabs (left to right):** For You (home icon), Explore (compass), News (newspaper), Sports (trophy), Profile (circle avatar).

- Active tab: filled icon + label in primary text colour. Inactive: outline icon + secondary colour.
- Tapping the active tab again scrolls to the top / first card and refreshes (Instagram behaviour).
- Each tab keeps its own scroll position and state when you switch away and back.
- On desktop (≥ 768 px wide) the app is a centred 430 px column on a `#050505` backdrop; the tab bar stays at the bottom of the column. Arrow buttons for next/previous appear to the right of the column.

### 4.3 Navigation model

| From | Action | Goes to |
| --- | --- | --- |
| Any card | Tap card body or "Details" | Detail sheet (over the card) |
| Detail sheet | Drag down / tap backdrop / Esc | Back to the card |
| Feed switcher | Pick a custom feed | Reels view of that feed (same tab) |
| Explore tile | Tap | Reels view starting at that market, continuing through the grid's results |
| News story | Tap a linked market chip | Reels view of that story's linked markets |
| Movers ring | Tap | Story viewer (full-screen) |
| Profile highlight | Tap a custom feed circle | Reels view of that feed |
| Profile saved tile | Tap | Reels view through your saved markets |
| Share link `/m/[slug]` | Open | Reels view starting at that market, then continues into For You |

Every route is a real URL so the back button works (see §16.2).

---

## 5. Screen-by-screen spec

Layouts are for a 390 × 844 viewport. Measurements are in CSS px.

### 5.1 First run (onboarding)

Shown once per device, before the first For You load. Route: `/welcome`. One screen, one decision.

```
┌──────────────────────────────┐
│                              │
│ SwipeMarkets                 │  wordmark, 15 px semibold, --text-2
│                              │
│ What do you follow?          │  screen title, 30/34 semibold
│ Pick three or more.          │  15 px --text-2
│                              │
│ ⌂  Politics              ○   │  list rows, 56 px tall, hairline dividers
│ ◇  Sports                ●   │  icon 20 px --text-2, label 17 px,
│ ◇  Crypto                ○   │  check circle right (filled = picked)
│ ◇  Economy               ●   │
│ ◇  Tech                  ●   │
│ ◇  Culture               ○   │
│ ◇  World                 ○   │
│ ◇  Other                 ○   │
│                              │
│ [         Continue         ] │  primary button, disabled until 3 picked
│             Skip             │  text button
└──────────────────────────────┘
```

- A plain list, not a grid of icon tiles (tile grids are a generic template look, §17.2).
- Picking sets each chosen category weight to **+4** (not pinned). Skip leaves all weights at 0 (popular feed).
- **Gesture hint:** on the first card only, a single overlay along the bottom shows three small gesture glyphs with one or two words each: `↑ Next` · `→ More like this` · `← Less like this`. It fades out after the first gesture or tap, and never shows again (`localStorage` key `sm.hint.v1`, wrapped in try/catch).
- The "read-only, no betting" statement lives in Profile → About and on share images, not on this screen.

### 5.2 For You (Reels view)

Route: `/` (and `/feed/[feedId]` for custom feeds, same component).

```
┌──────────────────────────────┐
│ For You ⌄                 ⌕  │  top bar 52 px, solid --bg
│                              │
│ Economy · Bank of Canada     │  meta, 13 px --text-2
│                              │
│ Will the Bank of Canada      │  question, 30/34 semibold, -0.022em,
│ cut rates in December?       │  text-wrap: balance
│                              │
│ MARKET PRICE            24H  │  column captions, 11 px, --text-3, +0.06em
│ Yes                62%   ▲4  │  outcome rows, 17 px; numbers right-aligned
│ ━━━━━━━━━━━━━━━━━──────────  │  4 px bar, --text on --card-2
│ No                 38%   ▼4  │
│ ━━━━━━━━━━──────────────────  │
│ 3 more                       │  only if > 3 outcomes, 13 px --text-2
│                              │
│ ╱╲__╱‾‾╲_╱‾‾‾                │  7-day sparkline, 56 px, no labels
│                              │
│ $1.2M vol · Ends Dec 10      │  meta, 13 px --text-2
│                          ◻   │  rail: Save
│                          ↗   │        Share
│                          ⋯   │        More
│        (✕)        (♥)        │  56 px round icon buttons
│           Details            │  text button, 13 px
├──────────────────────────────┤
│  tab bar                     │
└──────────────────────────────┘
```

**Text on the card is kept to what a reader needs.** One meta line, the question, one caption row, the outcomes, one meta line, "Details". No instructions, no labels under icons, no "Source:" line (that's in the sheet).

**Price labelling (R4):** the single caption **MARKET PRICE** sits above every outcome list, so each number reads as a market price without repeating "Market:" on every row. The 24h column has its own caption **24H**, so changes show as `▲4` / `▼4` / `—`. Screen readers get the full sentence: "Yes, market price 62 percent, up 4 points in 24 hours."

**Meta line:** `Category · top topic`. In custom feeds the topic is replaced by the matched term with a search glyph: `Economy · ⌕ Bank of Canada`.

**Buttons:** two round icon buttons, 56 × 56, `--card` background, 1 px hairline: ✕ (icon in `--down`) and ♥ (icon in `--up`). Accessible names "Not interested" / "Interested"; tooltip on desktop hover. The gestures themselves carry the meaning, so the words aren't printed.

**Right-side rail:** three 44 × 44 icon buttons, 12 px apart, no text labels (bookmark, share and ⋯ are universally understood). Accessible names "Save", "Share", "More".

| Icon | Action |
| --- | --- |
| Bookmark (outline → filled when saved) | Toggle saved (+3 signal on save; no negative on unsave) |
| Share | Web Share API with `/m/[slug]`; fallback copies the link and shows "Link copied" |
| ⋯ | Opens the quick menu |

**Quick menu (long-press on card or tap ⋯)** — a short list sheet, one line per item, no descriptions:

- Not interested
- Less about *Bank of Canada* (confirm: "Show less about Bank of Canada?" · Yes / Cancel; Yes = weight −10 and the topic is hidden, §14.1)
- Why this market? → one plain line, e.g. "You follow Bank of Canada" · "Popular outside your topics" · "New market" · "Matches 'Formula 1'"
- Follow topics…
- Share
- Report a problem (opens `mailto:` to `FEEDBACK_EMAIL`, prefilled with the market id; hidden if unset)

**Card background:** flat `--bg`. No photos, gradients or blurred images behind text. Category is shown by the word in the meta line (§17.4), never by colour.

**Feed behaviour**

- Cards snap one per screen. Swiping past the last loaded card shows a skeleton until the next page arrives.
- The client requests the next page when **4 cards remain**.
- Prices of the visible card and the next two refresh every 30 s (§10.4). A changed price animates its bar width (200 ms); the number cross-fades. No flashing colours, no underline flash.
- Tapping the active "For You" tab returns to the first unseen card and refreshes.

**Feed switcher** — tapping "For You ⌄" opens a small menu:

```
  ✓ For You
    AI & chips
    F1 + Bank of Canada
  ─────────────
    New feed
    Edit feeds
```

The top bar label changes to the chosen feed's name and persists for the session.

### 5.3 Detail sheet

Opens over any card from "Details" or a tap on the card. Snap points: **60%** of screen height (default) and **95%** (drag up or scroll). Drag handle 36 × 4 px. Backdrop `--scrim`; tapping it closes; Esc closes. Focus is trapped inside and returns to "Details" on close. While open, the card behind scales to 0.97 (off under reduced motion).

Sections, top to bottom. Section titles are 13 px semibold `--text-2`, one or two words each.

1. **Header:** meta line, question (22/28 semibold), `Ends Dec 10, 2026 · Polymarket` (13 px `--text-2`).
2. **Outcomes:** every outcome, sorted by price, same rows and MARKET PRICE / 24H captions as the card.
3. **Chart:** top 3 outcomes; range control **1D · 1W · 1M · All**; y-axis 0–100%. Scrubbing shows a single readout above the chart: `Dec 3 · Yes 61%`. Headline markers are small ticks on the x-axis; tapping one shows the headline with the label "Published around this time" (R5).
4. **Rules:** first 280 characters of the description (verify field), then "More". Hidden if there's no description.
5. **News:** up to 5 headlines (§15). Row: 28 px domain monogram, title (2 lines), `reuters.com · 3h`. Whole row is a link. Empty: "No recent articles" + text button "Edit terms" (opens the key-term editor; edits are saved per event per device and used on refetch).
6. **Activity, 24h:** three figures in a row — **Trades** · **Volume** · **Largest trade**. Totals only (R7). No caption.
7. **Similar:** horizontal row of up to 8 mini tiles (shared topics, then 24h volume). Tapping one replaces the sheet content, with ‹ back in the sheet header.
8. **Action bar (sticky at the bottom):** four icon buttons with one-word labels: **Follow** · **Save** · **Pass** · **Share**.
9. **Footer (11 px `--text-3`):** "Polymarket prices. Not a forecast or advice."

**Follow** opens a short list of the event's topics and its category with checkmarks (all ticked). "Done" applies +5 and pins each ticked topic (`add_interest`).

**Dwell signal:** if the sheet stays open ≥ 8 s, record `dwell` (+0.5) once per event per session.

### 5.4 News tab

Route: `/news`. Layout is the Instagram home feed: stories rail on top, then a vertical list of posts.

```
┌──────────────────────────────┐
│ News                Latest ⌄ │  sort menu: Latest | Most active
│ ◯    ◯    ◯    ◯    ◯    ◯   │  movers rail: 60 px rings, 11 px label
│ For  Poli Econ Cryp Sprt Tech │  first ring = "For you"
│ All  Politics  Economy  …    │  category filter (text tabs, underline = selected)
├──────────────────────────────┤
│ reuters.com · 2h             │  13 px --text-2
│ Bank of Canada signals it    │  headline 17/23 semibold, 3 lines max
│ could cut again in December  │
│ +2 sources                   │  13 px --text-2, only if clustered
│ MARKET PRICE                 │  caption, 11 px --text-3
│ ┌────────────┐┌────────────┐ │  up to 3 market tiles, horizontal scroll
│ │Dec cut?    ││CAD above   │ │  question (2 lines), 15 px
│ │Yes 62%     ││0.75? Yes 18%│ │  leading outcome + price, 15 px semibold
│ └────────────┘└────────────┘ │
│ ──────────────────────────── │  hairline
└──────────────────────────────┘
```

- **Latest:** newest story first. **Most active:** by summed 24h volume of linked markets.
- **Category filter:** All · Politics · Economy · Crypto · Tech · Sports · Culture · World, as plain text tabs (not pill chips).
- A story with no linked markets above the match threshold is **not shown**.
- Tapping the headline opens the publisher. Tapping a market tile opens the Reels view of that story's markets.
- Pull to refresh (§6.4). Infinite scroll, 15 stories per page.

**Movers rail**

- Rings: "For you" (top 5 followed topics combined), then one ring per category with ≥ 3 movers. Inside each ring: the category's icon, 24 px, `--text`.
- A **mover** = an open event whose leading market moved ≥ 5 pts in 24h with ≥ $10,000 24h volume (constants in `src/shared/constants.ts`).
- Up to 10 movers per ring, sorted by absolute change.
- Ring: 2 px `--text` ring when unseen; 1 px `--line` ring when all frames were viewed in the last 12 h (`localStorage`).

**Story viewer** (full-screen, route `/news/movers/[ringId]`):

```
┌──────────────────────────────┐
│ ▬▬▬ ▬▬▬ ▭▭▭ ▭▭▭ ▭▭▭       ✕  │  progress segments, 2 px
│ Politics · 3h                │  13 px --text-2
│                              │
│ Will X win the leadership    │  question 24/30 semibold
│ race?                        │
│                              │
│ MARKET PRICE, 24H            │  caption
│ 41%  →  57%                  │  44 px semibold, tabular
│ ▲16                          │  17 px, --up
│ ╱‾‾‾‾╱‾‾‾‾‾                  │  24h line, 96 px
│                              │
│ Published around this time   │  13 px --text-2, only if a headline exists
│ Title of the article…        │  15 px link, 2 lines
│ theglobeandmail.com · 4h     │
│                              │
│ [        View market       ] │  secondary button
└──────────────────────────────┘
```

- Each frame shows for **6 s**. Tap right third = next, left third = previous, hold = pause, swipe down = close, swipe left/right = next/previous ring.
- Reduced motion: no auto-advance; ‹ › buttons instead.
- "View market" opens the Reels view at that event.

### 5.5 Explore tab

Route: `/explore`.

```
┌──────────────────────────────┐
│ ⌕ Search                     │  search field, 40 px, 10 px radius, --card
│ Fed rates  NBA  OpenAI  Oil  │  trending topics: plain text chips, no "#"
├──────────────────────────────┤
│ ┌───────┐┌───────┐           │  2-column masonry grid, 8 px gaps
│ │Economy││Sports │           │  tile: --card, 14 px radius
│ │       │├───────┤           │  meta 11 px, question 15/20 (3 lines),
│ │Q…     ││Q…     │           │  leading outcome + price 15 px semibold
│ │Yes 62%││Yes 18%│           │
│ └───────┘└───────┘           │
└──────────────────────────────┘
```

- **Grid (no query):** "popular now" (top 24h volume) and "new this week", interleaved 2:1, hidden items removed. Tile heights vary with the question length (natural masonry), not with a fixed alternating pattern.
- **Trending:** the 12 topics with the highest summed 24h volume, excluding generic tags (Appendix C). No label; the row explains itself.
- **Search:** debounce 300 ms; minimum 2 characters. Results: a row of matching **topics**, then the **markets** grid. When the field is focused and empty, the last 8 searches show (local only, each removable with ✕).
- **Save as feed:** a text button "Save as feed" at the end of the topic row when a query has results.
- Tapping a tile opens the Reels view at that tile; swiping up continues through the results in order. Swipes there still record signals.
- The grid tile caption follows R4: the tile shows the leading outcome name and price ("Yes 62%") under a grid-level MARKET PRICE caption that sits above the first row.

### 5.6 Sports tab

Route: `/sports`.

```
┌──────────────────────────────┐
│ Sports                    ⧉  │  ⧉ = open the list in the Reels view
│ All  NBA  NFL  EPL  NHL      │  league tabs (text, underline = selected)
│ [ Live | Today | Upcoming ]  │  segmented control
│                MARKET PRICE  │  column caption, right-aligned
├──────────────────────────────┤
│ • Live · NBA                 │  6 px --down dot, steady (no pulse)
│ TOR  Raptors           44%   │  team rows 17 px, numbers right-aligned
│ BOS  Celtics           56%   │
│ Started 7:30 PM · $310K vol  │  13 px --text-2
│ +4 markets                   │  text button
├──────────────────────────────┤
│ …                            │
└──────────────────────────────┘
```

- **Is it sports?** An event is sports if it has a `gameId`, or any market has a `sportsMarketType`, or any of its tags is in the tag set from `GET /sports` (cached daily). Only these appear here; no non-sports cards (Phase 5 test).
- **League tabs:** built from `GET /sports` metadata matched to event tags; only leagues with ≥ 1 open event.
- **Live / Today / Upcoming** uses the game start time (verify field name in the fixture; do **not** fall back to end date for "Live"). Times in the device's local time zone. With no start time: listed under Upcoming with "Time TBA".
  - Live: start ≤ now and not resolved or closed.
  - Today: start later today (local).
  - Upcoming: start after today, soonest first.
- **Resolved or closed markets are excluded.**
- Team abbreviations from `/teams` when available. No team logos in v1 (licensing).

### 5.7 Profile tab

Route: `/profile`.

```
┌──────────────────────────────┐
│ Profile                   ⚙  │
│                              │
│ ◯    ◯    ◯    ◯             │  feeds row: 60 px circles, first letter,
│ AI   F1   BoC  New           │  last circle "+" = New
│                              │
│ Saved 34   Following 12   Hidden │  text tabs with counts
├──────────────────────────────┤
│ ┌───┐┌───┐┌───┐              │  Saved: 3-column square grid, 2 px gaps
│ └───┘└───┘└───┘              │
└──────────────────────────────┘
```

No avatar, no stats banner, no explanatory sentence. The device has no identity to show, and the counts are already on the tabs.

**Saved:** 3-column square tiles (question 3 lines + leading outcome price). Newest first. Long-press → Remove. Closed markets stay, with "Closed" in the meta line.

**Following** (the user's interests, strongest first):

| Element | Behaviour |
| --- | --- |
| Row | Topic name, and on the right a 4-segment strength meter (filled segments = strength; a hollow ✕ glyph for negative). Pinned topics show a small pin glyph |
| Drag handle | Reorder. Dropping between two rows sets this topic's weight to the midpoint of its neighbours (keeps pin state) |
| Swipe row left | Remove (weight → 0, unpinned) with Undo toast |
| Tap row | Small menu: Pin / Unpin, Remove |
| "Follow a topic" (last row) | Topic search (`/api/search?type=topics`); adds with +5, pinned |
| "Reset recommendations" (text button at the end of the list) | Confirm: "Reset recommendations? Clears followed topics, hidden topics and swipe history. Saved and feeds stay." · Reset / Cancel |

**Hidden:** two short lists — Topics and Markets — each row with "Unhide".

**Settings (⚙):** Reduce motion (System / On / Off) · Keyboard shortcuts · About (read-only statement, full disclaimer, data sources and last update times, GDELT credit) · Clear data on this device (confirm) · Version.

**Feeds row:** circles show the feed's first letter (no emoji). Tap opens the feed; long-press → Edit / Delete.

### 5.8 Custom feed editor

Sheet opened from "New feed", "Edit feeds", the Profile feeds row, or "Save as feed".

```
  New feed                         Cancel
  ─────────────────────────────────────
  Name      F1 + Bank of Canada
  Include   (AI companies ✕) (Formula 1 ✕)
            (Bank of Canada ✕)  Add…
  Exclude   (crypto ✕)  Add…
  ─────────────────────────────────────
  23 markets                     [ Save ]
```

- Typing a comma or Enter turns text into a chip. Max 10 include and 10 exclude terms, 2–40 characters each.
- The count ("23 markets") updates live (debounced 500 ms) via `POST /api/feeds/preview`.
- Zero results: the count reads "No matches. Try broader words.".

### 5.9 Shareable market page

Route: `/m/[slug]`. Server-rendered so link previews work.

- `<title>`: the question. Open Graph image: generated server-side (Next.js `ImageResponse`) showing the question, the top outcome "Market: 62%", the date and "SwipeMarkets · read-only". Must include the as-of time.
- Opening it loads the Reels view starting at that event, then continues into For You.
- If the event is closed: shows final prices and a "Closed" badge.
- `noindex` until the owner approves public release (§24).

---

## 6. Gestures, motion and feedback

### 6.1 Gesture map

| Where | Gesture | Result | Button | Keyboard |
| --- | --- | --- | --- | --- |
| Reels | Swipe up / down | Next / previous card | ↑ ↓ arrow buttons (desktop) | ↓ / ↑ or J / K |
| Reels | Swipe right | Interested (+2), card flies right, next card; headlines prefetch | ♥ button | → or L |
| Reels | Swipe left | Not interested (−2), event hidden, next card, "Hidden · Undo" toast 5 s | ✕ button | ← or H |
| Reels | Double-tap | Save (+3) with a bookmark pop animation (no confetti) | Save on rail | S |
| Reels | Tap card body | Open detail sheet | Details | Enter or Space |
| Reels | Long-press 450 ms | Quick menu | ⋯ More | M |
| Reels | — | Undo last swipe | Undo in toast | U or Ctrl/Cmd+Z |
| Sheet | Drag down > 25% or fast flick | Close | ✕ / backdrop | Esc |
| Stories | Tap right / left third | Next / previous frame | Next / Previous (reduced motion) | → / ← |
| Stories | Hold | Pause | Pause button | Space |
| Stories | Swipe down | Close | ✕ | Esc |
| Lists | Pull down at top | Refresh | Refresh in top bar menu | R |

**Right swipe follow-up:** the next card appears as normal and a toast says "More like *Bank of Canada*" for 2 s. No action button, and the swipe never force-opens a sheet.

### 6.2 Swipe physics (exact numbers)

- **Axis lock:** decide the axis after **10 px** of travel; whichever of |dx| or |dy| is larger wins, and the other axis is ignored for the rest of the gesture.
- **Horizontal commit:** release with |dx| > **30% of card width**, or velocity > **0.5 px/ms** in that direction (flick) with |dx| > 40 px.
- **Below threshold:** spring back to centre (`stiffness 400, damping 32`).
- **While dragging horizontally:** card translates with the finger, rotates `dx / cardWidth × 6°` (max 6°), and the swipe feedback (§17.8) fades in: right = ♥ "INTERESTED", left = ✕ "NOT INTERESTED", opacity = min(1, |dx| / (0.3 × width)).
- **On commit:** card animates to ±120% width over **200 ms ease-out**, then the next card slides in from below over 200 ms.
- **Vertical:** handled by native scroll-snap (see §16.4). The card has `touch-action: pan-y` so the browser owns vertical scrolling and we own horizontal drags.
- **Double-tap:** two taps within 250 ms and 24 px of each other = Save. Because a tap on the card body might be the first half of a double-tap, a **single tap on the card body opens the sheet after a 250 ms wait**. Tapping "Details" opens the sheet instantly (no wait).
- **Haptics:** where `navigator.vibrate` exists (Android), 10 ms on swipe commit and 15 ms on save. Respect reduced motion (no vibration).

### 6.3 Motion tokens

| Motion | Duration | Easing |
| --- | --- | --- |
| Card commit / enter | 200 ms | ease-out `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| Sheet open / close | 280 ms | spring `stiffness 320, damping 34` |
| Toast in / out | 160 ms | ease-out |
| Price bar change | 200 ms | ease-out |
| Story progress | linear over 6 s | linear |
| Save fill | 160 ms scale 1 → 1.15 → 1 | ease-out |

**Reduced motion** (`prefers-reduced-motion: reduce` or the in-app setting): no tilt, no fly-out (cross-fade 120 ms instead), no story auto-advance, no scale effects, no smooth scrolling.

### 6.4 Pull to refresh

On News, Explore, Sports and Profile lists: pull down > 64 px at scroll top shows a spinner and refetches. In the Reels view, refresh is done by tapping the active tab icon (pulling down there means "previous card").

### 6.5 Toasts

Bottom-centre, above the tab bar, max 1 visible (new replaces old). 4 s default, 5 s for Undo. Each toast is announced via an `aria-live="polite"` region.

---

## 7. Required states and copy

### 7.1 States per screen

Every state is one short line plus at most one action. No illustrations, no apologies, no exclamation marks.

| State | What the user sees |
| --- | --- |
| Loading (first) | Skeleton in the exact shape of a card (meta line, 3 question lines, 2 outcome rows, sparkline). Shown only if loading takes > 150 ms, so fast loads don't flash. No shimmer under reduced motion |
| Loading (next page) | One skeleton card at the end of the feed |
| Offline or API error, with cache | Cached cards plus a slim bar under the top bar: "Offline · Updated 12 min ago" + "Retry" |
| Offline or error, no cache | Centred: "Can't load markets" + "Retry" |
| One provider down | That section only: "News unavailable" (auto-retry with backoff, no button) |
| No headlines | "No recent articles" + "Edit terms" |
| Empty custom feed | "No matches" + "Edit feed" |
| End of feed | "You're all caught up" + "Show more topics" (raises the explore share to 50% for this session) |
| Closed market | "Closed" in the meta line; caption reads FINAL PRICE instead of MARKET PRICE |
| Sample data mode | Small "Sample data" label, top-left of every screen (`--warn`, 11 px, 1 px outline) |
| Prices older than 5 min | "As of 3:42 PM" in the meta line |

### 7.2 Number and date formatting

- Prices: whole percent, "62%", always under a MARKET PRICE caption or written as "Market: 62%" when standing alone (e.g. share image). Below 1%: "<1%". Above 99%: ">99%".
- Change: "▲4", "▼12", "—" inside a 24H column; "▲4 pts (24h)" when standing alone.
- The percent sign is set at 80% of the number's size. Tabular digits everywhere.
- Volume: `$950`, `$12.4K`, `$1.2M`, `$3.1B` (`Intl.NumberFormat` compact, en-CA, USD), followed by "vol".
- Dates: "Ends Dec 10" (this year), "Ends Jan 3, 2027" (other year), "Ends today", "Ends in 3 h" (< 24 h; static, never a ticking countdown, R9).
- Relative time: "now", "12 min", "3h", "2d" (no "ago" in tight meta lines; "Updated 12 min ago" in sentences).

### 7.3 Copy deck

All user-facing strings live in `src/shared/copy.ts`. No string literals in JSX except punctuation. The whole interface uses fewer than ~150 distinct strings; if you're adding a long one, it probably belongs in About.

```ts
export const copy = {
  // captions
  marketPrice: "Market price",          // rendered in caps via CSS
  finalPrice: "Final price",
  change24h: "24h",
  marketInline: (pct: string) => `Market: ${pct}`,
  publishedAround: "Published around this time",
  // actions
  details: "Details",
  follow: "Follow",
  save: "Save",
  pass: "Pass",
  share: "Share",
  undo: "Undo",
  retry: "Retry",
  editTerms: "Edit terms",
  editFeed: "Edit feed",
  saveAsFeed: "Save as feed",
  showMoreTopics: "Show more topics",
  // accessible names
  interested: "Interested",
  notInterested: "Not interested",
  // toasts (≤ 5 words)
  saved: "Saved",
  hidden: "Hidden",
  linkCopied: "Link copied",
  moreLike: (topic: string) => `More like ${topic}`,
  showLessPrompt: (topic: string) => `Show less about ${topic}?`,
  // states
  offline: (t: string) => `Offline · Updated ${t} ago`,
  cantLoad: "Can't load markets",
  noHeadlines: "No recent articles",
  noMatches: "No matches",
  caughtUp: "You're all caught up",
  sampleData: "Sample data",
  // legal
  footer: "Polymarket prices. Not a forecast or advice.",
  disclaimer: "Prices show what traders are paying on Polymarket. They are not facts, forecasts or advice.",
  readOnly: "SwipeMarkets is read-only. You can't bet here.",
};
```

### 7.4 Copy lint

The test fails if any of these appear in `copy.ts` or rendered JSX text (case-insensitive):

- **Rules R4/R5:** `bet now`, `place a bet`, `wager`, `win big`, `odds of winning`, `chance it will`, `will happen`, `guaranteed`, `sure thing`, `hot streak`, `because of`, `caused`, `why it moved`, `driven by`, `trade now`, `deposit`, `sign up`, `referral`.
- **Generic filler (§17.2):** `oops`, `awesome`, `let's`, `get started`, `unlock`, `discover`, `seamless`, `powerful`, `supercharge`, `journey`, `magic`, `effortless`, `revolutionary`, `✨`, any `!`, any emoji.
- **Length:** toasts > 5 words, buttons > 2 words, empty-state lines > 6 words.

---

## 8. System architecture

### 8.1 Overview

```
                        ┌──────────────────────────────────────────┐
  Phone / desktop       │            Our server (Node 22)          │
  browser (PWA)         │                                          │
 ┌───────────────┐      │  ┌──────────────┐    ┌────────────────┐  │      ┌──────────────────────┐
 │ Next.js React │ HTTPS│  │ Next.js app  │    │ Sync worker    │──┼─────▶│ Polymarket Gamma API │
 │ UI + SW cache │◀────▶│  │ (route       │    │ (node, cron-   │  │      ├──────────────────────┤
 └───────────────┘      │  │  handlers,   │    │  like loops)   │──┼─────▶│ Polymarket Data API  │
  only talks to         │  │  SSR, OG img)│    │                │  │      ├──────────────────────┤
  our origin (R2)       │  └──────┬───────┘    └───────┬────────┘  │      │ GDELT DOC 2.0 API    │
                        │         │   Prisma           │           │      └──────────────────────┘
                        │         ▼                    ▼           │
                        │  ┌────────────────────────────────────┐  │
                        │  │ SQLite (dev) / Postgres (deployed) │  │
                        │  │ events, markets, prices, articles, │  │
                        │  │ device state, provider cache       │  │
                        │  └────────────────────────────────────┘  │
                        └──────────────────────────────────────────┘
```

- **Next.js app** serves pages and our `/api/*` routes. Route handlers read from the database first and only call providers on a cache miss (through the same provider clients, with the same rate limiter).
- **Sync worker** is a separate long-running Node process (`pnpm worker`) that keeps the database fresh: events/markets every 5 min, hot prices every 30 s, news for categories every 30 min, sports metadata daily. In development both run with `pnpm dev:all` (uses `concurrently`).
- All provider calls go through one **HTTP client** with timeouts, retries, per-host rate limiting and the provider cache table (stale-on-error).

### 8.2 Tech stack (pin these major versions)

| Concern | Choice | Notes |
| --- | --- | --- |
| Language | TypeScript 5.x, `strict: true` | No `any` without a `// reason:` comment |
| Runtime | Node 22 LTS | `.nvmrc` |
| Package manager | pnpm 9 | |
| Framework | Next.js 15 App Router | Route handlers for API; RSC where it helps, client components for the feed |
| Styling | Tailwind CSS 4 | Tokens in CSS variables (§17) |
| Gestures / motion | Framer Motion (`motion` package) | Horizontal drag, sheet, toasts |
| Server state | TanStack Query 5 | Caching, prefetch, retries |
| UI state | Zustand | Session state: current feed, undo stack, toasts, sheet |
| Charts | Custom SVG sparkline; `visx` or lightweight custom line chart in the sheet | Keep bundle small (§19) |
| Icons | `lucide-react` | Tree-shaken imports only |
| Validation | Zod 3 | All external data and all API inputs |
| ORM / DB | Prisma 5; SQLite (dev), Postgres 16 (deploy) | Same schema; JSON columns stored as `String` on SQLite |
| Worker | `tsx` + simple interval scheduler (`setInterval` with jitter and locking) | |
| Logging | `pino` | JSON logs, request id |
| Tests | Vitest, Testing Library, Playwright, `@axe-core/playwright`, MSW for provider mocks | |
| Lint/format | ESLint (next + typescript), Prettier | CI blocks on errors |
| Fonts | IBM Plex Sans (variable), **self-hosted** via `next/font/local` | No Google Fonts CDN (R2); see §17.5 |

### 8.3 Repository layout and folder ownership

```
swipe-markets/
├─ README.md                    # setup, scripts, env, architecture summary (Lead)
├─ ASSUMPTIONS.md               # running decisions log (everyone appends)
├─ BUILD_DOC.md                 # this file
├─ .env.example
├─ prisma/
│  ├─ schema.prisma             # Lead (Phase 0); changes via lead only
│  └─ seed.ts                   # loads fixtures into DB for DATA_MODE=fixtures
├─ fixtures/
│  ├─ polymarket/               # raw captured responses (Data agent)
│  └─ gdelt/                    # raw captured responses (News agent)
├─ scripts/
│  └─ capture-fixtures.ts       # hits real endpoints, saves raw JSON
├─ src/
│  ├─ app/
│  │  ├─ (tabs)/layout.tsx      # app shell + tab bar (Feed UI agent)
│  │  ├─ (tabs)/page.tsx        # For You (Feed UI)
│  │  ├─ (tabs)/feed/[feedId]/page.tsx  # custom feed Reels (Feed UI)
│  │  ├─ (tabs)/explore/        # Discovery agent
│  │  ├─ (tabs)/news/           # News agent
│  │  ├─ (tabs)/sports/         # Discovery agent
│  │  ├─ (tabs)/profile/        # Profile agent
│  │  ├─ welcome/               # onboarding (Feed UI)
│  │  ├─ m/[slug]/              # share page + OG image (Profile agent)
│  │  ├─ api/                   # route handlers (owner per route, see §13)
│  │  ├─ manifest.ts            # PWA manifest (QA agent)
│  │  └─ layout.tsx             # html, fonts, providers (Lead)
│  ├─ components/ui/            # primitives: Button, Chip, Sheet, Toast, Skeleton, Tabs (Feed UI)
│  ├─ features/
│  │  ├─ feed/                  # MarketCard, ReelsView, gestures, ActionRail (Feed UI)
│  │  ├─ detail/                # DetailSheet, Chart, Activity (Feed UI; headlines block by News)
│  │  ├─ news/                  # StoryPost, MoversRail, StoryViewer (News)
│  │  ├─ explore/               # SearchBar, ExploreGrid (Discovery)
│  │  ├─ sports/                # GameCard, LeagueChips (Discovery)
│  │  └─ profile/               # InterestsList, SavedGrid, FeedEditor (Profile)
│  ├─ server/
│  │  ├─ http/                  # fetch wrapper, rate limiter, provider cache (Data)
│  │  ├─ providers/polymarket/  # gamma.ts, dataApi.ts, schemas.ts, normalize.ts (Data)
│  │  ├─ providers/news/        # NewsProvider.ts, gdelt.ts, schemas.ts (News)
│  │  ├─ ranking/               # signals.ts, weights.ts, score.ts, mix.ts (Ranking)
│  │  ├─ matching/              # keywords.ts, headlines.ts, stories.ts (News)
│  │  ├─ search/                # customFeeds.ts, search.ts (Profile + Discovery)
│  │  ├─ device.ts              # device cookie (Lead)
│  │  ├─ rateLimit.ts           # per-device API limits (Lead)
│  │  └─ db.ts                  # Prisma client singleton (Lead)
│  ├─ worker/
│  │  ├─ index.ts               # scheduler (Data)
│  │  └─ jobs/                  # syncEvents.ts, syncHotPrices.ts, syncCategoryNews.ts, syncSports.ts
│  └─ shared/
│     ├─ types.ts               # contracts (§12) — Lead approves changes
│     ├─ constants.ts           # signal table, thresholds, mix (Ranking owns values)
│     ├─ copy.ts                # strings (§7.3)
│     ├─ categories.ts          # tag → category mapping (Appendix C) (Data)
│     └─ format.ts              # price, volume, date formatters (Feed UI)
└─ tests/
   ├─ unit/                     # mirrors src/
   ├─ contract/                 # fixture-based schema tests
   └─ e2e/                      # Playwright specs per tab
```

### 8.4 Environment variables (`.env.example`)

```bash
# Database
DATABASE_URL="file:./dev.db"          # Postgres in deploy: postgresql://...

# Data mode: live = real providers; fixtures = seeded sample data with "Sample data" badge
DATA_MODE="live"

# Provider base URLs (never hard-code elsewhere)
GAMMA_BASE_URL="https://gamma-api.polymarket.com"
POLY_DATA_BASE_URL="https://data-api.polymarket.com"
CLOB_BASE_URL="https://clob.polymarket.com"
GDELT_DOC_URL="https://api.gdeltproject.org/api/v2/doc/doc"

# Throttles (ms) and timeouts
NEWS_MIN_INTERVAL_MS=5000
PROVIDER_TIMEOUT_MS=8000

# Device cookie signing (32+ random bytes, base64)
DEVICE_SECRET="change-me"

# Optional
FEEDBACK_EMAIL=""
LOG_LEVEL="info"
PUBLIC_BASE_URL="http://localhost:3000"
ALLOW_INDEXING="false"
```

### 8.5 Scripts (`package.json`)

| Script | Does |
| --- | --- |
| `pnpm dev` | Next.js dev server |
| `pnpm worker` | Sync worker |
| `pnpm dev:all` | Both, via `concurrently` |
| `pnpm db:migrate` / `db:reset` / `db:seed` | Prisma migrate, reset, seed from fixtures |
| `pnpm fixtures:capture` | Capture real provider responses into `fixtures/` |
| `pnpm lint` / `typecheck` / `test` / `test:e2e` | Quality gates |
| `pnpm check` | lint + typecheck + unit + contract tests (CI gate) |

---

## 9. External data sources (verified Nov 2026)

Checked against the official docs on November 29, 2026. Polymarket's docs have moved some endpoints since v1 of this doc (notably price history and trades are now `/v2` on the Data API). **Agents must still re-check the docs and capture fixtures before coding.** Full docs index: `https://docs.polymarket.com/llms.txt`. Gamma OpenAPI spec: `https://docs.polymarket.com/api-spec/gamma-openapi.yaml`.

### 9.1 Polymarket Gamma API — events, markets, tags, search, sports

Base: `https://gamma-api.polymarket.com` · no key needed · REST uses camelCase.

| Use | Endpoint | Key params / notes |
| --- | --- | --- |
| List events | `GET /events/keyset` | `closed=false`, `limit`, `after_cursor`, `tag_id`. Keyset pagination: response has `next_cursor`; pass it back as `after_cursor` with the same filters |
| Event by id / slug | `GET /events/{id}`, `GET /events/slug/{slug}` | |
| List markets | `GET /markets/keyset` | `closed=false`, `limit`, `after_cursor`, `tag_id`, `resolution_status`, `sports_market_types`; identifier filters (`id`, `slug`, `clob_token_ids`, `condition_ids`, …) accept up to 100 values — **use this for batched price refresh** |
| Market by id / slug | `GET /markets/{id}`, `GET /markets/slug/{slug}` | |
| Tags | `GET /tags?limit=`, `GET /tags/slug/{slug}`, `GET /tags/slug/{slug}/related-tags/tags` | Related tags help "Similar markets" and topic expansion |
| Search | `GET /public-search?q=` | Only `q` is documented. Returns `events`, `tags`, `profiles`, `pagination{hasMore,totalResults}`. **Discard `profiles`** (R7) |
| Sports metadata | `GET /sports`, `GET /sports/market-types`, `GET /teams?league=` | Sports detection and league chips |
| Series | `GET /series/{id}` | Recurring events; used for the diversity rule |

**Documented fields** (camelCase): Event — `id`, `slug`, `title`, `markets`, `gameId`, `teams[]` (with `ordering` home/away). Market — `id`, `slug`, `question`, `conditionId`, `clobTokenIds` (**JSON-encoded string**), `outcomes` (**JSON-encoded string**), `outcomePrices` (**JSON-encoded string**), `volume24hr`, `liquidity` (string), `active`, `closed`, `lastTradePrice`, `oneDayPriceChange`, `bestBid`, `bestAsk`, `endDateIso`, `startDateIso`, `resolutionStatus` (`inactive|active|resolved`), `sportsMarketType`. Tag — `id`, `slug`, `label`.

**(verify) fields** — likely present but not confirmed in the docs pages read; capture a fixture and confirm before use: event `image`/`icon`, event `tags[]`, event/market `description`, market `groupItemTitle` (label for multi-market events), event `volume24hr`, event `endDate`, event `series`, game start time field for sports, market `createdAt`.

**Rate limits (per IP, 10-second windows):** general 4,000; `/events` 500; `/markets` 300; listings combined 900; `/tags` 200; `/public-search` 350. Exceeding them delays/queues requests rather than rejecting. **Our budget: stay under 20% of each limit.**

### 9.2 Polymarket Data API — price history, trades, volume

Base: `https://data-api.polymarket.com` · public · raw API uses snake_case.

| Use | Endpoint | Key params | Response |
| --- | --- | --- | --- |
| Price history | `GET /v2/prices-history` | `token_id` (required); exactly one of `interval` (`1d`, `1w`, `1m`, `max`) **or** `start`+`end` (epoch s, end exclusive, ≤ 15 days) **or** `as_of`; optional `bucket_seconds` (60–86400); `cursor` | `data[]` oldest-first `{timestamp, price, resolution_seconds}`; `pagination{limit,has_more,next_cursor}` |
| Trades | `GET /v2/trades` | `condition` (condition id), `limit`, `next_cursor` | `data[]` newest first: `side, token_id, condition_id, size, price, timestamp, outcome` (+ `proxy_wallet`, `transaction_hash`, `title`). **Drop `proxy_wallet` and `transaction_hash` immediately (R7)** |
| Live volume (event) | `GET /v2/live-volume` | `event_id` | `data.taker_volume_total`, `data.conditions[]` |
| Open interest | `GET /v2/oi` | `condition` | optional, not used in v1 |

Rate limits (v2): general 800 / 10 s; `/v2/trades` 300; `/v2/prices-history` 200. **Do not use** `/v2/holders`, `/v2/positions`, `/v2/activity` (they expose traders; R7).

Note: the CLOB host `https://clob.polymarket.com` still lists a public `/prices-history` and price endpoints (`/price`, `/midpoint`, `POST /prices` with up to 500 token ids). Use them only as a fallback if `/v2/prices-history` is unavailable, behind the same client. Never touch CLOB order or auth endpoints (R1).

**Optional real-time (v1.1, not required for v1):** public market WebSocket `wss://ws-subscriptions-clob.polymarket.com/ws/market`; subscribe with `{"assets_ids":[...],"type":"market"}`; events `book`, `price_change`, `last_trade_price`; client must send `PING` every 10 s. Sports stream `wss://sports-api.polymarket.com/ws` (server pings every 5 s; reply `pong`). If used, the **worker** connects, never the browser (R2), and pushes to clients via Server-Sent Events.

### 9.3 GDELT DOC 2.0 API — news

Base: `https://api.gdeltproject.org/api/v2/doc/doc` · free · no key.

| Param | Our value |
| --- | --- |
| `query` | Key terms with operators, e.g. `("Bank of Canada" OR "interest rate") sourcelang:english` |
| `mode` | `artlist` |
| `format` | `json` |
| `timespan` | `7d` (per-event headlines), `1d` (category stories) |
| `maxrecords` | `50` (max 250) |
| `sort` | `datedesc` for News tab; `hybridrel` for per-event headlines, then re-sort by date ourselves |

Operators available inside `query`: `"exact phrase"`, `(a OR b)` (no nesting), `-exclude`, `domain:`, `near N:"a b"`, `sourcelang:`, `sourcecountry:`, `theme:`. Coverage is a rolling 3 months; 65 languages machine-translated.

**(verify) JSON fields** — the docs do not list artlist JSON keys. Expected: `articles[]` with `url`, `title`, `seendate` (format `YYYYMMDDTHHMMSSZ`), `domain`, `language`, `sourcecountry`, `socialimage`. Capture a fixture and confirm. **Do not use `socialimage`** (R6).

**Throttle:** one request at a time globally, at least `NEWS_MIN_INTERVAL_MS` (5 s) apart, priority queue (see §15.5). Cache 30 min per normalised query.

All news access goes through the `NewsProvider` interface (§12) so GDELT can be swapped later.

---

## 10. Data pipeline: sync, normalise, cache

### 10.1 HTTP client (`src/server/http/`)

Every outbound request uses `providerFetch(host, path, params, opts)`:

- Timeout `PROVIDER_TIMEOUT_MS` (8 s) via `AbortController`.
- Retries: up to 2 on network errors, 429 and 5xx, with exponential backoff `500 ms × 2^n + random(0–250 ms)`. Never retry 4xx other than 429.
- Per-host token bucket: Gamma 100 req / 10 s, Data API 60 req / 10 s, GDELT 1 req / 5 s (serialised queue). Requests wait for a token rather than fail.
- Circuit breaker per host: after 5 consecutive failures, open for 60 s; while open, serve cached data and mark `stale: true`.
- Writes every successful raw body to `ProviderCache` (key = host + path + sorted params) with `fetchedAt`. On failure, returns the last good body plus its timestamp.
- Logs `host, path, status, ms, cacheHit, retries` with pino.
- Sends a descriptive `User-Agent`: `SwipeMarkets/0.1 (+PUBLIC_BASE_URL)`.

### 10.2 Normalisation (`src/server/providers/polymarket/normalize.ts`)

Raw response → Zod schema (`.passthrough()` for unknown fields; **every field optional except ids**) → normalised types (§12). Rules:

1. Parse JSON-encoded string fields (`outcomes`, `outcomePrices`, `clobTokenIds`) with a safe parser; on failure, mark the market `invalid` and skip it (log once per id). Never crash the batch.
2. Prices: parse to numbers in [0, 1]; drop markets where any price is NaN or outside range.
3. **Event outcomes shown on the card:**
   - Event with **one market**: outcomes are that market's outcomes (usually Yes/No) with their prices.
   - Event with **multiple markets** (e.g. "Who will win?"): each open market becomes one outcome, labelled with `groupItemTitle` (verify) or, if absent, the market `question`; its price is that market's **Yes** price. Sort descending.
   - `leadingOutcome` = highest price; its token id is used for the sparkline.
4. `change24h` for an outcome = market `oneDayPriceChange` (for multi-market events, each market's own). Card shows the change of each displayed outcome.
5. `volume24h` for an event = event field if present (verify), else the sum of its markets' `volume24hr`.
6. **Category** from tags via Appendix C mapping (first match wins in mapping order); fallback `Other`.
7. **Topics** = tag slugs minus the generic denylist (Appendix C), max 8 per event, ordered as provided.
8. **Sports flag** per §5.6.
9. Strip HTML from any text field; collapse whitespace; truncate question to 300 chars, description to 4,000.
10. Exclude from all feeds: `closed=true`, `resolutionStatus=resolved`, `active=false`, end date in the past, or no valid market.

### 10.3 Sync jobs (`src/worker/jobs/`)

| Job | Interval | What it does |
| --- | --- | --- |
| `syncEvents` | 5 min (±20 s jitter) | Page through `GET /events/keyset?closed=false&limit=…` until `next_cursor` is empty; upsert events and markets; set `lastSeenAt`. Events not seen in **2 consecutive full syncs** → `active=false`. Records `SyncRun` row with counts and duration. |
| `syncHotPrices` | 30 s | "Hot set" = event ids requested by any client in the last 2 min (tracked in memory + `HotEvent` table). Batch their market ids in groups of 100 into `GET /markets/keyset?id=…`; update prices, `oneDayPriceChange`, `bestBid/Ask`, `pricesUpdatedAt`. |
| `syncTags` | 6 h | Refresh tags and the sports tag set (`/sports`, `/sports/market-types`). |
| `syncCategoryNews` | 30 min | For each category, one GDELT query (`timespan=1d`) built from the top 15 topics in that category by volume; store articles; rebuild stories (§15.4). 8 requests per cycle. |
| `syncMovers` | 5 min (after `syncEvents`) | Recompute mover lists for the stories rail. |
| `cleanup` | daily 04:00 server time | Delete impressions > 7 days, provider cache rows > 3 days, articles > 14 days not linked to saved items. |

Locking: each job takes a DB row lock (`JobLock` table, 10-min lease) so two workers never run the same job.

### 10.4 Caching policy

| Data | Fresh for | Stale allowed (on error) | Where |
| --- | --- | --- | --- |
| Event/market list | 5 min | 24 h | DB |
| Visible prices | 30 s | 30 min (show "Prices as of…" after 5 min) | DB |
| Price history | 10 min (1D), 30 min (1W/1M/All) | 24 h | `ProviderCache` |
| Trades summary | 2 min | 1 h | `ProviderCache` |
| Headlines per event | 30 min | 24 h | `Article` + `ArticleLink` |
| Category stories | 30 min | 12 h | `Story` |
| Search results | 2 min | 1 h | memory LRU (500 entries) |
| Sports metadata | 24 h | 7 days | DB |

HTTP caching on our API: feed and device-specific routes `Cache-Control: private, no-store`; market detail `private, max-age=15`; OG images `public, max-age=300`.

Client: TanStack Query `staleTime` matches the "fresh" column; `gcTime` 30 min. The service worker caches the last 20 feed cards and their detail payloads for offline (§19.2).

---

## 11. Database schema (Prisma)

Starting schema. The Lead owns it; other agents request changes in writing. JSON is stored as `String` for SQLite compatibility and parsed with Zod on read.

```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "sqlite"; url = env("DATABASE_URL") }

model Event {
  id             String   @id               // Polymarket event id
  slug           String   @unique
  title          String
  description    String?
  imageUrl       String?
  category       String                      // one of 8 categories
  topicsJson     String                      // string[] of tag slugs
  seriesId       String?
  gameId         String?
  isSports       Boolean  @default(false)
  league         String?
  gameStartAt    DateTime?
  teamsJson      String?                     // [{name, abbreviation, ordering}]
  startDate      DateTime?
  endDate        DateTime?
  volume24h      Float    @default(0)
  active         Boolean  @default(true)
  closed         Boolean  @default(false)
  firstSeenAt    DateTime @default(now())
  lastSeenAt     DateTime @default(now())
  missedSyncs    Int      @default(0)
  updatedAt      DateTime @updatedAt
  markets        Market[]
  @@index([active, closed, category])
  @@index([isSports, gameStartAt])
  @@index([volume24h])
}

model Market {
  id               String   @id
  eventId          String
  event            Event    @relation(fields: [eventId], references: [id])
  slug             String
  question         String
  groupLabel       String?                   // groupItemTitle (verify)
  conditionId      String?
  tokenIdsJson     String                    // string[] aligned with outcomes
  outcomesJson     String                    // string[]
  pricesJson       String                    // number[]
  change24h        Float?                    // oneDayPriceChange
  bestBid          Float?
  bestAsk          Float?
  lastTradePrice   Float?
  volume24h        Float    @default(0)
  liquidity        Float?
  resolutionStatus String?
  sportsMarketType String?
  active           Boolean  @default(true)
  closed           Boolean  @default(false)
  pricesUpdatedAt  DateTime @default(now())
  updatedAt        DateTime @updatedAt
  @@index([eventId])
  @@index([conditionId])
}

model Tag {
  id       String @id
  slug     String @unique
  label    String
  isSports Boolean @default(false)
}

model Device {
  id           String   @id                  // uuid from signed cookie
  createdAt    DateTime @default(now())
  lastActiveAt DateTime @default(now())
  onboardedAt  DateTime?
}

model Swipe {
  id            String   @id @default(cuid())
  deviceId      String
  eventId       String
  type          String                       // see SignalType
  appliedDeltas String                       // JSON {topics:{slug:delta}, categories:{name:delta}}
  sessionId     String
  undoneAt      DateTime?
  createdAt     DateTime @default(now())
  @@index([deviceId, createdAt])
  @@index([deviceId, eventId])
}

model Interest {
  deviceId  String
  key       String                           // "topic:bank-of-canada" or "category:Economy"
  weight    Float
  pinned    Boolean  @default(false)
  hidden    Boolean  @default(false)         // "show less of this topic" confirmed
  updatedAt DateTime @updatedAt
  @@id([deviceId, key])
}

model Impression {
  deviceId  String
  eventId   String
  sessionId String
  slotType  String                           // ranked | explore | new | custom
  seenAt    DateTime @default(now())
  @@id([deviceId, eventId, sessionId])
  @@index([deviceId, seenAt])
}

model Saved {
  deviceId  String
  eventId   String
  createdAt DateTime @default(now())
  @@id([deviceId, eventId])
}

model Hidden {
  deviceId   String
  targetType String                          // event | topic
  targetId   String
  createdAt  DateTime @default(now())
  @@id([deviceId, targetType, targetId])
}

model CustomFeed {
  id           String   @id @default(cuid())
  deviceId     String
  name         String
  includeJson  String                         // string[]
  excludeJson  String                         // string[]
  position     Int      @default(0)
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  @@index([deviceId])
}

model SearchTermOverride {                     // "Edit search terms" for headlines
  deviceId  String
  eventId   String
  termsJson String
  @@id([deviceId, eventId])
}

model Article {
  url         String   @id                    // canonicalised, https only
  title       String
  domain      String
  language    String?
  sourceCountry String?
  publishedAt DateTime
  fetchedAt   DateTime @default(now())
  titleKey    String                          // normalised title for near-dup detection
  @@index([publishedAt])
}

model ArticleLink {                            // article ↔ event relevance
  articleUrl String
  eventId    String
  score      Float
  matchedJson String                          // terms matched
  @@id([articleUrl, eventId])
  @@index([eventId, score])
}

model Story {
  id          String   @id @default(cuid())
  category    String
  leadUrl     String                          // representative article
  articleUrlsJson String
  eventIdsJson    String                      // up to 3 linked events
  activity24h Float                           // summed volume of linked events
  publishedAt DateTime
  builtAt     DateTime @default(now())
  @@index([category, publishedAt])
}

model NewsQueryCache {
  queryKey  String   @id
  fetchedAt DateTime
  articleUrlsJson String
  ok        Boolean
}

model ProviderCache {
  key       String   @id
  body      String
  status    Int
  fetchedAt DateTime
}

model HotEvent { eventId String @id; requestedAt DateTime }
model JobLock  { name String @id; leaseUntil DateTime; owner String }
model SyncRun  { id String @id @default(cuid()); job String; startedAt DateTime; ms Int; ok Boolean; detailJson String }
```

---

## 12. Shared TypeScript contracts

`src/shared/types.ts`. The Lead writes these in Phase 0. Any change is announced to all agents before merging.

```ts
export type Category =
  | "Politics" | "Sports" | "Crypto" | "Economy"
  | "Tech" | "Culture" | "World" | "Other";

export interface OutcomeView {
  label: string;            // "Yes", "No", "Carney", ...
  price: number;            // 0..1
  change24h: number | null; // -1..1 (fraction, not points)
  tokenId: string | null;
  marketId: string;
}

export interface CardView {
  eventId: string;
  slug: string;
  question: string;          // event title for multi-market, market question for single
  category: Category;
  topics: { slug: string; label: string }[];
  outcomes: OutcomeView[];   // sorted desc by price; client shows top 3
  outcomeCount: number;
  sparkline: { t: number; p: number }[]; // leading outcome, 7d, ≤ 48 points
  volume24h: number;         // USD
  endDate: string | null;    // ISO
  imageUrl: string | null;   // proxied through our origin if used (see §24)
  isSports: boolean;
  pricesAsOf: string;        // ISO
  saved: boolean;
  reason: FeedReason;        // "why am I seeing this"
  matchedTerm?: string;      // custom feeds only
  sample: boolean;           // true in fixtures mode
}

export type FeedReason =
  | { kind: "interest"; topic: string; strength: "strong" | "medium" | "light" }
  | { kind: "explore" }
  | { kind: "new" }
  | { kind: "custom"; term: string }
  | { kind: "popular" };   // cold start / no interests

export interface FeedPage {
  cards: CardView[];
  nextCursor: string | null;
  sessionId: string;
  stale: boolean;
  updatedAt: string;
}

export interface EventDetail extends CardView {
  description: string | null;
  allOutcomes: OutcomeView[];
  similar: Pick<CardView, "eventId" | "slug" | "question" | "category" | "outcomes">[];
}

export interface PricePoint { t: number; p: number } // t epoch ms, p 0..1
export interface PriceHistory {
  range: "1d" | "1w" | "1m" | "max";
  series: { label: string; tokenId: string; points: PricePoint[] }[];
  stale: boolean;
}

export interface ActivitySummary {
  trades24h: number;
  volume24hUsd: number;
  largestTradeUsd: number | null;
  asOf: string;
}

export interface Headline {
  url: string;          // https only
  title: string;
  domain: string;
  publishedAt: string;  // ISO
}

export interface NewsStoryView {
  id: string;
  category: Category;
  lead: Headline;
  moreSources: number;
  markets: Pick<CardView, "eventId" | "slug" | "question" | "outcomes">[];
  activity24h: number;
}

export type SignalType =
  | "add_interest" | "save" | "swipe_right" | "open_article"
  | "dwell" | "swipe_left" | "unsave";

export interface SignalRequest {
  eventId: string;
  type: SignalType;
  sessionId: string;
  topics?: string[];      // add_interest: chosen topics (defaults to all)
}

export interface SignalResponse {
  swipeId: string;
  applied: { topics: Record<string, number>; categories: Record<string, number> };
  prompt?: { kind: "show_less"; topic: string };
}

export interface InterestView {
  key: string;            // "topic:slug" | "category:Name"
  label: string;
  weight: number;         // after decay
  pinned: boolean;
  hidden: boolean;
}

export interface CustomFeedView {
  id: string; name: string;
  include: string[]; exclude: string[];
}

export interface NewsProvider {
  search(q: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }>;
}
export interface NewsQuery {
  terms: string[];        // 1–4 key terms, phrases allowed
  timespan: "1d" | "7d";
  max: number;
  priority: "high" | "low";
}

export interface ApiError { error: { code: string; message: string } }
```

---

## 13. Our API (full contract)

All routes live under `src/app/api/`. All responses are JSON. All inputs are validated with Zod; invalid input → `400 {"error":{"code":"bad_request","message":"…"}}`. Every request passes through device middleware (§18.1) and the per-device rate limiter.

| Method & route | Purpose | Owner |
| --- | --- | --- |
| `GET /api/feed?tab=foryou\|sports\|custom\|saved\|explore&feedId=&cursor=&startAt=` | Page of 10 cards | Ranking (logic), Data (card building) |
| `GET /api/events/:id` | Event detail | Data |
| `GET /api/events/:id/history?range=1d\|1w\|1m\|max` | Price history for top 3 outcomes | Data |
| `GET /api/events/:id/activity` | 24h activity totals | Data |
| `GET /api/events/:id/news` | Up to 5 headlines | News |
| `PUT /api/events/:id/news-terms` | Save "Edit search terms" override | News |
| `GET /api/prices?ids=e1,e2,e3` | Fresh outcome prices for up to 10 events | Data |
| `GET /api/news?sort=latest\|active&category=&cursor=` | Story posts | News |
| `GET /api/movers` | Stories rail rings and frames | News |
| `GET /api/search?q=&type=all\|topics\|markets` | Explore search | Discovery |
| `GET /api/explore?cursor=` | Explore grid | Discovery |
| `GET /api/trending` | Trending topic chips | Discovery |
| `GET /api/sports?league=&when=live\|today\|upcoming&cursor=` | Game cards | Discovery |
| `GET /api/sports/leagues` | League chips | Discovery |
| `POST /api/signals` | Record a signal (swipe, save, dwell, …) | Ranking |
| `DELETE /api/signals/:swipeId` | Undo exactly | Ranking |
| `POST /api/impressions` | Batch of seen card ids | Ranking |
| `GET /api/interests`, `PUT /api/interests` | Read / edit (add, remove, reorder, pin, hide) | Ranking |
| `POST /api/interests/reset` | Reset recommendations | Ranking |
| `POST /api/onboarding` | Save first-run categories | Ranking |
| `GET/POST /api/saved`, `DELETE /api/saved/:eventId` | Saved list | Profile |
| `GET/POST /api/hidden`, `DELETE /api/hidden/:type/:id` | Hidden items | Profile |
| `GET/POST /api/feeds`, `PATCH/DELETE /api/feeds/:id` | Custom feeds | Profile |
| `POST /api/feeds/preview` | Count + first 5 matches for draft terms | Profile |
| `DELETE /api/device` | Clear all data on this device | Profile |
| `GET /api/health` | Provider status, last sync times, DATA_MODE | Data |

### 13.1 Example: `GET /api/feed?tab=foryou`

```json
{
  "sessionId": "s_9f2c",
  "stale": false,
  "updatedAt": "2026-11-29T23:40:12Z",
  "nextCursor": "eyJzIjoic185ZjJjIiwicCI6MiwiciI6MTcyOX0",
  "cards": [
    {
      "eventId": "12345",
      "slug": "bank-of-canada-december-decision",
      "question": "Bank of Canada decision in December?",
      "category": "Economy",
      "topics": [{ "slug": "bank-of-canada", "label": "Bank of Canada" }],
      "outcomes": [
        { "label": "25 bps cut", "price": 0.62, "change24h": 0.04, "tokenId": "…", "marketId": "…" },
        { "label": "No change", "price": 0.35, "change24h": -0.03, "tokenId": "…", "marketId": "…" }
      ],
      "outcomeCount": 3,
      "sparkline": [{ "t": 1764000000000, "p": 0.55 }],
      "volume24h": 1200000,
      "endDate": "2026-12-10T15:00:00Z",
      "imageUrl": null,
      "isSports": false,
      "pricesAsOf": "2026-11-29T23:40:00Z",
      "saved": false,
      "reason": { "kind": "interest", "topic": "Bank of Canada", "strength": "strong" },
      "sample": false
    }
  ]
}
```

*(Values above are illustrative of shape only; real data comes from providers.)*

**Cursor:** base64url of `{"s": sessionId, "p": pageNumber, "r": seed}`. The server never trusts cursor contents for authorisation — it only uses them to continue the session. Each page is ranked **fresh** using current weights, so swipes on page 1 change page 2.

**`startAt`:** an event id to put first (used by Explore taps, share links, story "View market"). The rest of the page follows normal rules.

### 13.2 Example: `POST /api/signals`

Request `{"eventId":"12345","type":"swipe_right","sessionId":"s_9f2c"}` → `201`

```json
{
  "swipeId": "ck_abc",
  "applied": {
    "topics": { "bank-of-canada": 2, "canada": 2 },
    "categories": { "Economy": 0.5 }
  }
}
```

If this is the third `swipe_left` on the same topic in the session, the response includes `"prompt":{"kind":"show_less","topic":"bank-of-canada"}` and the client shows the "Show less of Bank of Canada?" toast with Yes / No.

### 13.3 Per-device API rate limits

| Route group | Limit |
| --- | --- |
| Reads (feed, detail, prices, news, explore, sports) | 120 / min |
| Signals and impressions | 90 / min |
| Search and feed preview | 30 / min |
| Writes (saved, hidden, feeds, interests) | 60 / min |
| Per IP (all devices) | 600 / min |

Over limit → `429` with `Retry-After`. The client backs off and shows nothing unless reads keep failing for > 30 s.

---

## 14. Interests and ranking engine

Owner: Ranking agent. All numbers live in `src/shared/constants.ts` as named constants so they can be tuned without code changes.

### 14.1 Signals

| Signal | Δ to each of the card's topics | Notes |
| --- | --- | --- |
| `add_interest` | **+5** and **pinned** (never decays) | Only to topics the user ticked |
| `save` | **+3** | `unsave` applies 0 (no penalty) |
| `swipe_right` | **+2** | |
| `open_article` | **+1** | Once per article per session |
| `dwell` (sheet ≥ 8 s) | **+0.5** | Once per event per session |
| `swipe_left` | **−2**, and that event is hidden | |
| Scroll past | 0 | Recorded only as an impression |

- **Which topics:** the event's first **5** topics (to stop events with many tags flooding weights).
- **Categories** get **25%** of the same Δ (e.g. swipe right → category +0.5).
- **Clamp** every weight to **[−10, +20]**.
- **Undo** reverses the exact `appliedDeltas` stored on the swipe row (including clamping effects: store the actual change applied after clamping, not the nominal Δ). Undo of a left swipe also unhides the event.
- **"Show less of this topic?"** fires on the 3rd `swipe_left` touching the same topic within one session. "Yes" sets the topic's weight to −10 and `hidden=true` (its events are filtered out). "No" does nothing and the prompt won't repeat for that topic this session.

### 14.2 Decay

Unpinned weights halve every **14 days**, applied lazily on read:

```
effectiveWeight = storedWeight × 0.5 ^ (daysSince(updatedAt) / 14)
```

When a weight is written, store the decayed value first, then add Δ. Weights with |w| < 0.1 after decay are deleted by the cleanup job (unless pinned or hidden).

### 14.3 Scoring

```
score = 0.55 × interest + 0.20 × activity + 0.15 × movement + 0.10 × freshness
```

All four parts are in [0, 1]:

```
// topic weights for the card's topics (unknown topic = 0)
tw      = topics.map(t => weight(t) ?? 0)
topicW  = 0.6 × max(tw) + 0.4 × mean(tw)          // rewards one strong match without ignoring the rest
blended = 0.75 × topicW + 0.25 × weight(category)

// map −10..+20 onto 0..1 with neutral (0) at 0.5
interest = blended < 0 ? 0.5 + blended / 20        // −10 → 0
                       : 0.5 + blended / 40        // +20 → 1

activity  = minMaxScale(log10(1 + volume24h)) across the candidate set
movement  = min(1, |leadingOutcome.change24h| / 0.15)   // 15 pts move or more = 1
freshness = exp(−ageDays / 7)                       // ageDays from startDate or firstSeenAt
```

Ties broken by `volume24h` then `eventId` (deterministic).

### 14.4 Candidate generation

For each page request (For You):

1. Start from open, valid events (§10.2 rule 10).
2. Remove: hidden events, events with any hidden topic, events seen by this device in the last **24 h** (impressions), events already in this session.
3. Keep the top **400** by `volume24h` plus all events with any positive-weight topic plus all events first seen in the last **72 h**. (Caps work per request to a few thousand rows, well within SQLite speed.)
4. Score all candidates.

### 14.5 Feed mix (per 10 cards)

Slot layout for each page of 10:

| Position | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Slot | ranked | ranked | ranked | **explore** | ranked | ranked | **new** | ranked | ranked | **explore** |

= **7 ranked, 2 explore, 1 new**.

- **ranked:** highest score.
- **explore:** highest `volume24h` among candidates whose category is **not** in the user's top 3 categories and whose `interest ≤ 0.5`. Reason shown: "Popular today outside your interests".
- **new:** first seen in the last 72 h, highest `activity`. Reason: "New market".
- If a pool is empty, fill from ranked.

**Diversity constraints** (apply after filling, using a greedy repair pass):

- Max **2 cards from the same series** (or, with no series, the same first topic) in any window of 10.
- Max **3 in a row from the same category**.
- Repair: when a slot violates a rule, swap in the next-best candidate from the same pool that doesn't; if none, from the ranked pool.

**Cold start** (no positive weights): all 10 slots use `0.5 × activity + 0.3 × movement + 0.2 × freshness`, with the same diversity rules, reason `popular`.

**End-of-feed widening:** "Widen my interests" sets a session flag making slots 2, 4, 6, 8, 10 explore.

### 14.6 Impressions

The client posts impressions in batches every 5 s (and on page hide via `navigator.sendBeacon`). A card counts as seen when ≥ 50% visible for ≥ 1 s.

### 14.7 Other tabs

| Tab | Ordering |
| --- | --- |
| Custom feed | See §14.8 |
| Explore grid | Popular/new 2:1 interleave, hidden filtered, no personalisation beyond hidden |
| Sports | By start time within Live/Today/Upcoming; Live sorted by volume |
| Saved | Newest saved first |
| News | See §15 |

Signals from every tab update weights the same way.

### 14.8 Custom feeds

1. Split the include text on commas into terms; trim; lower-case for matching but keep original for display. Same for excludes.
2. For each include term: run **`/public-search?q=term`** (cached 2 min) and a **local match** over open events (question/title and topic labels, case-insensitive, word-boundary match; multi-word terms must match as a phrase or all words present).
3. Merge results, de-duplicate by event id, remember **which term** matched (first match wins; shown in the card's meta line as "⌕ Formula 1").
4. Remove any event whose question, title or topic labels contain an excluded term (word-boundary, case-insensitive). Remove hidden items.
5. Rank by `0.45 × termMatch + 0.30 × activity + 0.15 × movement + 0.10 × freshness`, where `termMatch` = 1 for a phrase match in the question, 0.8 for a topic-label match, 0.6 for all-words match, 0.5 for search-only match.
6. Interleave terms round-robin so one busy term doesn't dominate (e.g. F1, BoC, AI, F1, BoC, …).
7. No AI model in v1.

### 14.9 Worked example (for the unit test)

User weights: `topic:bank-of-canada = 6`, `topic:canada = 2`, `category:Economy = 1.5`. Event topics: `bank-of-canada`, `canada`, `interest-rates` (unknown → 0).

```
tw      = [6, 2, 0]; max = 6; mean = 2.667
topicW  = 0.6×6 + 0.4×2.667 = 3.6 + 1.067 = 4.667
blended = 0.75×4.667 + 0.25×1.5 = 3.5 + 0.375 = 3.875
interest = 0.5 + 3.875/40 = 0.597
```

With activity 0.8, movement |0.04|/0.15 = 0.267, freshness exp(−10/7) = 0.240:

```
score = 0.55×0.597 + 0.20×0.8 + 0.15×0.267 + 0.10×0.240
      = 0.328 + 0.160 + 0.040 + 0.024 = 0.552
```

Ranking agent must include this as a unit test (tolerance ±0.001).

---

## 15. News matching engine

Owner: News agent.

### 15.1 Key-term extraction (per event)

Input: event title, market questions (first 3), topic labels. Output: 2–4 search terms, most specific first.

1. **Topic labels first:** each topic label that isn't generic (Appendix C) is a candidate term (e.g. "Bank of Canada").
2. **Proper-noun phrases from the question:** sequences of capitalised words (allowing "of", "the", "de", "&" inside), e.g. "Bank of Canada", "Formula 1", "Taylor Swift". Ignore the first word of the sentence if it's in the stopword list.
3. **Remove:** dates and times (month names, `\b\d{4}\b` years, "Q1–Q4", "by end of", weekdays), numbers with units (`$100k`, `25 bps`, `3.5%`), and stopwords (Appendix B: will, be, the, by, before, after, above, below, reach, win, end, yes, no, …).
4. **Score candidates:** +3 if from topic label, +2 if multi-word proper noun, +1 if single proper noun, −2 if in a "too broad" list (e.g. "US", "World", "Election", "Price"). Keep the top 4 with score > 0, de-duplicate where one contains another (keep the longer).
5. If fewer than 2 terms remain, add the event's category keyword ("economy", "election", "crypto", …).
6. **User override:** if `SearchTermOverride` exists for this device + event, use those terms instead.

### 15.2 Query building

```
("Bank of Canada" OR "interest rate cut") sourcelang:english
```

- Multi-word terms in quotes. Up to 4 terms joined with `OR` in one parenthesised block (GDELT doesn't allow nested OR blocks).
- Language: English by default (v1). Later: add French for Canadian users.
- `timespan=7d`, `maxrecords=50`, `sort=hybridrel`, `mode=artlist`, `format=json`.
- **Query key** for caching = sorted lower-case terms joined by `|` + timespan.

### 15.3 Filtering and ranking headlines

1. Canonicalise URLs: force `https:`, drop `utm_*`, `fbclid`, `gclid`, fragments; reject non-https or IP-literal hosts.
2. Keep an article only if its **title** contains at least one key term (case-insensitive; for multi-word terms require the full phrase, or ≥ 2 of its significant words within the title).
3. Near-duplicates: normalise titles (lower-case, strip punctuation, remove stopwords) → `titleKey`. Two titles are duplicates if Jaccard similarity of word sets ≥ **0.8**; keep the earliest-published from the more common domain.
4. Relevance score = `2 × (number of terms matched in title) + 1 × (term is a topic label) + recencyBoost` where `recencyBoost = 1 − hoursOld/168`.
5. Drop anything with score < 2. Return the top 5 **sorted newest first**, with `title, domain, url, publishedAt` only (R6).

**Phase 3 relevance target:** on the fixed evaluation set of 20 events (`tests/fixtures/news-eval.json`, built in Phase 3 from real events across all 8 categories), at least **14** must show a relevant article in their top 3. "Relevant" is judged by the reviewer against a written rubric (the article is about the same named entity *and* the same subject as the market). Record results in `tests/news-eval-results.md`.

### 15.4 News tab: stories (reverse matching)

1. `syncCategoryNews` fetches up to 50 recent articles per category (`timespan=1d`, `sort=datedesc`), query built from that category's top 15 topic labels by volume, OR-joined in up to 3 batches if needed (respecting the queue).
2. **Cluster into stories:** articles with titleKey Jaccard ≥ 0.5 published within 6 h of each other are one story. Lead article = earliest from the most frequent domain. "+N more sources".
3. **Attach markets:** build an in-memory inverted index `term → eventIds` from all open events' key terms (§15.1). For a story, look up every key term in its lead title; score each candidate event by matched terms (topic-label match counts double). Attach up to **3** events with score ≥ 2, sorted by score then volume. **If none qualifies, drop the story** — never force a match.
4. `activity24h` = sum of linked events' 24h volume (for "Most active" sort).

### 15.5 Request queue

Single global queue for GDELT with two priorities:

- **high:** detail sheet open, story viewer frame being shown.
- **low:** prefetch for the next 3 cards, category syncs.

Rules: 1 request at a time, ≥ 5 s apart; identical in-flight queries are coalesced; low-priority requests older than 2 min are dropped; when the queue holds > 30 items, low priority is paused. A cache hit (≤ 30 min) never enters the queue. On GDELT failure, serve cached results (≤ 24 h) with `stale: true`.

### 15.6 Chart markers

For the 1W chart, show a marker for each of the event's stored headlines whose `publishedAt` falls within the chart range. Tapping a marker shows "Published around this time" + the headline link. Never draw a line between a marker and a price move, never label it as a cause (R5).

---

## 16. Frontend architecture

### 16.1 Rendering

- The shell and tabs are client components inside `app/(tabs)/layout.tsx`, so switching tabs doesn't remount the feed (keep the For You list mounted but hidden with `content-visibility`).
- `/m/[slug]` is server-rendered for link previews, then hydrates the Reels view.
- No data fetching from providers on the client (R2) — only `/api/*`.

### 16.2 Routing and history

| URL | Shows |
| --- | --- |
| `/` | For You |
| `/feed/[feedId]` | Custom feed Reels |
| `/explore`, `/explore?q=` | Explore (query in URL so back restores it) |
| `/explore/reel?start=[eventId]&q=` | Reels through explore results |
| `/news`, `/news/movers/[ringId]` | News, story viewer |
| `/sports?league=&when=` | Sports |
| `/profile`, `/profile/interests`, `/profile/hidden`, `/profile/feeds/[id]/edit` | Profile sections |
| `?event=[eventId]` (on any Reels URL) | Detail sheet open (shallow routing) — so Android back closes the sheet |
| `/m/[slug]` | Share page |
| `/welcome` | Onboarding |

### 16.3 State

- **TanStack Query** for all server data. Query keys: `["feed", tab, feedId]` (infinite), `["event", id]`, `["history", id, range]`, `["news", id]`, `["prices", ids]`, etc.
- **Optimistic updates** for signals, save, hide: update the UI immediately, POST in the background, roll back with a toast "Couldn't save. Try again." on failure.
- **Zustand store** (`useSession`): `sessionId` (uuid per tab load, kept in `sessionStorage`), `undoStack` (last 1 action only), `toast`, `sheet`, `currentFeed`, `widened`.
- Prices polling: `useVisiblePrices(eventIds)` polls `/api/prices` every 30 s for the current + next 2 cards; pauses when the tab is hidden (`visibilitychange`).

### 16.4 Reels view implementation

- **Container:** `div` with `height: 100dvh` (minus tab bar), `overflow-y: auto`, `scroll-snap-type: y mandatory`, `overscroll-behavior: contain`. Each card `scroll-snap-align: start; scroll-snap-stop: always; height: 100%`.
- **Virtualisation:** render only cards within ±2 of the current index; others are fixed-height placeholders so scroll position stays correct. Current index from an `IntersectionObserver` (threshold 0.6).
- **Horizontal swipe:** each card's content is a Framer Motion `motion.div` with `drag="x"`, `dragDirectionLock`, `dragElastic 0.2`, `touch-action: pan-y`. On commit (§6.2) animate out, then programmatically `scrollTo` the next card with `behavior: "instant"` while the next card animates in, and remove the swiped card from the list (left swipe) or keep it (right swipe, so scrolling back shows it).
- **Desktop:** wheel events are native scroll; arrow keys scroll by one card; mouse drag left/right uses the same drag handler (pointer events).
- **iOS Safari:** test `100dvh`, rubber-band at ends, and that `scroll-snap-stop` works; fall back to `scrollTo` snapping on `scrollend` if needed.
- **Prefetch:** when index ≥ length − 4, fetch next page. Also prefetch detail (`/api/events/:id`) for the current card after 1 s dwell, and headlines for the next 3 (low priority).

### 16.5 Component inventory

| Component | Props (key) | Notes |
| --- | --- | --- |
| `AppShell` | children | Top bar slot, tab bar, toast region, "Sample data" badge |
| `TabBar` | active | 5 tabs, 44 px targets, `aria-current="page"` |
| `ReelsView` | source (feed query) | §16.4 |
| `MarketCard` | card: CardView | Background, header, outcomes, sparkline, meta, buttons |
| `OutcomeRow` | outcome | Label, "Market: 62%", change, bar |
| `Sparkline` | points | Pure SVG, 64 px, no axes, `aria-hidden` (data in text) |
| `ActionRail` | card | Save, News, Share, More |
| `SwipeFeedback` | direction, progress | ♥ / ✕ circle with 11 px caption (§17.8) |
| `DetailSheet` | eventId | §5.3 sections |
| `PriceChart` | history, markers | Range tabs, tooltip, keyboard focusable points |
| `HeadlineRow` | headline | Monogram, title, domain · time, external link |
| `ActivityTiles` | summary | 3 tiles |
| `BottomSheet` | snapPoints, onClose | Shared by detail, menus, editors |
| `Toast` | message, action | `aria-live` |
| `Chip` / `ChipInput` | — | Used in feeds editor and search |
| `StoryRing`, `MoversRail`, `StoryViewer` | — | §5.4 |
| `ExploreGrid`, `ExploreTile` | — | Masonry with CSS columns |
| `GameCard`, `LeagueChips`, `WhenSegment` | — | §5.6 |
| `InterestsList`, `SavedGrid`, `HiddenList`, `FeedHighlights`, `FeedEditor` | — | §5.7–5.8 |
| `Skeleton*` | variant | Card, row, tile |
| `EmptyState`, `ErrorState`, `OfflineBanner` | — | §7.1 |

---

## 17. Design guide

SwipeMarkets should feel like a well-made instrument: quiet, precise, quick to read, and obviously designed by someone who cared. Think of the restraint of Apple Stocks, the gestures of Instagram, the typographic care of a good newspaper's data desk. The design gets out of the way so the information comes through: **the question, what the market says, how that changed, and when it ends.**

Three rules shape every decision:

1. **Remove before you add.** If an element, word or colour doesn't help someone read the market, it goes.
2. **Precision is the polish.** Professional feel comes from alignment, spacing, type and motion done exactly, not from decoration.
3. **Nothing generic.** No default template looks, no stock flourishes, no filler copy (§17.2).

The existing mockups ([SwipeMarkets Screens](https://claude.ai/artifact/PkUw3U4oFsRgfu2gQTSZai)) are an early sketch with sample data. Where they differ from this guide, **this guide wins**.

### 17.1 Principles

| # | Principle | In practice |
| --- | --- | --- |
| P1 | **Information first** | The question and the prices are the largest, highest-contrast things on screen. Nothing decorative competes with them. |
| P2 | **One screen, one job** | A card shows one market. The sheet shows its details. A story frame shows one move. |
| P3 | **Essentials up front, the rest one tap away** | The card holds six things (§17.3). Rules, chart, news and activity live in the sheet. |
| P4 | **Flat, neutral, quiet** | Neutral near-black surfaces, no gradients, photos, glows or blur. Depth comes from small steps in surface lightness, not shadows. |
| P5 | **Colour only carries data** | Green and red mean up and down. Amber means "check this" (sample or stale data). Everything else, including selection, is greyscale. |
| P6 | **Few words, exact words** | Every word earns its place. Labels are one or two words; no instructions after onboarding; no helper text unless a field would otherwise be unclear. |
| P7 | **Familiar over clever** | Use the patterns people already know from Instagram and iOS: tabs, rails, sheets, rings, swipe. Icons only where the meaning is universal. |
| P8 | **Consistent to the pixel** | Same element, same place, same size, on every card and every screen. |
| P9 | **Motion explains, never decorates** | A card leaves in the direction you threw it; a sheet rises from where you tapped. Nothing bounces for fun. |
| P10 | **Calm** | No urgency, no celebration, no hype (R9). A price move is information, not an event. |

**The 3-second test:** a first-time user looking at any card for 3 seconds can say what the question is, what the market price of the leading outcome is, and whether it went up or down today.

**The squint test:** blur the screenshot. You should see exactly one dominant shape (the question) and one secondary block (the prices). If anything else stands out, tone it down.

### 17.2 Avoid the generic "AI-generated" look

These are the tells that make an interface feel templated or machine-made. Agents must not use them, even if a component library ships them by default.

| Don't | Do instead |
| --- | --- |
| Purple, violet or blue-to-pink gradients; gradient text; glows; blurred colour blobs | Neutral greys; colour only for up/down/warn |
| Navy/slate-tinted dark theme (e.g. `#0F172A`, `#1E293B`) | Neutral near-black (§17.4) |
| Glass panels, frosted blur, translucent cards stacked on cards | Solid surfaces; one level of nesting at most |
| Everything a rounded pill or a 24 px-radius bubble | A small, deliberate radius scale (§17.7); pills only for chips and the search field |
| Icon tiles in a grid, an icon above every heading, sparkle/magic/robot icons | Plain lists and text headings; icons only where they're the clearest label |
| Emoji anywhere in the UI | Lucide line icons, used sparingly |
| A subtitle under every title explaining the screen | A title, or nothing. The content explains the screen |
| Filler copy: "Let's get started!", "Oops! Something went wrong", "Awesome!", "Discover", "Unlock", "Seamless" | Plain statements: "Can't load markets", "Retry" |
| Exclamation marks, em-dash-heavy sentences, title case everywhere | Sentence case, full stops only where needed, short phrases |
| Badges on everything ("New", "Hot", "Trending", "AI") | No badges, except "Closed" and "Sample data" |
| Drop shadows on every card; borders and shadows together | Hairline dividers; one shadow, only on sheets |
| Everything centred | Left-aligned, on a clear grid; centre only single short lines |
| Illustrations or 3D art in empty states | One line of text and one action |
| Untouched component-library defaults (shadcn/Radix/MUI look) | Use primitives for behaviour and accessibility; restyle everything to these tokens |
| Equal weight on everything | Strong hierarchy: one hero, one key block, everything else quiet |

### 17.3 Information hierarchy

Every screen uses at most four levels, separated by size, weight and colour:

| Level | What | Style |
| --- | --- | --- |
| 1 · Hero | The question | 30/34, semibold, `--text`, tracking −0.022em |
| 2 · Key data | Prices | 17/22 semibold, `--text`, tabular digits |
| 3 · Supporting | Outcome names, changes, sparkline | 17/22 regular or 15/20, `--text` / `--text-2` |
| 4 · Context | Category, topic, volume, date, captions | 13/18 regular or 11/14 caps captions, `--text-2` / `--text-3` |

**A market card holds exactly these six things:** meta line (category · topic) · question · caption row · up to 3 outcomes with bars and 24h change · 7-day sparkline · volume and end date. Plus its controls (✕, ♥, rail, Details).

Never on a card: rules text, headlines, axes, activity numbers, images, badges, viewer counts, countdowns, instructions.

**Word budget**

| Element | Max |
| --- | --- |
| Button label | 2 words |
| Toast | 5 words |
| Empty / error state | 6 words + one action |
| Section title | 2 words |
| Meta line | 6 words |
| Menu item | 4 words |
| Instructional text after onboarding | 0 |

### 17.4 Colour

Dark theme only in v1. Tokens are CSS variables in `src/app/globals.css`; components never use raw hex values.

| Token | Value | Use, and only this |
| --- | --- | --- |
| `--bg` | `#0B0B0C` | App, card and top bar background |
| `--bg-desktop` | `#050505` | Outside the 430 px column |
| `--card` | `#161618` | Sheets, tiles, inputs, round buttons |
| `--card-2` | `#202023` | Pressed states, chips, empty part of bars |
| `--line` | `rgba(255,255,255,0.08)` | Hairline dividers and outlines |
| `--text` | `#EDEDEF` | Primary text, filled part of bars, selected state, unseen story ring |
| `--text-2` | `#A0A0A6` | Secondary text, inactive icons |
| `--text-3` | `#6C6C72` | Captions (11 px caps) and footer only |
| `--up` | `#3FB37F` | ▲ changes; ♥ icon; "Interested" swipe feedback |
| `--down` | `#E5484D` | ▼ changes; ✕ icon; "Not interested" swipe feedback; live dot |
| `--warn` | `#F0A43A` | Sample data, stale prices, offline bar |
| `--scrim` | `rgba(0,0,0,0.6)` | Behind sheets and the story viewer |

**Rules**

- **No brand accent colour.** Selection is shown in greyscale: selected tab = `--text` with a 2 px underline; selected chip = `--text` fill with `--bg` text. This is deliberate. It keeps colour meaningful and the look distinctive.
- Price bars are neutral (`--text` on `--card-2`). A high price isn't good or bad.
- Green and red only on change values and swipe feedback, always with ▲/▼ or an icon.
- Category is never a colour.
- Contrast: text ≥ 4.5:1; captions (`--text-3` on `--bg`) checked with axe at 11 px caps and bumped to `--text-2` if they fail.
- Focus ring: 2 px `--text`, 2 px offset.
- `theme-color` meta and the PWA manifest use `#0B0B0C` so the status bar blends in.

### 17.5 Typography

One family: **IBM Plex Sans** (variable, self-hosted via `next/font/local`, R2). It has a precise, slightly technical character that suits market data, and excellent tabular figures. Fallback: `system-ui, -apple-system, "Segoe UI", sans-serif`.

| Style | Size / line | Weight | Tracking | Used for |
| --- | --- | --- | --- | --- |
| Hero | 30 / 34 (26 / 30 above 4 lines) | 600 | −0.022em | Card question |
| Title | 22 / 28 | 600 | −0.015em | Sheet and story question, screen titles |
| Headline | 17 / 23 | 600 | −0.005em | News headlines |
| Price | 17 / 22 | 600 | 0 | Prices (tabular) |
| Body | 15 / 21 | 400 | 0 | Outcome names, list rows, rules text |
| Meta | 13 / 18 | 400 | 0 | Category, topic, dates, sources |
| Caption | 11 / 14, caps | 500 | +0.06em | MARKET PRICE, 24H, section labels |
| Tab | 10 / 12 | 500 | +0.01em | Bottom tab labels |

- Two weights only: 400 and 600 (500 for captions and tabs).
- `font-variant-numeric: tabular-nums` on every number; prices right-aligned in a fixed-width column so 9% and 62% line up.
- Percent sign at 80% of the number's size.
- `text-wrap: balance` on questions and headlines; `text-wrap: pretty` on body text.
- Questions are never truncated on the card; they step down to 26/30 instead. Headlines clamp at 3 lines, tile questions at 3 lines, with an ellipsis.
- Sentence case everywhere. Only the 11 px captions and the swipe feedback label use caps.
- Left-aligned. Max line length in the sheet: ~60 characters.

### 17.6 Spacing and layout

- **4 px base, 8 px rhythm.** Allowed values: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Screen side padding: **20 px**. Everything on a card aligns to the same left edge.
- Inside a group: 8 px (e.g. between outcome rows). Between groups: 24 px (outcomes → sparkline → meta). Above the controls: 32 px.
- Design at **390 × 844**; check at 360 × 740 and 430 × 932. Desktop: a centred 430 px column, with ↑ ↓ buttons to its right.
- Card order never changes: meta → question → captions + outcomes → sparkline → volume and date → controls.
- Tap targets ≥ **44 × 44 px**, ≥ 8 px apart. Nothing interactive in the bottom 16 px above the home indicator.
- Safe areas: `env(safe-area-inset-*)`, `viewport-fit=cover`.

### 17.7 Shape and depth

| Element | Radius |
| --- | --- |
| Price bars | 2 px |
| Inputs, buttons, toasts | 10 px |
| Tiles, menus | 14 px |
| Sheets (top corners) | 20 px |
| Chips, search field | fully round |
| Round icon buttons, story rings, feed circles | circle |

- Nested corners are concentric: inner radius = outer radius − padding.
- Depth by surface steps: `--bg` → `--card` → `--card-2`. One shadow in the whole app, on sheets: `0 -12px 40px rgba(0,0,0,0.45)`.
- Dividers: 1 px `--line`, inset to the text edge (not full-bleed) in lists.

### 17.8 Components

| Component | Spec |
| --- | --- |
| **Primary button** | 48 px tall, `--text` fill, `--bg` label, 15 px semibold, 10 px radius. At most one per screen |
| **Secondary button** | 48 px, `--card` fill, 1 px `--line`, `--text` label |
| **Text button** | `--text-2`, 15 px; no underline until focus/hover |
| **Round icon button** (✕ / ♥) | 56 px circle, `--card`, 1 px `--line`, 24 px icon in `--down` / `--up` |
| **Rail button** | 44 px, no background, 26 px icon in `--text` with a 1 px dark text-shadow for legibility |
| **Chip** | 32 px, 12 px padding, `--card-2`; selected = `--text` fill, `--bg` text |
| **Text tabs** | 15 px; selected `--text` + 2 px underline; unselected `--text-2` |
| **Outcome row** | Name left (15 px), price right (17 px semibold, tabular), 24h change in its own right column; 4 px bar below, 6 px gap |
| **Sparkline** | 1.5 px line, `--text-2`, round caps, no fill, no axes; 3 px `--text` dot on the last point |
| **Detail chart** | Up to 3 lines (`--text`, `--text-2`, `--text-3` dashed), each labelled at its right end; gridlines at 0/50/100% only, in `--line`; scrub readout above the chart, not a floating tooltip box |
| **Figure** (activity) | Number 22/26 semibold, label 11 px caps below; three in a row, no boxes around them |
| **Headline row** | 28 px monogram circle (`--card-2`, 11 px semibold initials), title 15/20, meta 13 px |
| **Sheet** | `--card`, 20 px radius, 36 × 4 px handle in `--text-3` |
| **Toast** | `--card-2`, 10 px radius, 15 px text, optional text-button action on the right |
| **Story ring** | 60 px; unseen 2 px `--text`; seen 1 px `--line`; category icon inside |
| **Tab bar** | `--bg` with a top hairline; 24 px icons; selected filled + `--text`; others outline + `--text-2`; labels always shown |
| **Skeleton** | `--card` blocks in exact content shape; no shimmer under reduced motion |
| **Swipe feedback** | While dragging, a 64 px circle with ♥ or ✕ appears beside the card's leading edge, opacity tied to drag distance; label "INTERESTED" / "NOT INTERESTED" in 11 px caps under it. No large stamps |

### 17.9 Icons and brand

- **Icons:** `lucide-react`, 24 px (20 px in lists, 16 px in meta), stroke 1.5, `currentColor`. Outline = inactive, filled = active. No icon without an accessible name.
- **Category icons:** Politics `landmark`, Sports `trophy`, Crypto `bitcoin`, Economy `trending-up`, Tech `cpu`, Culture `clapperboard`, World `globe`, Other `circle`. Used in rings and onboarding only, not on every card.
- **Wordmark:** "SwipeMarkets" set in Plex Sans 600, tracking −0.01em, `--text`. Appears only on onboarding, About and share images. Not in the top bar.
- **App icon:** two offset rounded rectangles (a card stack) in `--text` on `--bg`, no gradient, no glyphs. Maskable safe zone respected.
- **No emoji** anywhere in the interface.

### 17.10 Motion and interaction polish

- **Press feedback:** buttons and tiles scale to 0.97 and step one surface lighter in 80 ms; release springs back. Desktop hover states only under `@media (hover: hover)`.
- **Card swipe:** follows the finger 1:1, tilts up to 6°, leaves in the throw direction (200 ms ease-out); the next card is already rendered underneath, so nothing pops in.
- **Sheet:** spring `stiffness 320, damping 34`; the card behind scales to 0.97 and dims.
- **Tab switches:** instant, no transitions (like native apps).
- **Price update:** bar width eases over 200 ms; the number cross-fades in 150 ms.
- **Save:** bookmark fills with a 160 ms scale 1 → 1.15 → 1; one light haptic (Android).
- **No layout shift:** reserve space for every async element; skeletons match final layout.
- **Scroll:** momentum scrolling, `overscroll-behavior: contain`, scrollbars hidden on touch and thin on desktop.
- **Reduced motion:** no tilt, fly-out becomes a 120 ms cross-fade, no story auto-advance, no scale effects.

### 17.11 Writing for the screen

- Lead with the fact: "62%", "▲4", "Ends Dec 10". Not "The market is currently at 62%".
- Use the words people already use in apps: Save, Share, Follow, Pass, Undo, Retry.
- Name things the same way everywhere (it's always "Details", never "View more" in one place and "Info" in another).
- States say what happened in a few words, then offer one action. No apologies, no jokes.
- No exclamation marks, no emoji, no marketing language (copy lint, §7.4).
- Never imply a price is a forecast, a fact or advice (R4); never imply news caused a move (R5).

### 17.12 Design review checklist

Every agent that builds UI runs this on each screen at 390 px before handoff, and attaches the screenshots. The QA agent re-runs it in Phase 8.

- [ ] Passes the 3-second test and the squint test (§17.1).
- [ ] Nothing from the "Don't" column of §17.2 appears.
- [ ] Card shows only the six items in §17.3; word budget respected.
- [ ] Only `--up`, `--down`, `--warn` carry colour; selection is greyscale; no gradients, photos, blur or extra shadows.
- [ ] One primary button at most; every icon has an accessible name.
- [ ] All spacing on the 4/8 scale; left edges aligned; prices right-aligned in a column with tabular digits.
- [ ] Radii from §17.7 only; nested corners concentric.
- [ ] No layout shift when data loads; skeleton matches.
- [ ] Press, focus and (desktop) hover states exist for every control.
- [ ] Copy lint passes; no instructional text outside onboarding.
- [ ] Correct at 360, 390 and 430 px, with text at 200%, and with reduced motion on.
- [ ] Remove-one-thing pass: try deleting each element in turn. If the screen still works without it, delete it.

---

## 18. Security, privacy and compliance

### 18.1 Device identity

- Middleware (`src/middleware.ts`) sets cookie `sm_did` on first visit: random UUID v4 + HMAC-SHA256 signature with `DEVICE_SECRET`. `HttpOnly; Secure (prod); SameSite=Lax; Path=/; Max-Age=31536000`.
- Invalid signature → issue a new id (old data is orphaned, then cleaned up after 90 days of inactivity).
- No personal data is collected. No IP addresses stored in the database (only in transient rate-limit memory).

### 18.2 Hardening checklist

- **CSP** (`next.config` headers): `default-src 'self'; img-src 'self' data: blob:` (+ Polymarket image host only if approved, §24); `connect-src 'self'`; `script-src 'self'` (nonces for Next inline scripts); `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'`.
- `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- All outside text rendered as text nodes; no `dangerouslySetInnerHTML` anywhere (lint rule).
- Links: only `https:`; `rel="noopener noreferrer nofollow"`; `target="_blank"`.
- We never fetch user-supplied URLs (no SSRF surface). Provider base URLs come from env only.
- Zod on every API input; max lengths on all strings; arrays capped.
- Prisma parameterised queries only; any raw SQL reviewed by the lead.
- Dependency audit (`pnpm audit --prod`) in CI; no high/critical allowed.
- `robots.txt` disallows all and pages send `X-Robots-Tag: noindex` while `ALLOW_INDEXING=false`.
- No analytics or third-party scripts in v1.

### 18.3 Compliance notes

- Read-only, no links to trading, no sign-up or referral links (scope).
- Show "Source: Polymarket" and the as-of time wherever prices appear.
- Disclaimer as in §3.
- See §24 for legal review items that block public release.

---

## 19. Performance, PWA and accessibility budgets

### 19.1 Performance budgets (checked in Phase 8)

| Metric | Target (mid-range phone, Fast 4G) |
| --- | --- |
| First card visible (LCP) | < 2.0 s |
| Initial JS (gzip) | < 180 KB |
| Swipe frame rate | 60 fps (no long tasks > 50 ms during a swipe) |
| Tap → sheet open | < 100 ms to start animating |
| `/api/feed` p95 (server) | < 250 ms on warm DB |
| CLS | < 0.05 |
| Memory after 200 swipes | < 150 MB, no growth trend (virtualisation working) |

Techniques: virtualised feed, `next/dynamic` for the chart and story viewer, no chart library in the initial bundle, images (if approved) via `next/image` with `sizes`, prefetch next page and details.

### 19.2 PWA

- `app/manifest.ts`: name "SwipeMarkets" (working name), `display: "standalone"`, `background_color` and `theme_color` `#0B0B0C`, icons 192/512 + maskable, `start_url: "/"`, orientation portrait.
- Service worker (Serwist or a hand-written SW): precache app shell; runtime cache `GET /api/feed`, `/api/events/*` with stale-while-revalidate (max 20 entries, 24 h); never cache `POST`/`DELETE`.
- Offline: show cached cards + offline banner (§7.1). Signals made offline are queued in IndexedDB and replayed when online (with original timestamps).
- iOS: `apple-touch-icon`, `apple-mobile-web-app-status-bar-style: black-translucent`.
- An "Add to Home Screen" hint appears once in Profile → Settings (not a pop-up).

### 19.3 Accessibility (WCAG 2.2 AA)

- Reels container uses the WAI-ARIA **feed** pattern: `role="feed"`, each card `role="article"` with `aria-labelledby` (question) and `aria-describedby` (outcomes summary), `aria-posinset`/`aria-setsize`, `aria-busy` while loading.
- Each card has a visually hidden summary: "Bank of Canada decision in December. Market: 25 bps cut 62%, up 4 points. No change 35%. Volume 1.2 million dollars. Ends December 10."
- Swipe actions are buttons (R10) and keyboard shortcuts (§6.1); shortcuts listed in Profile → Settings → Keyboard shortcuts, and `?` opens the list.
- Focus visible everywhere (`--focus`); sheet traps focus; Esc closes.
- Announce: swipe results ("Marked not interested. Undo available."), price updates are **not** announced (too noisy).
- Contrast ≥ 4.5:1 text, ≥ 3:1 UI components.
- Respect `prefers-reduced-motion` and the in-app override (§6.3).
- Text scales to 200% without loss (card question wraps; outcomes can scroll within card).

---

## 20. Testing strategy

| Layer | Tool | What | Where |
| --- | --- | --- | --- |
| Unit | Vitest | Ranking maths (incl. §14.9), decay, clamp, undo, mix + diversity, key-term extraction, title dedupe, URL canonicalisation, formatters, copy lint | `tests/unit` |
| Contract | Vitest + fixtures | Every Zod schema parses every captured fixture; normaliser handles missing/garbled fields without throwing | `tests/contract` |
| Provider mocks | MSW | Simulate 200 / 429 / 500 / timeout / malformed JSON for each provider | `tests/unit/server` |
| API | Vitest + Next route handlers | Each route: valid, invalid input, rate limit, device isolation (device A can't see device B's data) | `tests/unit/api` |
| Component | Testing Library | Card renders all states; buttons trigger same handlers as gestures | `tests/unit/components` |
| E2E | Playwright, projects: iPhone 14 (WebKit), Pixel 7 (Chromium), Desktop Chrome | Flows below, in `DATA_MODE=fixtures` and a smoke run in `live` | `tests/e2e` |
| Accessibility | `@axe-core/playwright` | Zero serious/critical violations on every tab, sheet and story viewer | `tests/e2e/a11y.spec.ts` |
| Network policy | Playwright request log | No request to any host except our origin (R2) | `tests/e2e/network.spec.ts` |
| Performance | Lighthouse CI (mobile) | Budgets §19.1; PWA installable | CI job |

**Core E2E flows**

1. Onboarding: pick 3 categories → first card appears → coach marks → dismiss.
2. Reels: swipe up ×5, swipe right ×2, swipe left ×1 → Undo → card returns; vertical scroll never triggers a horizontal swipe (diagonal drag test at 30°).
3. Keyboard-only: complete flow 2 using keys.
4. Detail: open, change chart range, open a headline (new tab to publisher domain), add to interests with 1 topic unticked, close with Esc.
5. Personalisation: 5 right swipes on one topic → next page's share of that topic increases (assert ≥ +20 percentage points vs. baseline in fixtures mode).
6. News: switch sort, open story viewer, tap through 3 frames, close.
7. Explore: search "fed" → Save as feed → feed appears in switcher and Profile highlights → reload → still there.
8. Sports: choose a league chip → only that league; Live/Today/Upcoming switch.
9. Profile: reorder interests, pin, remove + undo, reset recommendations.
10. Offline: load feed, go offline, reload → cached cards + offline banner; swipe → comes back online → signal replays.
11. Share: open `/m/[slug]` → card shown first; OG image route returns 200 image.

CI (GitHub Actions): `pnpm install --frozen-lockfile` → `pnpm check` → `pnpm build` → Playwright (fixtures mode) → Lighthouse. PRs can't merge on failure.

---

## 21. Build plan: phases, agents and acceptance tests

### 21.1 Agents

| Agent | Owns | Phases |
| --- | --- | --- |
| **Lead** (architect) | Repo, tooling, schema, shared types, device/rate-limit middleware, reviews all PRs, merges | 0, reviews all |
| **Data** (backend) | `server/http`, `server/providers/polymarket`, `worker`, data API routes | 1, 6 (backend) |
| **Feed UI** (frontend) | App shell, Reels view, card, gestures, detail sheet, onboarding, UI primitives | 2 |
| **News** (full stack) | News provider, matching, stories, News tab, movers, headlines block | 3 |
| **Ranking** (backend + Profile interests UI) | Signals, weights, scoring, mix, impressions, interests API | 4 |
| **Discovery** (full stack) | Explore, search, trending, Sports tab | 5 |
| **Profile** (full stack) | Profile tab, saved, hidden, custom feeds, share page, OG image | 6 |
| **QA** (reviewer) | PWA, a11y, performance, security, E2E suite, rules audit | 7–8 |

You can run fewer agents by merging roles (e.g. Discovery + Profile), but keep the phase order and checks.

### 21.2 Dependency graph

```
Phase 0 Foundation ──▶ Phase 1 Data ──┬──▶ Phase 2 Reels UI ──┬──▶ Phase 5 Explore & Sports
                                      │                       ├──▶ Phase 6 Profile, feeds, share
                                      ├──▶ Phase 3 News (backend can start now; UI after Phase 2 primitives)
                                      └──▶ Phase 4 Ranking (backend now; Interests UI after Phase 2)
                                                                └──────────▶ Phase 7 PWA & polish ──▶ Phase 8 Audit
```

Parallel lanes after Phase 1: **Lane A** Feed UI (2) → Discovery (5); **Lane B** News backend (3a) and Ranking backend (4a); after Phase 2 merges: News UI (3b), Interests UI (4b), Profile (6).

### 21.3 Phase details

Each phase is **done only when every "Done when" check passes and the demo script works**. The agent posts: what works (with screenshots at 390 px), test output, assumptions, known gaps.

---

#### Phase 0 — Foundation (Lead)

**Build**

- Next.js 15 + TS strict + Tailwind 4 + ESLint/Prettier + Vitest + Playwright + MSW set up; `pnpm check` works.
- Prisma schema (§11), first migration, `db.ts`.
- `src/shared/types.ts` (§12), `constants.ts` (signal table, thresholds), `copy.ts` (§7.3), `categories.ts` stub.
- `scripts/capture-fixtures.ts`: fetches and saves raw JSON for: 3 pages of `/events/keyset?closed=false`, 20 single events (mix of single- and multi-market, sports and non-sports), `/tags`, `/sports`, `/public-search?q=` for 5 terms, `/v2/prices-history` for 5 tokens and all 4 intervals, `/v2/trades` for 5 conditions, 10 GDELT artlist queries. Files named `fixtures/<provider>/<name>.<YYYYMMDD>.json`. **Strips `proxy_wallet`, `transaction_hash`, `profiles` before saving (R7).**
- `DATA_MODE` switch and seed script that loads fixtures into the DB.
- Device middleware + signed cookie; rate limiter.
- App shell placeholder with 5 empty tabs, IBM Plex Sans self-hosted, tokens in CSS, "Sample data" badge component.
- README: prerequisites, setup, scripts, env, architecture summary. `ASSUMPTIONS.md` created.
- CI workflow.

**Done when**

- [ ] Fresh clone → `pnpm i && cp .env.example .env && pnpm db:migrate && pnpm dev` works by following the README only.
- [ ] `pnpm check` passes; `pnpm test:e2e` runs one smoke test (shell loads, 5 tabs visible at 390 px).
- [ ] `pnpm fixtures:capture` produced real fixtures; the lead has written in `ASSUMPTIONS.md` which **(verify)** fields exist and their real names.
- [ ] Device cookie set on first request; tampered cookie gets replaced.

**Demo:** open on a phone (or 390 px emulation), tap through 5 tabs; show fixtures folder and the verified-fields list.

---

#### Phase 1 — Data layer (Data agent)

**Read first:** §9, §10, §11, §12, §13.

**Build**

- `providerFetch` with timeouts, retries, token buckets, circuit breaker, provider cache (§10.1).
- Zod schemas from fixtures; normaliser (§10.2) incl. multi-market events, category mapping (Appendix C), topics, sports flag.
- Worker with `syncEvents`, `syncHotPrices`, `syncTags`, `cleanup`, job locks, `SyncRun` logging.
- Routes: `GET /api/feed` (temporary ordering: by volume, 10 per page, cursor works, hidden filter stub), `GET /api/events/:id`, `/history`, `/activity`, `/api/prices`, `/api/health`.
- Sparkline data: 7 days, ≤ 48 points (`interval=1w`, downsample).

**Done when**

- [ ] With `DATA_MODE=live`, the worker fills the DB with open events; `/api/health` shows last sync time and counts.
- [ ] `/api/feed` returns 10 valid `CardView`s and the cursor returns the next 10 with no duplicates for 5 pages.
- [ ] Contract tests: every fixture parses; a fixture with fields deleted, wrong types or invalid JSON strings is skipped with a log, not a crash.
- [ ] Kill network (MSW 500s / offline): routes return last good data with `stale: true` and a timestamp.
- [ ] Rate limiter test: 1,000 simulated calls never exceed the per-host bucket.
- [ ] Trades: activity summary has no wallet or name fields anywhere in DB, logs or responses (R7 test).
- [ ] p95 of `/api/feed` < 250 ms on seeded DB (measured with a simple autocannon script).

**Demo:** `curl` the feed, a detail and a history; show a stale response with the worker stopped and the network blocked.

---

#### Phase 2 — Reels feed UI (Feed UI agent)

**Read first:** §4, §5.1–5.3, §6, §7, §16, §17, §19.3.

**Build**

- UI primitives (Button, Chip, BottomSheet, Toast, Skeleton, Tabs), tokens and category icons, all built to the design guide (§17). Run the §17.12 review checklist on every screen before handoff.
- App shell, tab bar, top bar with feed switcher (switcher lists For You only until Phase 6).
- `ReelsView`, `MarketCard`, `OutcomeRow`, `Sparkline`, `ActionRail`, `SwipeFeedback`, all gestures and physics (§6.2), keyboard map, buttons.
- `DetailSheet` with header, outcomes, chart (range tabs), rules summary, activity, similar (placeholder until Phase 4 if needed), action row, footer. Leave a `<HeadlinesSection eventId>` slot that renders a placeholder until Phase 3.
- Onboarding + coach marks.
- All states in §7.1 for the feed and sheet. Undo toast. Price polling.
- Signals posted to `/api/signals` (stub route returning 201 until Phase 4 — agree the contract from §12).

**Done when**

- [ ] Each gesture works on touch (iPhone 14 WebKit + Pixel 7 Chromium emulation) and mouse; each has a button and key.
- [ ] Diagonal drags at 30° and 60° and fast vertical flicks never trigger a horizontal swipe (Playwright test with synthetic pointer paths).
- [ ] Undo restores the exact card at the same position within 5 s.
- [ ] Swipe animation runs with no long tasks > 50 ms (Playwright trace on a 4× CPU-throttled run).
- [ ] Skeleton, offline banner, error, end-of-feed and sample-data states are visible in tests.
- [ ] Screen reader smoke test: card summary is read; buttons have names; sheet traps focus.
- [ ] No console errors at 390 px.

**Demo:** screen recording (GIF) of onboarding → 10 swipes incl. undo → detail sheet → back.

---

#### Phase 3 — News (News agent)

**Read first:** §5.3 (headlines), §5.4, §9.3, §15.

**3a (backend, can start after Phase 1):** `NewsProvider` + `GdeltProvider` with priority queue (§15.5); key-term extraction; headline filtering/ranking; `/api/events/:id/news`, `PUT /news-terms`; `syncCategoryNews`, story clustering and reverse matching; `syncMovers`; `/api/news`, `/api/movers`. Build the 20-event evaluation set.

**3b (UI, after Phase 2):** Headlines section in the sheet, "Edit terms" editor, News tab (posts, sort, category text tabs, pull to refresh), Movers rail and Story viewer, chart markers, `open_article` signal.

**Done when**

- [ ] On the 20-event evaluation set, **≥ 14** show a relevant article in the top 3 (results recorded in `tests/news-eval-results.md` with links).
- [ ] Headline links open the publisher in a new tab; only `title, domain, url, publishedAt` leave the server (R6 test).
- [ ] GDELT is never called more than once per 5 s (queue test with fake timers) and identical queries are coalesced.
- [ ] Stories without a qualifying market match are dropped (unit test).
- [ ] Copy lint passes (no causal language, R5).
- [ ] Story viewer: tap zones, hold to pause, swipe down to close, reduced-motion buttons all work.

**Demo:** News tab sorted both ways; open a mover ring; open a detail sheet with headlines; edit search terms and see results change.

---

#### Phase 4 — Personalisation (Ranking agent)

**Read first:** §14, §13 (signals, interests), §5.7 (Following tab).

**4a (backend):** signals route with clamping and stored applied deltas, undo, decay, show-less prompt, impressions batch route, candidate generation, scoring, mix + diversity repair, cold start, widening, onboarding route, interests GET/PUT/reset, "Why this market?" reasons. Replace Phase 1's temporary feed ordering.

**4b (UI, after Phase 2):** Profile → Following tab (reorder, pin, remove + undo, follow a topic, reset), "Why this market?" in the quick menu, show-less prompt toast.

**Done when**

- [ ] Unit tests reproduce every row of the signal table, the 25% category rule, clamping, decay, undo (incl. clamped cases) and the §14.9 worked example.
- [ ] Mix test: every page of 10 has 7/2/1 (or documented fallback), never > 2 from one series and never > 3 in a row from one category (property test over 1,000 random candidate sets).
- [ ] In fixtures mode, 5 right swipes on one topic raise that topic's share in the next 20 cards by ≥ 20 percentage points vs. a fresh device (E2E).
- [ ] Seen-in-24h, hidden events and hidden topics never appear (E2E).
- [ ] Reset clears interests, hidden, impressions and swipes but keeps saved and feeds.

**Demo:** fresh device → 5 right swipes on one topic → show the Following tab and the next page's reasons.

---

#### Phase 5 — Explore & Sports (Discovery agent)

**Read first:** §5.5, §5.6, §9.1 (search, sports), §14.7.

**Build:** `/api/search`, `/api/explore`, `/api/trending`, `/api/sports`, `/api/sports/leagues`; Explore tab (search, recent searches, trending chips, masonry grid, tap-to-Reels with continuation); Sports tab (league chips, Live/Today/Upcoming, game cards, swipe mode).

**Done when**

- [ ] Sports tab shows **no non-sports events** and **no resolved/closed** markets (test against all fixtures).
- [ ] League chips only show leagues with ≥ 1 open event.
- [ ] Live/Today/Upcoming correct across time zones (unit tests with fixed clocks in America/Toronto and Asia/Tokyo).
- [ ] Search debounces (one request per pause), handles empty and 1-character input, discards `profiles` (R7).
- [ ] Tapping an Explore tile opens Reels at that event and swiping up follows grid order.

**Demo:** search "nba" → open a tile → swipe through; Sports → pick a league → Today.

---

#### Phase 6 — Profile, saved, custom feeds, share (Profile agent)

**Read first:** §5.2 (switcher), §5.7–5.9, §14.8.

**Build:** saved and hidden APIs + tabs; custom feeds CRUD + preview + matching (§14.8) + Reels for feeds (`tab=custom`); feed switcher and highlights; "Save as feed" from Explore; Settings (reduced motion, about, clear device data); `/m/[slug]` share page with OG image; Web Share + copy fallback.

**Done when**

- [ ] Include and exclude terms work (unit tests incl. phrase vs. word matching and case); the meta line shows the right matched term.
- [ ] Feeds persist after reload and appear in both switcher and highlights; edit and delete work.
- [ ] Empty feed shows the "broader words" suggestion.
- [ ] Double-tap and Save button both save; Saved grid updates instantly (optimistic) and survives reload.
- [ ] Share page renders server-side with correct `<title>` and OG image; `noindex` when `ALLOW_INDEXING=false`.
- [ ] "Clear all data" removes every row for the device (DB check) and issues a new device id.

**Demo:** create "AI companies, Formula 1, Bank of Canada" minus "crypto" → swipe it → share a card → open the link in a private window.

---

#### Phase 7 — PWA & polish (QA agent with Feed UI)

**Build:** manifest, icons, service worker, offline queue for signals, iOS meta tags, reduced-motion audit, keyboard shortcut help (`?`), final empty/error copy pass, performance work to meet §19.1.

**Done when**

- [ ] Lighthouse mobile: PWA installable; performance ≥ 85; accessibility 100; best practices ≥ 95.
- [ ] Offline E2E (flow 10) passes.
- [ ] All §19.1 budgets met (report attached).

---

#### Phase 8 — Quality audit (QA agent)

**Build:** complete E2E suite (§20), axe on every screen, network-policy test, security headers test, dependency audit, rules audit report.

**Done when**

- [ ] Every rule R1–R10 verified with the check in §3; results in `AUDIT.md` with evidence (test names, screenshots).
- [ ] All 11 core E2E flows pass on iPhone 14, Pixel 7 and Desktop Chrome projects.
- [ ] Zero serious/critical axe violations; no console errors at 390 px on any screen.
- [ ] Every screen passes the §17.12 design review checklist (screenshots in `AUDIT.md`).
- [ ] `pnpm audit --prod`: no high/critical.
- [ ] README is complete enough for a new developer to run everything.

---

## 22. Copy-paste prompts for each agent

Give each agent this whole doc plus its prompt.

### 22.1 Lead agent

```text
You are the lead engineer for SwipeMarkets. Read BUILD_DOC.md completely before
writing any code. Follow every rule in §3 without exception.

Your job: deliver Phase 0 (§21.3), then coordinate and review all other phases.
- Set up the repo exactly as in §8.3–8.5, the Prisma schema in §11 and the shared
  types in §12.
- Run scripts/capture-fixtures.ts against the real APIs. Then open the official
  docs (§9) and the fixtures, and record in ASSUMPTIONS.md the real names of every
  field marked "(verify)". Never guess a field name.
- If a provider is unavailable, say so plainly and use DATA_MODE=fixtures with the
  visible "Sample data" badge.
- After Phase 0, stop and show me: what works (screenshots at 390 px), test output,
  assumptions, known gaps. Do not start Phase 1 until every "Done when" box passes.
- For later phases: review each agent's PR against its "Done when" list and §3,
  check it only touched its owned folders, and keep src/shared/types.ts as the
  single contract. Announce any contract change to all agents before merging.
```

### 22.2 Data agent

```text
You are the Data agent for SwipeMarkets. Read BUILD_DOC.md fully, then re-read
§9, §10, §11, §12 and §13. Build Phase 1 (§21.3). You own src/server/http,
src/server/providers/polymarket, src/worker, and the data routes listed for you in §13.

Rules: public read-only endpoints only (R1); strip wallets, names and transaction
hashes at ingestion (R7); write Zod schemas from the captured fixtures, never from
memory; every field optional except ids; a bad record is skipped and logged, never
a crash. Respect the per-host budgets in §10.1.

When finished: run pnpm check, show curl output for each route, show a stale
response with the network blocked, list assumptions and gaps. Do not change
src/shared/types.ts without asking the lead.
```

### 22.3 Feed UI agent

```text
You are the Feed UI agent for SwipeMarkets. Read BUILD_DOC.md fully, then re-read
§4, §5.1–5.3, §6, §7, §16, §17 and §19.3. Build Phase 2 (§21.3). You own
src/app/(tabs)/layout.tsx, src/app/(tabs)/page.tsx, src/app/(tabs)/feed, src/app/welcome,
src/components/ui, src/features/feed, src/features/detail, src/shared/format.ts.

Follow the design guide in §17 strictly: simple, flat and information-first.
Every screen must pass the §17.12 checklist and the 3-second test.

It must feel like Instagram Reels: full-screen cards, native vertical snap, a
horizontal drag that follows the finger with the exact thresholds in §6.2, a right-side
action rail, and a pull-up sheet. Every gesture also has a button and a key (R10).
All strings come from src/shared/copy.ts. No casino styling (R9). The browser only
calls /api/* (R2).

When finished: show a screen recording of the demo script, Playwright results on
the iPhone 14 and Pixel 7 projects, and a performance trace of a swipe. List
assumptions and gaps.
```

### 22.4 News agent

```text
You are the News agent for SwipeMarkets. Read BUILD_DOC.md fully, then re-read
§5.3, §5.4, §9.3 and §15. Build Phase 3a now and Phase 3b once Phase 2 is merged.
You own src/server/providers/news, src/server/matching, src/features/news,
src/app/(tabs)/news, the HeadlinesSection component and the news routes in §13.

Capture GDELT fixtures first and confirm the JSON field names. Never call GDELT
more than once every 5 seconds; use the priority queue in §15.5. Return only title,
domain, url and publishedAt (R6). Never say a headline caused a move; use
"Published around this time" (R5). Drop weak matches rather than force one.

Build the 20-event evaluation set across all 8 categories and record results in
tests/news-eval-results.md. Target: at least 14 of 20 with a relevant article in
the top 3.
```

### 22.5 Ranking agent

```text
You are the Ranking agent for SwipeMarkets. Read BUILD_DOC.md fully, then re-read
§13 and §14 and §5.7. Build Phase 4a now and Phase 4b once Phase 2 is merged. You
own src/server/ranking, the values in src/shared/constants.ts, the signals,
impressions, interests and onboarding routes, and src/features/profile/InterestsList.

Implement §14 exactly, with every number as a named constant. Store the actual
applied (post-clamp) deltas so undo is exact. Write the unit tests listed in
Phase 4 "Done when", including the worked example in §14.9 and a property test
for the feed mix and diversity rules.
```

### 22.6 Discovery agent

```text
You are the Discovery agent for SwipeMarkets. Read BUILD_DOC.md fully, then re-read
§5.5, §5.6, §9.1 and §14.7. Build Phase 5. You own src/app/(tabs)/explore,
src/app/(tabs)/sports, src/features/explore, src/features/sports, src/server/search/search.ts
and the explore, search, trending and sports routes.

Reuse the Feed UI agent's components (ReelsView, tiles, chips); do not fork them.
Follow the design guide in §17; run the §17.12 checklist on your screens.
Discard search "profiles" (R7). Never use an event's end date as its game start
time. Show no team logos.
```

### 22.7 Profile agent

```text
You are the Profile agent for SwipeMarkets. Read BUILD_DOC.md fully, then re-read
§5.2, §5.7–5.9 and §14.8. Build Phase 6. You own src/app/(tabs)/profile, src/app/m,
src/features/profile (except InterestsList), src/server/search/customFeeds.ts and the
saved, hidden, feeds and device routes.

Custom feeds need no AI model. Share links point only to our own /m/[slug] page —
never to Polymarket or any trading page. Keep share pages noindex while
ALLOW_INDEXING=false.
```

### 22.8 QA agent

```text
You are the QA agent for SwipeMarkets. Read BUILD_DOC.md fully, then re-read §3,
§18, §19 and §20. Build Phase 7 with the Feed UI agent, then run Phase 8.

Verify every rule R1–R10 with the exact check in §3 and write AUDIT.md with
evidence. Run the §17.12 design checklist on every screen. Run all 11 E2E flows on iPhone 14, Pixel 7 and Desktop Chrome projects,
axe on every screen, the network-policy test, security headers and Lighthouse.
File each failure as an issue naming the owning agent (see §8.3 ownership) and
re-test after fixes.
```

---

## 23. Handoff, review and definition of done

### 23.1 Working agreement

- One branch per phase (`phase-2-reels-ui`), small PRs (< 600 lines changed where possible), conventional commit messages.
- **Shared contract changes** (`src/shared/types.ts`, `prisma/schema.prisma`): open a separate PR first, titled `contract: …`, describing the change and who's affected. Lead merges it before dependent work.
- Never edit another agent's folder; open an issue or ask the lead.
- If blocked by an unmerged dependency, build against the contract with MSW mocks and fixtures.

### 23.2 Handoff checklist (every agent, every phase)

- [ ] Changes stay within the assigned phase and owned folders
- [ ] Shared types / schema changes made via a `contract:` PR and announced
- [ ] Tests added and passing (`pnpm check`, relevant E2E)
- [ ] All strings in `copy.ts`; copy lint passes
- [ ] README updated with any new setup steps, scripts or env vars
- [ ] `ASSUMPTIONS.md` updated; known gaps listed in the PR
- [ ] Screenshots or recording at 390 px attached
- [ ] Rules R1–R10 self-checked for this phase's changes

### 23.3 Definition of done (whole v1)

All phases 0–8 pass; `AUDIT.md` shows R1–R10 verified; the owner has run the app on their own phone, installed it to the home screen, and completed the success criteria in §2.

### 23.4 Assumptions log format (`ASSUMPTIONS.md`)

```markdown
## 2026-12-02 · Phase 1 · Data agent
- **Question:** Event 24h volume field?
- **Found:** `volume24hr` exists on events in fixture events.20261201.json.
- **Decision:** Use event field; fall back to sum of markets.
- **Reversible:** yes · **Needs owner input:** no
```

---

## 24. Open items for the owner

**Block public release (not the prototype):**

- [ ] **Legal advice before any public release.** Polymarket's operators [settled with the Ontario Securities Commission](https://www.osc.ca/en/news-events/news/osc-reaches-settlement-current-and-former-operators-polymarket-breach-binary-options-ban) in 2025 and the platform is restricted in Ontario. Ask specifically whether displaying prices (read-only, no links) is acceptable in your target markets, and whether geo-restrictions or extra disclaimers are needed.
- [ ] **Review Polymarket's terms** for reusing and displaying its data, attribution requirements, and whether caching and an OG image showing prices are allowed. (The developer docs index has no terms page; check polymarket.com's terms of use.)
- [ ] **Review GDELT's terms** for attribution (likely a "News via GDELT" credit in About).
- [ ] **Final app name:** "SwipeMarkets" is the working name (used in the manifest, titles and OG images). Check domain and trademark availability before public release.

**Decide during the build (defaults chosen so work isn't blocked):**

- [ ] **Event images:** default = **not shown** (flat backgrounds per the design guide, §17) because R2 forbids the browser calling other hosts. Option: proxy images through our server (`/api/img?src=` restricted to the Polymarket image host, cached), if Polymarket's terms allow it.
- [ ] **Attribution link** to the market's Polymarket page: default = **plain text "Source: Polymarket", no link** (scope excludes trading links).
- [ ] **Hosting:** default = single small VM or container host (e.g. Fly.io, Render, Railway) running the app + worker with managed Postgres. Serverless-only hosting needs the worker moved to scheduled functions.
- [ ] **Feedback email** for "Report a data problem" (`FEEDBACK_EMAIL`), or leave unset to hide it.
- [ ] **French-language headlines** for Canadian users (v1.1).

---

## 25. Appendices

### Appendix A — Later ideas (not v1)

Accounts and cross-device sync; real-time prices via the worker WebSocket + SSE; price-move alerts (web push); AI-written search terms and summaries; a weekly digest; light theme; French UI; more news providers behind `NewsProvider`; "compare two markets" view.

### Appendix B — Stopwords for key-term extraction

```
a, an, the, will, would, be, is, are, was, by, before, after, on, in, at, of, to,
for, from, with, than, then, above, below, over, under, reach, hit, win, wins,
lose, end, ends, yes, no, more, less, least, most, any, next, this, that, who,
what, which, when, how, many, much, there, their, his, her, its, get, gets, out,
up, down, again, still, become, announce, announces, happen, between, during,
2025, 2026, 2027, january … december, jan … dec, monday … sunday, q1, q2, q3, q4,
week, month, year, today, tomorrow
```

### Appendix C — Category mapping and generic tags

Map tag **slugs** (and labels, lower-cased) to categories. First rule that matches wins, in this order. The Data agent refines this list against the real `/tags` fixture and records changes in `ASSUMPTIONS.md`.

| Order | Category | Tag slug contains any of |
| --- | --- | --- |
| 1 | Sports | `sports`, `nba`, `nfl`, `nhl`, `mlb`, `soccer`, `epl`, `premier-league`, `champions-league`, `f1`, `formula-1`, `tennis`, `golf`, `ufc`, `mma`, `boxing`, `cricket`, `olympics`, `ncaa`, `world-cup` (also: event is sports per §5.6) |
| 2 | Crypto | `crypto`, `bitcoin`, `btc`, `ethereum`, `eth`, `solana`, `stablecoin`, `defi`, `nft`, `memecoin` |
| 3 | Economy | `economy`, `fed`, `fomc`, `interest-rate`, `inflation`, `cpi`, `gdp`, `recession`, `jobs`, `unemployment`, `bank-of-canada`, `ecb`, `stocks`, `earnings`, `tariff`, `oil`, `commodities` |
| 4 | Politics | `politics`, `election`, `elections`, `president`, `congress`, `senate`, `parliament`, `prime-minister`, `trump`, `canada-politics`, `uk-politics`, `polls`, `supreme-court`, `legislation` |
| 5 | Tech | `tech`, `ai`, `openai`, `apple`, `google`, `microsoft`, `nvidia`, `tesla`, `spacex`, `chips`, `semiconductors`, `software` |
| 6 | Culture | `culture`, `pop-culture`, `movies`, `music`, `awards`, `oscars`, `grammys`, `tv`, `celebrities`, `gaming`, `youtube` |
| 7 | World | `world`, `geopolitics`, `ukraine`, `russia`, `china`, `middle-east`, `israel`, `war`, `nato`, `un`, `global` |
| 8 | Other | (fallback) |

**Generic tags excluded from topics and trending** (refine from fixtures): `all`, `featured`, `trending`, `new`, `popular`, `breaking`, `daily`, `weekly`, `monthly`, `recurring`, `hide-from-new`, `parent-for-derivative`, `rewards`, any tag whose label is a bare year.

### Appendix D — Example fixture names

```
fixtures/polymarket/events-keyset-page1.20261201.json
fixtures/polymarket/event-multi-market-election.20261201.json
fixtures/polymarket/event-sports-nba-game.20261201.json
fixtures/polymarket/markets-keyset-by-ids.20261201.json
fixtures/polymarket/tags.20261201.json
fixtures/polymarket/sports.20261201.json
fixtures/polymarket/public-search-fed.20261201.json
fixtures/polymarket/prices-history-1w-<token>.20261201.json
fixtures/polymarket/trades-<condition>.20261201.json      # wallets stripped
fixtures/gdelt/artlist-bank-of-canada-7d.20261201.json
```

### Appendix E — Constants file starting values (`src/shared/constants.ts`)

```ts
export const SIGNAL_DELTAS = {
  add_interest: 5, save: 3, swipe_right: 2, open_article: 1,
  dwell: 0.5, swipe_left: -2, unsave: 0,
} as const;
export const CATEGORY_SHARE = 0.25;
export const MAX_TOPICS_PER_SIGNAL = 5;
export const WEIGHT_MIN = -10;
export const WEIGHT_MAX = 20;
export const HALF_LIFE_DAYS = 14;
export const SHOW_LESS_AFTER_LEFT_SWIPES = 3;
export const SCORE_WEIGHTS = { interest: 0.55, activity: 0.2, movement: 0.15, freshness: 0.1 };
export const MOVEMENT_FULL_AT = 0.15;          // 15 pts
export const FRESHNESS_TAU_DAYS = 7;
export const PAGE_SIZE = 10;
export const MIX_SLOTS = ["ranked","ranked","ranked","explore","ranked","ranked","new","ranked","ranked","explore"] as const;
export const MAX_PER_SERIES_PER_PAGE = 2;
export const MAX_SAME_CATEGORY_IN_ROW = 3;
export const SEEN_EXCLUSION_HOURS = 24;
export const NEW_MARKET_HOURS = 72;
export const ONBOARDING_CATEGORY_WEIGHT = 4;
export const DWELL_SECONDS = 8;
export const UNDO_SECONDS = 5;
export const MOVER_MIN_CHANGE = 0.05;
export const MOVER_MIN_VOLUME = 10_000;
export const STORY_FRAME_SECONDS = 6;
export const NEWS_LOOKBACK = "7d";
export const NEWS_MAX_HEADLINES = 5;
export const NEWS_DUP_JACCARD = 0.8;
export const STORY_CLUSTER_JACCARD = 0.5;
export const PREFETCH_WHEN_REMAINING = 4;
export const PRICE_POLL_SECONDS = 30;
```
