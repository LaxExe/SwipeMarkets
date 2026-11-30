import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, guardRequest, notFound } from "@/server/apiHelpers";

const PatchBodySchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  include: z.array(z.string().trim().min(2).max(40)).min(1).max(10).optional(),
  exclude: z.array(z.string().trim().min(2).max(40)).max(10).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const { id } = await context.params;
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }
  const parsed = PatchBodySchema.safeParse(raw);
  if (!parsed.success) return badRequest("Invalid custom feed update");

  const db = getDb();
  const existing = await db.getCustomFeed(deviceId, id);
  if (!existing) return notFound("Feed not found");

  const updated = {
    ...existing,
    name: parsed.data.name ?? existing.name,
    include: parsed.data.include ?? existing.include,
    exclude: parsed.data.exclude ?? existing.exclude,
    updatedAt: new Date().toISOString(),
  };
  await db.upsertCustomFeed(updated);

  return NextResponse.json({
    feed: {
      id: updated.id,
      name: updated.name,
      include: updated.include,
      exclude: updated.exclude,
    },
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const { id } = await context.params;
  await getDb().deleteCustomFeed(deviceId, id);
  return NextResponse.json({ ok: true });
}
