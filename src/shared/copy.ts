export const copy = {
  appName: "SwipeMarkets",
  // navigation tabs
  tabForYou: "For You",
  tabExplore: "Explore",
  tabNews: "News",
  tabSports: "Sports",
  tabProfile: "Profile",
  // captions
  marketPrice: "Market price",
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
  // toasts (<= 5 words)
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
  disclaimer:
    "Prices show what traders are paying on Polymarket. They are not facts, forecasts or advice.",
  readOnly: "SwipeMarkets is read-only. You can't bet here.",
} as const;
