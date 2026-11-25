import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verify a Shopify webhook signature: base64(HMAC-SHA256(rawBody, secret)).
 * Compares in constant time; returns false (never throws) on a missing
 * header, empty secret, or length mismatch.
 */
export function verifyWebhookHmac(
  rawBody: string,
  hmacHeader: string,
  secret: string,
): boolean {
  if (!hmacHeader || !secret) return false;
  const expected = Buffer.from(
    createHmac("sha256", secret).update(rawBody, "utf8").digest("base64"),
    "utf8",
  );
  const received = Buffer.from(hmacHeader, "utf8");
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}
