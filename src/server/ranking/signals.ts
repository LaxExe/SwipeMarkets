import crypto from "node:crypto";
import {
  CATEGORY_SHARE,
  MAX_TOPICS_PER_SIGNAL,
  SHOW_LESS_AFTER_LEFT_SWIPES,
  SIGNAL_DELTAS,
  WEIGHT_MIN,
} from "@/shared/constants";
import type { SignalRequest, SignalResponse } from "@/shared/types";
import type { DataStore, InterestDoc, SwipeDoc } from "@/server/db";
import { clampWeight, effectiveWeight } from "./weights";

export async function recordSignal(
  db: DataStore,
  deviceId: string,
  req: SignalRequest,
  nowMs: number = Date.now(),
): Promise<SignalResponse | null> {
  const event = await db.getEventById(req.eventId);
  if (!event) return null;

  const nowIso = new Date(nowMs).toISOString();
  const baseDelta = SIGNAL_DELTAS[req.type];
  const existingInterests = await db.listInterests(deviceId);
  const byKey = new Map<string, InterestDoc>(existingInterests.map((i) => [i.key, i]));

  const targetTopics =
    req.type === "add_interest" && req.topics && req.topics.length > 0
      ? event.topics.filter((t) => req.topics!.includes(t.slug)).slice(0, MAX_TOPICS_PER_SIGNAL)
      : event.topics.slice(0, MAX_TOPICS_PER_SIGNAL);

  const appliedTopics: Record<string, number> = {};
  const appliedCategories: Record<string, number> = {};
  const toUpsert: InterestDoc[] = [];

  if (baseDelta !== 0) {
    for (const topic of targetTopics) {
      const key = `topic:${topic.slug}`;
      const prev = byKey.get(key);
      const decayed = prev ? effectiveWeight(prev.weight, prev.updatedAt, prev.pinned, nowMs) : 0;
      const next = clampWeight(decayed + baseDelta);
      const actualDelta = Number((next - decayed).toFixed(4));
      appliedTopics[topic.slug] = actualDelta;

      toUpsert.push({
        deviceId,
        key,
        label: topic.label,
        weight: next,
        pinned: req.type === "add_interest" ? true : (prev?.pinned ?? false),
        hidden: prev?.hidden ?? false,
        updatedAt: nowIso,
      });
    }

    const catKey = `category:${event.category}`;
    const prevCat = byKey.get(catKey);
    const decayedCat = prevCat
      ? effectiveWeight(prevCat.weight, prevCat.updatedAt, prevCat.pinned, nowMs)
      : 0;
    const catDelta = baseDelta * CATEGORY_SHARE;
    const nextCat = clampWeight(decayedCat + catDelta);
    appliedCategories[event.category] = Number((nextCat - decayedCat).toFixed(4));

    toUpsert.push({
      deviceId,
      key: catKey,
      label: event.category,
      weight: nextCat,
      pinned: prevCat?.pinned ?? false,
      hidden: prevCat?.hidden ?? false,
      updatedAt: nowIso,
    });
  }

  if (toUpsert.length > 0) {
    await db.upsertInterests(toUpsert);
  }

  if (req.type === "save") {
    await db.saveEvent(deviceId, event.id, nowIso);
  } else if (req.type === "unsave") {
    await db.unsaveEvent(deviceId, event.id);
  } else if (req.type === "swipe_left") {
    await db.addHidden({
      deviceId,
      targetType: "event",
      targetId: event.id,
      createdAt: nowIso,
    });
  }

  const swipeId = `sw_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const swipeDoc: SwipeDoc = {
    id: swipeId,
    deviceId,
    eventId: event.id,
    type: req.type,
    appliedDeltas: { topics: appliedTopics, categories: appliedCategories },
    sessionId: req.sessionId,
    undoneAt: null,
    createdAt: nowIso,
  };
  await db.createSwipe(swipeDoc);

  // Check for 3rd swipe_left touching the same topic in this session
  let prompt: SignalResponse["prompt"];
  if (req.type === "swipe_left" && targetTopics.length > 0) {
    const sessionSwipes = await db.listSessionSwipes(deviceId, req.sessionId);
    const topicCounts = new Map<string, number>();
    for (const s of sessionSwipes) {
      if (s.type !== "swipe_left") continue;
      for (const slug of Object.keys(s.appliedDeltas.topics)) {
        topicCounts.set(slug, (topicCounts.get(slug) ?? 0) + 1);
      }
    }
    for (const topic of targetTopics) {
      const count = topicCounts.get(topic.slug) ?? 0;
      const existing = byKey.get(`topic:${topic.slug}`);
      if (count === SHOW_LESS_AFTER_LEFT_SWIPES && !existing?.hidden) {
        prompt = { kind: "show_less", topic: topic.label };
        break;
      }
    }
  }

  return {
    swipeId,
    applied: { topics: appliedTopics, categories: appliedCategories },
    ...(prompt ? { prompt } : {}),
  };
}

export async function undoSignal(
  db: DataStore,
  deviceId: string,
  swipeId: string,
  nowMs: number = Date.now(),
): Promise<boolean> {
  const swipe = await db.getSwipe(deviceId, swipeId);
  if (!swipe || swipe.undoneAt) return false;

  const nowIso = new Date(nowMs).toISOString();
  const existingInterests = await db.listInterests(deviceId);
  const byKey = new Map<string, InterestDoc>(existingInterests.map((i) => [i.key, i]));
  const toUpsert: InterestDoc[] = [];

  for (const [slug, delta] of Object.entries(swipe.appliedDeltas.topics)) {
    const key = `topic:${slug}`;
    const prev = byKey.get(key);
    if (!prev) continue;
    const decayed = effectiveWeight(prev.weight, prev.updatedAt, prev.pinned, nowMs);
    toUpsert.push({
      ...prev,
      weight: clampWeight(Number((decayed - delta).toFixed(4))),
      updatedAt: nowIso,
    });
  }

  for (const [cat, delta] of Object.entries(swipe.appliedDeltas.categories)) {
    const key = `category:${cat}`;
    const prev = byKey.get(key);
    if (!prev) continue;
    const decayed = effectiveWeight(prev.weight, prev.updatedAt, prev.pinned, nowMs);
    toUpsert.push({
      ...prev,
      weight: clampWeight(Number((decayed - delta).toFixed(4))),
      updatedAt: nowIso,
    });
  }

  if (toUpsert.length > 0) {
    await db.upsertInterests(toUpsert);
  }

  if (swipe.type === "swipe_left") {
    await db.removeHidden(deviceId, "event", swipe.eventId);
  } else if (swipe.type === "save") {
    await db.unsaveEvent(deviceId, swipe.eventId);
  }

  await db.markSwipeUndone(deviceId, swipeId, nowIso);
  return true;
}

export async function hideTopic(
  db: DataStore,
  deviceId: string,
  topicSlug: string,
  topicLabel: string,
  nowMs: number = Date.now(),
): Promise<void> {
  const nowIso = new Date(nowMs).toISOString();
  await db.upsertInterests([
    {
      deviceId,
      key: `topic:${topicSlug}`,
      label: topicLabel,
      weight: WEIGHT_MIN,
      pinned: false,
      hidden: true,
      updatedAt: nowIso,
    },
  ]);
  await db.addHidden({
    deviceId,
    targetType: "topic",
    targetId: topicSlug,
    createdAt: nowIso,
  });
}
