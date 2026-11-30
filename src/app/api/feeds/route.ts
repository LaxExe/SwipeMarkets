import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { CustomFeedView } from "@/shared/types";
import { getDb } from "@/server/db";
import { badRequest, guardRequest } from "@/server/apiHelpers";

const FeedBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  include: z.array(z.string().trim().min(2).max(40)).min(1).max(10),
  exclude: z.array(z.string().trim().min(2).max(40)).max(10).default([]),
});

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const docs = await getDb().listCustomFeeds(deviceId);
  const feeds: CustomFeedView[] = docs.map((f) => ({
    id: f.id,
    name: f.name,
    include: f.include,
    exclude: f.exclude,
  }));
  return NextResponse.json({ feeds }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }
  const parsed = FeedBodySchema.safeParse(raw);
  if (!parsed.success) return badRequest("Invalid custom feed payload");

  const db = getDb();
  const existing = await db.listCustomFeeds(deviceId);
  const nowIso = new Date().toISOString();
  const id = `cf_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;

  await db.upsertCustomFeed({
    id,
    deviceId,
    name: parsed.data.name,
    include: parsed.data.include,
    exclude: parsed.data.exclude,
    position: existing.length,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const feed: CustomFeedView = {
    id,
    name: parsed.data.name,
    include: parsed.data.include,
    exclude: parsed.data.exclude,
  };
  return NextResponse.json({ feed }, { status: 201 });
}
