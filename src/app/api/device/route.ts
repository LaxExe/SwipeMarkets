import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import {
  createSignedDeviceCookieValue,
  DEVICE_COOKIE_MAX_AGE,
  DEVICE_COOKIE_NAME,
} from "@/server/device";
import { guardRequest } from "@/server/apiHelpers";

export async function DELETE(request: Request) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  await getDb().deleteAllDeviceData(deviceId);
  const fresh = await createSignedDeviceCookieValue();

  const res = NextResponse.json({ ok: true, cleared: true });
  res.cookies.set({
    name: DEVICE_COOKIE_NAME,
    value: fresh.cookieValue,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DEVICE_COOKIE_MAX_AGE,
  });
  return res;
}
