import Link from "next/link";
import { ArrowRight, ArrowUpRight, Compass, Flame, Newspaper } from "lucide-react";

const SAMPLE_MARKETS = [
  {
    category: "Macro · Fed",
    question: "Federal Reserve cuts rates at next FOMC meeting?",
    yes: 68,
    delta: "+4%",
    volume: "$4.2M vol",
  },
  {
    category: "Crypto · Markets",
    question: "Bitcoin finishes the quarter above $100,000?",
    yes: 61,
    delta: "+2%",
    volume: "$9.8M vol",
  },
  {
    category: "Tech · Space",
    question: "Next SpaceX Starship test completes full orbital burn?",
    yes: 84,
    delta: "+6%",
    volume: "$1.9M vol",
  },
];

export default function LandingPage() {
  return (
    <div
      className="min-h-[100dvh] w-full flex flex-col justify-between"
      style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}
    >
      {/* Top Bar */}
      <header
        className="w-full border-b"
        style={{ borderColor: "var(--line)" }}
      >
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <span className="text-[15px] font-semibold tracking-[-0.015em]">
            SwipeMarkets
          </span>
          <div className="flex items-center gap-5 text-[14px]">
            <Link
              href="/explore"
              className="transition-opacity hover:opacity-100 opacity-75"
              style={{ color: "var(--text-2)" }}
            >
              Explore
            </Link>
            <a
              href="https://github.com/LaxExe/SwipeMarkets"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 transition-opacity hover:opacity-100 opacity-75"
              style={{ color: "var(--text-2)" }}
            >
              GitHub
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <Link
              href="/feed"
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-opacity hover:opacity-90"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              Open Feed
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-12 px-6 py-16 lg:grid-cols-12 lg:py-24">
        <div className="lg:col-span-6">
          <div
            className="mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12px]"
            style={{
              borderColor: "var(--line-strong)",
              backgroundColor: "var(--card)",
              color: "var(--text-2)",
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: "var(--up)" }}
            />
            Live Polymarket odds · Read-only
          </div>

          <h1 className="text-[40px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[52px]">
            Prediction markets,
            <br />
            <span style={{ color: "var(--text-2)" }}>built to swipe.</span>
          </h1>

          <p
            className="mt-5 max-w-md text-[16px] leading-[1.6]"
            style={{ color: "var(--text-2)" }}
          >
            Browse live Polymarket probabilities, price history charts, and
            matched breaking headlines in one fast vertical feed. No wallets,
            no clutter, just signal.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/feed"
              className="inline-flex h-11 items-center gap-2 rounded-full px-6 text-[14px] font-medium transition-opacity hover:opacity-90"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              Start Swiping
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link
              href="/trending"
              className="inline-flex h-11 items-center gap-2 rounded-full border px-5 text-[14px] font-medium transition-colors"
              style={{
                borderColor: "var(--line-strong)",
                backgroundColor: "var(--card)",
                color: "var(--text)",
              }}
            >
              Top &amp; Trending
            </Link>
          </div>

          <div
            className="mt-10 grid grid-cols-3 gap-4 border-t pt-6 text-[13px]"
            style={{ borderColor: "var(--line)", color: "var(--text-2)" }}
          >
            <div className="flex items-center gap-2">
              <Flame size={15} style={{ color: "var(--text)" }} />
              <span>Live Odds</span>
            </div>
            <div className="flex items-center gap-2">
              <Newspaper size={15} style={{ color: "var(--text)" }} />
              <span>Matched News</span>
            </div>
            <div className="flex items-center gap-2">
              <Compass size={15} style={{ color: "var(--text)" }} />
              <span>Custom Feeds</span>
            </div>
          </div>
        </div>

        {/* Right Side: Clean Live Market Stack Preview */}
        <div className="lg:col-span-6">
          <div
            className="rounded-2xl border p-5"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--line-strong)",
            }}
          >
            <div
              className="mb-4 flex items-center justify-between border-b pb-3 text-[12px]"
              style={{ borderColor: "var(--line)", color: "var(--text-2)" }}
            >
              <span className="font-medium" style={{ color: "var(--text)" }}>
                For You · Live Feed
              </span>
              <span>Polymarket + GDELT</span>
            </div>

            <div className="space-y-3">
              {SAMPLE_MARKETS.map((m) => (
                <Link
                  key={m.question}
                  href="/feed"
                  className="block rounded-xl border p-4 transition-colors"
                  style={{
                    backgroundColor: "var(--card-2)",
                    borderColor: "var(--line)",
                  }}
                >
                  <div
                    className="flex items-center justify-between text-[11px]"
                    style={{ color: "var(--text-3)" }}
                  >
                    <span>{m.category}</span>
                    <span>{m.volume}</span>
                  </div>
                  <p className="mt-1.5 text-[15px] font-medium leading-snug">
                    {m.question}
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[22px] font-semibold tracking-[-0.02em]">
                        {m.yes}%
                      </span>
                      <span
                        className="text-[12px] font-medium"
                        style={{ color: "var(--up)" }}
                      >
                        Yes {m.delta}
                      </span>
                    </div>
                    <div
                      className="h-1.5 w-28 overflow-hidden rounded-full"
                      style={{ backgroundColor: "var(--line-strong)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${m.yes}%`,
                          backgroundColor: "var(--up)",
                        }}
                      />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer
        className="w-full border-t py-5 text-[12px]"
        style={{ borderColor: "var(--line)", color: "var(--text-3)" }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6">
          <span>Polymarket prices. Read-only — not a forecast or financial advice.</span>
          <a
            href="https://lakshman-codes.github.io"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline"
            style={{ color: "var(--text-2)" }}
          >
            lakshman-codes.github.io
          </a>
        </div>
      </footer>
    </div>
  );
}
