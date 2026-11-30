import { NextResponse, type NextRequest } from "next/server";
import {
  createSignedDeviceCookieValue,
  DEVICE_COOKIE_MAX_AGE,
  DEVICE_COOKIE_NAME,
  verifyDeviceCookieValue,
} from "./server/device";

export async function middleware(request: NextRequest) {
  const existingCookie = request.cookies.get(DEVICE_COOKIE_NAME)?.value;
  const verifiedId = await verifyDeviceCookieValue(existingCookie);

  const requestHeaders = new Headers(request.headers);

  if (verifiedId) {
    requestHeaders.set("x-sm-device-id", verifiedId);
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const { deviceId, cookieValue } = await createSignedDeviceCookieValue();
  requestHeaders.set("x-sm-device-id", deviceId);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.cookies.set({
    name: DEVICE_COOKIE_NAME,
    value: cookieValue,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DEVICE_COOKIE_MAX_AGE,
  });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)"],
};
