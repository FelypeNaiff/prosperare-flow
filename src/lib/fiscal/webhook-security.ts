import { createHmac, timingSafeEqual } from "node:crypto";

export function signContoraWebhook(timestamp: string, rawBody: string, secret: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export function verifyContoraWebhook(timestamp: string, rawBody: string, signature: string, secret: string, now = Date.now()) {
  const age = Math.abs(now - Date.parse(timestamp));
  if (!Number.isFinite(age) || age > 5 * 60_000 || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = signContoraWebhook(timestamp, rawBody, secret);
  return timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"));
}
