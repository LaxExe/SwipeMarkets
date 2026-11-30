import { describe, expect, it } from "vitest";
import { createSignedDeviceCookieValue, verifyDeviceCookieValue } from "@/server/device";

describe("device cookie signing", () => {
  const secret = "test-secret-key-at-least-32-characters-long";

  it("signs and verifies a valid UUID v4 cookie", async () => {
    const { deviceId, cookieValue } = await createSignedDeviceCookieValue(undefined, secret);
    const verified = await verifyDeviceCookieValue(cookieValue, secret);
    expect(verified).toBe(deviceId);
  });

  it("rejects a tampered signature", async () => {
    const { cookieValue } = await createSignedDeviceCookieValue(undefined, secret);
    const tampered = cookieValue.slice(0, -1) + (cookieValue.endsWith("a") ? "b" : "a");
    expect(await verifyDeviceCookieValue(tampered, secret)).toBeNull();
  });

  it("rejects a tampered device id", async () => {
    const { cookieValue } = await createSignedDeviceCookieValue(undefined, secret);
    const [, sig] = cookieValue.split(".");
    const forged = `${crypto.randomUUID()}.${sig}`;
    expect(await verifyDeviceCookieValue(forged, secret)).toBeNull();
  });

  it("rejects empty or malformed values", async () => {
    expect(await verifyDeviceCookieValue("", secret)).toBeNull();
    expect(await verifyDeviceCookieValue("not-a-uuid.sig", secret)).toBeNull();
  });
});
