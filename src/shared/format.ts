const volumeFormatter = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

export function formatPricePct(price: number): string {
  const pct = price * 100;
  if (pct > 0 && pct < 1) return "<1%";
  if (pct > 99 && pct < 100) return ">99%";
  return `${Math.round(pct)}%`;
}

export function formatChange24h(change: number | null): {
  text: string;
  direction: "up" | "down" | "flat";
} {
  if (change === null || !Number.isFinite(change)) {
    return { text: "—", direction: "flat" };
  }
  const pts = Math.round(change * 100);
  if (pts > 0) return { text: `▲${pts}`, direction: "up" };
  if (pts < 0) return { text: `▼${Math.abs(pts)}`, direction: "down" };
  return { text: "—", direction: "flat" };
}

export function formatVolume(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return "$0 vol";
  const formatted = volumeFormatter.format(usd).replace(/^US/, "");
  return `${formatted} vol`;
}

export function formatEndDate(iso: string | null, now = new Date()): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;

  const diffMs = date.getTime() - now.getTime();
  if (diffMs <= 0) return "Ended";

  const diffHours = diffMs / (1000 * 60 * 60);
  if (diffHours < 24) {
    const h = Math.max(1, Math.round(diffHours));
    return `Ends in ${h} h`;
  }

  const sameYear = date.getFullYear() === now.getFullYear();
  const formatted = date.toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  return `Ends ${formatted}`;
}

export function formatRelativeTime(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));
  if (diffSec < 60) return "now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  return `${diffD}d`;
}
