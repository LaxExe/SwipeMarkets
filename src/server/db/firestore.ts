import crypto from "node:crypto";
import { applicationDefault, cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import type { DataStore } from "./store";
import type {
  EventDoc,
  HotEventDoc,
  JobLockDoc,
  MarketDoc,
  ProviderCacheDoc,
  SyncRunDoc,
  TagDoc,
} from "./models";

const BATCH_LIMIT = 450;

function docKeyHash(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

function getFirebaseApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const serviceAccountRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (serviceAccountRaw) {
    const parsed = JSON.parse(serviceAccountRaw);
    return initializeApp({
      credential: cert(parsed),
      projectId: parsed.project_id ?? process.env.FIREBASE_PROJECT_ID,
    });
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return initializeApp({ projectId: projectId || "demo-swipe-markets" });
  }

  return initializeApp({
    credential: applicationDefault(),
    ...(projectId ? { projectId } : {}),
  });
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export class FirestoreDataStore implements DataStore {
  readonly backend = "firestore" as const;
  private readonly db: Firestore;

  constructor() {
    const app = getFirebaseApp();
    const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim();
    this.db =
      databaseId && databaseId !== "(default)" ? getFirestore(app, databaseId) : getFirestore(app);
  }

  async upsertEvents(events: EventDoc[]): Promise<void> {
    for (const group of chunk(events, BATCH_LIMIT)) {
      const batch = this.db.batch();
      for (const ev of group) {
        const ref = this.db.collection("events").doc(ev.id);
        batch.set(ref, ev, { merge: true });
      }
      await batch.commit();
    }
  }

  async upsertMarkets(markets: MarketDoc[]): Promise<void> {
    for (const group of chunk(markets, BATCH_LIMIT)) {
      const batch = this.db.batch();
      for (const m of group) {
        const ref = this.db.collection("markets").doc(m.id);
        batch.set(ref, m, { merge: true });
      }
      await batch.commit();
    }
  }

  async listOpenEvents(opts?: {
    limit?: number;
    category?: string;
    excludeEventIds?: Set<string>;
  }): Promise<EventDoc[]> {
    let query = this.db
      .collection("events")
      .where("active", "==", true)
      .where("closed", "==", false);
    if (opts?.category) {
      query = query.where("category", "==", opts.category);
    }
    query = query.orderBy("volume24h", "desc");
    if (opts?.limit) {
      query = query.limit(opts.limit + (opts.excludeEventIds?.size ?? 0));
    }

    const snap = await query.get();
    const now = Date.now();
    const out: EventDoc[] = [];
    for (const doc of snap.docs) {
      const ev = doc.data() as EventDoc;
      if (ev.endDate && Date.parse(ev.endDate) <= now) continue;
      if (opts?.excludeEventIds?.has(ev.id)) continue;
      out.push(ev);
      if (opts?.limit && out.length >= opts.limit) break;
    }
    return out;
  }

  async listAllEvents(): Promise<EventDoc[]> {
    const snap = await this.db.collection("events").get();
    return snap.docs.map((d) => d.data() as EventDoc);
  }

  async getEventById(id: string): Promise<EventDoc | null> {
    const snap = await this.db.collection("events").doc(id).get();
    return snap.exists ? (snap.data() as EventDoc) : null;
  }

  async getEventBySlug(slug: string): Promise<EventDoc | null> {
    const snap = await this.db.collection("events").where("slug", "==", slug).limit(1).get();
    const first = snap.docs[0];
    return first ? (first.data() as EventDoc) : null;
  }

  async getEventsByIds(ids: string[]): Promise<EventDoc[]> {
    if (ids.length === 0) return [];
    const refs = ids.map((id) => this.db.collection("events").doc(id));
    const snaps = await this.db.getAll(...refs);
    return snaps.filter((s) => s.exists).map((s) => s.data() as EventDoc);
  }

  async getMarketsByEventId(eventId: string): Promise<MarketDoc[]> {
    const snap = await this.db
      .collection("markets")
      .where("eventId", "==", eventId)
      .orderBy("volume24h", "desc")
      .get();
    return snap.docs.map((d) => d.data() as MarketDoc);
  }

  async getMarketsByEventIds(eventIds: string[]): Promise<Map<string, MarketDoc[]>> {
    const map = new Map<string, MarketDoc[]>();
    for (const id of eventIds) map.set(id, []);
    if (eventIds.length === 0) return map;

    for (const group of chunk(eventIds, 30)) {
      const snap = await this.db.collection("markets").where("eventId", "in", group).get();
      for (const doc of snap.docs) {
        const m = doc.data() as MarketDoc;
        const list = map.get(m.eventId);
        if (list) list.push(m);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.volume24h - a.volume24h);
    }
    return map;
  }

  async updateMarketPrices(
    updates: Array<{
      id: string;
      prices: number[];
      change24h: number | null;
      bestBid: number | null;
      bestAsk: number | null;
      lastTradePrice: number | null;
      pricesUpdatedAt: string;
    }>,
  ): Promise<void> {
    for (const group of chunk(updates, BATCH_LIMIT)) {
      const batch = this.db.batch();
      for (const u of group) {
        const ref = this.db.collection("markets").doc(u.id);
        batch.set(
          ref,
          {
            prices: u.prices,
            change24h: u.change24h,
            bestBid: u.bestBid,
            bestAsk: u.bestAsk,
            lastTradePrice: u.lastTradePrice,
            pricesUpdatedAt: u.pricesUpdatedAt,
            updatedAt: u.pricesUpdatedAt,
          },
          { merge: true },
        );
      }
      await batch.commit();
    }
  }

  async markMissedSyncs(seenEventIds: Set<string>, nowIso: string): Promise<number> {
    const snap = await this.db.collection("events").where("active", "==", true).get();
    let deactivated = 0;
    const toUpdate: Array<{ id: string; missedSyncs: number; active: boolean; lastSeenAt?: string }> = [];

    for (const doc of snap.docs) {
      const ev = doc.data() as EventDoc;
      if (seenEventIds.has(ev.id)) {
        if (ev.missedSyncs !== 0) {
          toUpdate.push({ id: ev.id, missedSyncs: 0, active: true, lastSeenAt: nowIso });
        }
      } else {
        const nextMissed = (ev.missedSyncs ?? 0) + 1;
        const nextActive = nextMissed < 2;
        if (!nextActive) deactivated += 1;
        toUpdate.push({ id: ev.id, missedSyncs: nextMissed, active: nextActive });
      }
    }

    for (const group of chunk(toUpdate, BATCH_LIMIT)) {
      const batch = this.db.batch();
      for (const item of group) {
        batch.set(
          this.db.collection("events").doc(item.id),
          {
            missedSyncs: item.missedSyncs,
            active: item.active,
            ...(item.lastSeenAt ? { lastSeenAt: item.lastSeenAt } : {}),
            updatedAt: nowIso,
          },
          { merge: true },
        );
      }
      await batch.commit();
    }
    return deactivated;
  }

  async upsertTags(tags: TagDoc[]): Promise<void> {
    for (const group of chunk(tags, BATCH_LIMIT)) {
      const batch = this.db.batch();
      for (const t of group) {
        batch.set(this.db.collection("tags").doc(t.id), t, { merge: true });
      }
      await batch.commit();
    }
  }

  async listTags(): Promise<TagDoc[]> {
    const snap = await this.db.collection("tags").get();
    return snap.docs.map((d) => d.data() as TagDoc);
  }

  async getSportsTagSlugs(): Promise<Set<string>> {
    const snap = await this.db.collection("tags").where("isSports", "==", true).get();
    return new Set(snap.docs.map((d) => (d.data() as TagDoc).slug.toLowerCase()));
  }

  async getSavedEventIds(deviceId: string): Promise<Set<string>> {
    const snap = await this.db.collection("devices").doc(deviceId).collection("saved").get();
    return new Set(snap.docs.map((d) => d.id));
  }

  async getHiddenEventIds(deviceId: string): Promise<Set<string>> {
    const snap = await this.db
      .collection("devices")
      .doc(deviceId)
      .collection("hidden")
      .where("targetType", "==", "event")
      .get();
    return new Set(snap.docs.map((d) => (d.data() as { targetId: string }).targetId));
  }

  async getHiddenTopicSlugs(deviceId: string): Promise<Set<string>> {
    const snap = await this.db
      .collection("devices")
      .doc(deviceId)
      .collection("hidden")
      .where("targetType", "==", "topic")
      .get();
    return new Set(snap.docs.map((d) => (d.data() as { targetId: string }).targetId));
  }

  async getProviderCache(key: string): Promise<ProviderCacheDoc | null> {
    const snap = await this.db.collection("providerCache").doc(docKeyHash(key)).get();
    return snap.exists ? (snap.data() as ProviderCacheDoc) : null;
  }

  async setProviderCache(doc: ProviderCacheDoc): Promise<void> {
    await this.db.collection("providerCache").doc(docKeyHash(doc.key)).set(doc);
  }

  async pruneProviderCache(olderThanIso: string): Promise<number> {
    const snap = await this.db
      .collection("providerCache")
      .where("fetchedAt", "<", olderThanIso)
      .limit(BATCH_LIMIT)
      .get();
    if (snap.empty) return 0;
    const batch = this.db.batch();
    for (const doc of snap.docs) batch.delete(doc.ref);
    await batch.commit();
    return snap.size;
  }

  async touchHotEvents(eventIds: string[], nowIso: string): Promise<void> {
    for (const group of chunk(eventIds, BATCH_LIMIT)) {
      const batch = this.db.batch();
      for (const id of group) {
        batch.set(this.db.collection("hotEvents").doc(id), {
          eventId: id,
          requestedAt: nowIso,
        });
      }
      await batch.commit();
    }
  }

  async listHotEvents(sinceIso: string): Promise<HotEventDoc[]> {
    const snap = await this.db
      .collection("hotEvents")
      .where("requestedAt", ">=", sinceIso)
      .get();
    return snap.docs.map((d) => d.data() as HotEventDoc);
  }

  async acquireJobLock(
    name: string,
    owner: string,
    leaseMs: number,
    now = new Date(),
  ): Promise<boolean> {
    const ref = this.db.collection("jobLocks").doc(name);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const existing = snap.exists ? (snap.data() as JobLockDoc) : null;
      if (existing && Date.parse(existing.leaseUntil) > now.getTime() && existing.owner !== owner) {
        return false;
      }
      tx.set(ref, {
        name,
        owner,
        leaseUntil: new Date(now.getTime() + leaseMs).toISOString(),
      });
      return true;
    });
  }

  async releaseJobLock(name: string, owner: string): Promise<void> {
    const ref = this.db.collection("jobLocks").doc(name);
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists && (snap.data() as JobLockDoc).owner === owner) {
        tx.delete(ref);
      }
    });
  }

  async recordSyncRun(run: SyncRunDoc): Promise<void> {
    await this.db.collection("syncRuns").doc(run.id).set(run);
    await this.db.collection("syncRunsLatest").doc(run.job).set(run);
  }

  async getLatestSyncRuns(): Promise<Record<string, SyncRunDoc | null>> {
    const snap = await this.db.collection("syncRunsLatest").get();
    const out: Record<string, SyncRunDoc | null> = {};
    for (const doc of snap.docs) {
      out[doc.id] = doc.data() as SyncRunDoc;
    }
    return out;
  }

  async getCounts(): Promise<{
    events: number;
    openEvents: number;
    markets: number;
    tags: number;
  }> {
    const [eventsCount, openCount, marketsCount, tagsCount] = await Promise.all([
      this.db.collection("events").count().get(),
      this.db
        .collection("events")
        .where("active", "==", true)
        .where("closed", "==", false)
        .count()
        .get(),
      this.db.collection("markets").count().get(),
      this.db.collection("tags").count().get(),
    ]);
    return {
      events: eventsCount.data().count,
      openEvents: openCount.data().count,
      markets: marketsCount.data().count,
      tags: tagsCount.data().count,
    };
  }
}
