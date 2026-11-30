export const SIGNAL_DELTAS = {
  add_interest: 5,
  save: 3,
  swipe_right: 2,
  open_article: 1,
  dwell: 0.5,
  swipe_left: -2,
  unsave: 0,
} as const;

export const CATEGORY_SHARE = 0.25;
export const MAX_TOPICS_PER_SIGNAL = 5;
export const WEIGHT_MIN = -10;
export const WEIGHT_MAX = 20;
export const HALF_LIFE_DAYS = 14;
export const SHOW_LESS_AFTER_LEFT_SWIPES = 3;

export const SCORE_WEIGHTS = {
  interest: 0.55,
  activity: 0.2,
  movement: 0.15,
  freshness: 0.1,
} as const;

export const MOVEMENT_FULL_AT = 0.15; // 15 pts
export const FRESHNESS_TAU_DAYS = 7;
export const PAGE_SIZE = 10;

export const MIX_SLOTS = [
  "ranked",
  "ranked",
  "ranked",
  "explore",
  "ranked",
  "ranked",
  "new",
  "ranked",
  "ranked",
  "explore",
] as const;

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
export const NEWS_LOOKBACK = "7d" as const;
export const NEWS_MAX_HEADLINES = 5;
export const NEWS_DUP_JACCARD = 0.8;
export const STORY_CLUSTER_JACCARD = 0.5;
export const PREFETCH_WHEN_REMAINING = 4;
export const PRICE_POLL_SECONDS = 30;
export const SPARKLINE_MAX_POINTS = 48;
export const MAX_TOPICS_PER_EVENT = 8;
export const MAX_PRICES_IDS = 10;
