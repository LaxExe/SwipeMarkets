export const DEVICE_COOKIE_NAME = "sm_did";
export const DEVICE_COOKIE_MAX_AGE = 31536000; // 1 year

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getDeviceSecret(): string {
  const secret = process.env.DEVICE_SECRET?.trim();
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("DEVICE_SECRET must be set to at least 16 characters in production");
  }
  return "dev-fallback-secret-change-me-32-bytes";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function signDeviceId(deviceId: string, secret = getDeviceSecret()): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(deviceId));
  return toBase64Url(new Uint8Array(sig));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function createSignedDeviceCookieValue(
  deviceId: string = crypto.randomUUID(),
  secret?: string,
): Promise<{ deviceId: string; cookieValue: string }> {
  const sig = await signDeviceId(deviceId, secret);
  return { deviceId, cookieValue: `${deviceId}.${sig}` };
}

export async function verifyDeviceCookieValue(
  cookieValue: string | undefined | null,
  secret?: string,
): Promise<string | null> {
  if (!cookieValue) return null;
  const dot = cookieValue.indexOf(".");
  if (dot <= 0 || dot === cookieValue.length - 1) return null;
  const deviceId = cookieValue.slice(0, dot);
  const providedSig = cookieValue.slice(dot + 1);
  if (!UUID_RE.test(deviceId)) return null;

  const expectedSig = await signDeviceId(deviceId, secret);
  if (!constantTimeEqual(providedSig, expectedSig)) return null;
  return deviceId;
}

export async function getDeviceIdFromRequest(req: Request): Promise<string> {
  const headerId = req.headers.get("x-sm-device-id");
  if (headerId && UUID_RE.test(headerId)) return headerId;

  const cookieHeader = req.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === DEVICE_COOKIE_NAME) {
      const verified = await verifyDeviceCookieValue(decodeURIComponent(rest.join("=")));
      if (verified) return verified;
    }
  }
  return crypto.randomUUID();
}
