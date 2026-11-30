import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, guardRequest, notFound } from "@/server/apiHelpers";

const TermsBodySchema = z.object({
  terms: z.array(z.string().trim().min(2).max(50)).min(1).max(4),
});

export async function PUT(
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

  const parsed = TermsBodySchema.safeParse(raw);
  if (!parsed.success) {
    return badRequest("Provide 1 to 4 search terms (2-50 characters each)");
  }

  const db = getDb();
  const event = (await db.getEventById(id)) ?? (await db.getEventBySlug(id));
  if (!event) return notFound("Event not found");

  await db.setSearchTermOverride({
    deviceId,
    eventId: event.id,
    terms: parsed.data.terms,
    updatedAt: new Date().toISOString(),
  });

  return NextResponse.json(
    { ok: true, terms: parsed.data.terms },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
