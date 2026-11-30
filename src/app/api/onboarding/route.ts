import { NextResponse } from "next/server";
import { z } from "zod";
import { ONBOARDING_CATEGORY_WEIGHT } from "@/shared/constants";
import { CATEGORIES } from "@/shared/types";
import { getDb } from "@/server/db";
import { badRequest, guardRequest } from "@/server/apiHelpers";

const OnboardingBodySchema = z.object({
  categories: z.array(z.enum(CATEGORIES as [string, ...string[]])).max(8),
  skipped: z.boolean().optional(),
});

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const db = getDb();
  const dev = await db.getOrCreateDevice(deviceId);
  return NextResponse.json(
    { onboarded: Boolean(dev.onboardedAt), onboardedAt: dev.onboardedAt },
    { headers: { "Cache-Control": "private, no-store" } },
  );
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

  const parsed = OnboardingBodySchema.safeParse(raw);
  if (!parsed.success) {
    return badRequest("Invalid onboarding payload");
  }

  const db = getDb();
  const nowIso = new Date().toISOString();

  if (!parsed.data.skipped && parsed.data.categories.length > 0) {
    await db.upsertInterests(
      parsed.data.categories.map((cat) => ({
        deviceId,
        key: `category:${cat}`,
        label: cat,
        weight: ONBOARDING_CATEGORY_WEIGHT,
        pinned: false,
        hidden: false,
        updatedAt: nowIso,
      })),
    );
  }

  await db.markDeviceOnboarded(deviceId, nowIso);

  return NextResponse.json(
    { ok: true, categories: parsed.data.categories },
    { status: 201, headers: { "Cache-Control": "private, no-store" } },
  );
}
