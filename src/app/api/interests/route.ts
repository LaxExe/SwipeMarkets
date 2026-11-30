import { NextResponse } from "next/server";
import { z } from "zod";
import { WEIGHT_MAX, WEIGHT_MIN } from "@/shared/constants";
import type { InterestView } from "@/shared/types";
import { getDb } from "@/server/db";
import { badRequest, guardRequest } from "@/server/apiHelpers";
import { clampWeight, effectiveWeight } from "@/server/ranking/weights";
import { hideTopic } from "@/server/ranking/signals";

const PutInterestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert"),
    key: z.string().min(3).max(120),
    label: z.string().min(1).max(100),
    weight: z.number().min(WEIGHT_MIN).max(WEIGHT_MAX),
    pinned: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("pin"),
    key: z.string().min(3).max(120),
    pinned: z.boolean(),
  }),
  z.object({
    action: z.literal("remove"),
    key: z.string().min(3).max(120),
  }),
  z.object({
    action: z.literal("hide_topic"),
    slug: z.string().min(1).max(80),
    label: z.string().min(1).max(100),
  }),
  z.object({
    action: z.literal("unhide_topic"),
    slug: z.string().min(1).max(80),
  }),
]);

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const db = getDb();
  const nowMs = Date.now();
  const docs = await db.listInterests(deviceId);

  const interests: InterestView[] = docs
    .map((d) => ({
      key: d.key,
      label: d.label,
      weight: Number(effectiveWeight(d.weight, d.updatedAt, d.pinned, nowMs).toFixed(2)),
      pinned: d.pinned,
      hidden: d.hidden,
    }))
    .filter((i) => i.pinned || i.hidden || Math.abs(i.weight) >= 0.1)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.weight - a.weight);

  return NextResponse.json(
    { interests },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const parsed = PutInterestSchema.safeParse(raw);
  if (!parsed.success) {
    return badRequest("Invalid interest update payload");
  }

  const db = getDb();
  const nowIso = new Date().toISOString();
  const data = parsed.data;

  if (data.action === "upsert") {
    await db.upsertInterests([
      {
        deviceId,
        key: data.key,
        label: data.label,
        weight: clampWeight(data.weight),
        pinned: data.pinned ?? false,
        hidden: false,
        updatedAt: nowIso,
      },
    ]);
  } else if (data.action === "pin") {
    const existing = (await db.listInterests(deviceId)).find((i) => i.key === data.key);
    if (existing) {
      const decayed = effectiveWeight(existing.weight, existing.updatedAt, existing.pinned);
      await db.upsertInterests([
        { ...existing, weight: decayed, pinned: data.pinned, updatedAt: nowIso },
      ]);
    }
  } else if (data.action === "remove") {
    await db.deleteInterest(deviceId, data.key);
  } else if (data.action === "hide_topic") {
    await hideTopic(db, deviceId, data.slug, data.label);
  } else if (data.action === "unhide_topic") {
    await db.removeHidden(deviceId, "topic", data.slug);
    await db.deleteInterest(deviceId, `topic:${data.slug}`);
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
}
