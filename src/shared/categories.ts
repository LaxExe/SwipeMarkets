import type { Category } from "./types";

const CATEGORY_RULES: readonly { category: Category; keywords: readonly string[] }[] = [
  {
    category: "Sports",
    keywords: [
      "sports",
      "nba",
      "nfl",
      "nhl",
      "mlb",
      "soccer",
      "epl",
      "premier-league",
      "champions-league",
      "f1",
      "formula-1",
      "tennis",
      "golf",
      "ufc",
      "mma",
      "boxing",
      "cricket",
      "olympics",
      "ncaa",
      "world-cup",
    ],
  },
  {
    category: "Crypto",
    keywords: [
      "crypto",
      "bitcoin",
      "btc",
      "ethereum",
      "eth",
      "solana",
      "stablecoin",
      "defi",
      "nft",
      "memecoin",
    ],
  },
  {
    category: "Economy",
    keywords: [
      "economy",
      "fed",
      "fomc",
      "interest-rate",
      "inflation",
      "cpi",
      "gdp",
      "recession",
      "jobs",
      "unemployment",
      "bank-of-canada",
      "ecb",
      "stocks",
      "earnings",
      "tariff",
      "oil",
      "commodities",
      "finance",
      "business",
    ],
  },
  {
    category: "Politics",
    keywords: [
      "politics",
      "election",
      "elections",
      "president",
      "congress",
      "senate",
      "parliament",
      "prime-minister",
      "trump",
      "canada-politics",
      "uk-politics",
      "polls",
      "supreme-court",
      "legislation",
    ],
  },
  {
    category: "Tech",
    keywords: [
      "tech",
      "ai",
      "openai",
      "apple",
      "google",
      "microsoft",
      "nvidia",
      "tesla",
      "spacex",
      "chips",
      "semiconductors",
      "software",
    ],
  },
  {
    category: "Culture",
    keywords: [
      "culture",
      "pop-culture",
      "movies",
      "music",
      "awards",
      "oscars",
      "grammys",
      "tv",
      "celebrities",
      "gaming",
      "youtube",
    ],
  },
  {
    category: "World",
    keywords: [
      "world",
      "geopolitics",
      "ukraine",
      "russia",
      "china",
      "middle-east",
      "israel",
      "war",
      "nato",
      "un",
      "global",
    ],
  },
];

export const GENERIC_TAG_DENYLIST = new Set<string>([
  "all",
  "featured",
  "trending",
  "new",
  "popular",
  "breaking",
  "daily",
  "weekly",
  "monthly",
  "recurring",
  "hide-from-new",
  "parent-for-derivative",
  "rewards",
  "games",
]);

const BARE_YEAR_RE = /^\d{4}$/;

export function isGenericTag(slug: string, label?: string): boolean {
  const s = slug.trim().toLowerCase();
  const l = (label ?? "").trim().toLowerCase();
  if (!s) return true;
  if (GENERIC_TAG_DENYLIST.has(s) || GENERIC_TAG_DENYLIST.has(l)) return true;
  if (BARE_YEAR_RE.test(s) || BARE_YEAR_RE.test(l)) return true;
  return false;
}

export function mapTagsToCategory(
  tags: readonly { slug: string; label?: string }[],
  isSports = false,
): Category {
  if (isSports) return "Sports";

  const normalized = tags.map((t) => ({
    slug: t.slug.toLowerCase(),
    label: (t.label ?? "").toLowerCase(),
  }));

  for (const rule of CATEGORY_RULES) {
    for (const tag of normalized) {
      for (const kw of rule.keywords) {
        if (
          tag.slug === kw ||
          tag.slug.includes(kw) ||
          tag.label === kw ||
          tag.label.includes(kw)
        ) {
          return rule.category;
        }
      }
    }
  }

  return "Other";
}
