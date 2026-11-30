import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getDb, type EventDoc, type MarketDoc, type TagDoc } from "@/server/db";
import { normalizeEvent } from "@/server/providers/polymarket/normalize";
import { GammaSportMetaSchema, GammaTagSchema } from "@/server/providers/polymarket/schemas";

function findLatestFixture(dir: string, prefix: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".json"))
    .sort()
    .reverse();
  return files[0] ? path.join(dir, files[0]) : null;
}

export async function seedFromFixtures(db = getDb()): Promise<{
  events: number;
  markets: number;
  tags: number;
}> {
  const polyDir = path.join(process.cwd(), "fixtures", "polymarket");
  const nowIso = new Date().toISOString();

  // 1. Sports tag IDs
  const sportsTagIds = new Set<string>();
  const sportsFile = findLatestFixture(polyDir, "sports.");
  if (sportsFile) {
    const raw = JSON.parse(fs.readFileSync(sportsFile, "utf8"));
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const parsed = GammaSportMetaSchema.safeParse(item);
        if (!parsed.success) continue;
        if (parsed.data.primaryTagId) sportsTagIds.add(parsed.data.primaryTagId);
        if (parsed.data.tags) {
          for (const tid of parsed.data.tags.split(",")) {
            if (tid.trim()) sportsTagIds.add(tid.trim());
          }
        }
      }
    }
  }

  // 2. Tags
  const tagsFile = findLatestFixture(polyDir, "tags.");
  const tags: TagDoc[] = [];
  const sportsTagSlugs = new Set<string>();
  if (tagsFile) {
    const raw = JSON.parse(fs.readFileSync(tagsFile, "utf8"));
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const parsed = GammaTagSchema.safeParse(item);
        if (parsed.success && parsed.data.slug) {
          const isSports = sportsTagIds.has(parsed.data.id);
          const slug = parsed.data.slug.toLowerCase();
          if (isSports) sportsTagSlugs.add(slug);
          tags.push({
            id: parsed.data.id,
            slug,
            label: parsed.data.label ?? parsed.data.slug,
            isSports,
          });
        }
      }
    }
  }
  if (tags.length > 0) await db.upsertTags(tags);

  // 3. Events + Markets from all keyset pages + single-events-sample
  const rawEvents: unknown[] = [];
  for (const prefix of [
    "events-keyset-page1.",
    "events-keyset-page2.",
    "events-keyset-page3.",
    "single-events-sample.",
  ]) {
    const file = findLatestFixture(polyDir, prefix);
    if (!file) continue;
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(raw)) {
      rawEvents.push(...raw);
    } else if (raw && typeof raw === "object") {
      const list = (raw as { events?: unknown[]; data?: unknown[] }).events ??
        (raw as { data?: unknown[] }).data ?? [];
      rawEvents.push(...list);
    }
  }

  const eventMap = new Map<string, EventDoc>();
  const marketMap = new Map<string, MarketDoc>();

  for (const rawEv of rawEvents) {
    const bundle = normalizeEvent(rawEv, { sportsTagSlugs, sportsTagIds, nowIso });
    if (!bundle) continue;
    eventMap.set(bundle.event.id, bundle.event);
    for (const m of bundle.markets) {
      marketMap.set(m.id, m);
    }
  }

  const events = Array.from(eventMap.values());
  const markets = Array.from(marketMap.values());

  if (events.length > 0) await db.upsertEvents(events);
  if (markets.length > 0) await db.upsertMarkets(markets);

  await db.recordSyncRun({
    id: crypto.randomUUID(),
    job: "seedFixtures",
    startedAt: nowIso,
    ms: 0,
    ok: true,
    detail: { events: events.length, markets: markets.length, tags: tags.length },
  });

  return { events: events.length, markets: markets.length, tags: tags.length };
}

if (require.main === module) {
  seedFromFixtures()
    .then((res) => {
      console.log(`Seeded ${res.events} events, ${res.markets} markets, ${res.tags} tags.`);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
