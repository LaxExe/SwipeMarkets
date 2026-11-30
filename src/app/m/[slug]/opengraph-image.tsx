import { ImageResponse } from "next/og";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures } from "@/server/apiHelpers";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";
import { formatPricePct } from "@/shared/format";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const db = getDb();
  await ensureSeededIfFixtures(db);

  const event = (await db.getEventBySlug(slug)) ?? (await db.getEventById(slug));
  const markets = event ? await db.getMarketsByEventId(event.id) : [];
  const top = buildOutcomesForEvent(markets)[0];

  const question = event?.title ?? "SwipeMarkets";
  const priceLine = top ? `Market: ${formatPricePct(top.price)} (${top.label})` : "Read-only markets";
  const asOf = new Date(event?.updatedAt ?? Date.now()).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0B0B0C",
          color: "#EDEDEF",
          padding: "64px",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div style={{ fontSize: 28, color: "#A0A0A6" }}>
          {event?.category ?? "Markets"}
        </div>
        <div style={{ fontSize: 56, fontWeight: 600, lineHeight: 1.15 }}>
          {question}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <div style={{ fontSize: 40, fontWeight: 600 }}>{priceLine}</div>
          <div style={{ fontSize: 24, color: "#A0A0A6" }}>
            As of {asOf} · SwipeMarkets · read-only
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
