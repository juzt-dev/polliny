import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyWebhookHmac } from "@/lib/shopify/hmac";

const secret = "shpss_test_secret";
const body = JSON.stringify({ id: 123, total_price: "19.99" });
const sign = (b: string, s = secret) =>
  createHmac("sha256", s).update(b, "utf8").digest("base64");

describe("verifyWebhookHmac", () => {
  it("accepts a valid signature", () => {
    expect(verifyWebhookHmac(body, sign(body), secret)).toBe(true);
  });

  it("rejects a signature made with another secret", () => {
    expect(verifyWebhookHmac(body, sign(body, "other"), secret)).toBe(false);
  });

  it("rejects a tampered body", () => {
    const header = sign(body);
    expect(verifyWebhookHmac(body.replace("19.99", "0.01"), header, secret)).toBe(
      false,
    );
  });

  it("returns false (does not throw) on an empty header", () => {
    expect(verifyWebhookHmac(body, "", secret)).toBe(false);
  });

  it("returns false (does not throw) on a length mismatch", () => {
    expect(verifyWebhookHmac(body, "abc", secret)).toBe(false);
    expect(verifyWebhookHmac(body, sign(body) + "AAAA", secret)).toBe(false);
  });

  it("returns false when the secret is empty", () => {
    expect(verifyWebhookHmac(body, sign(body, ""), "")).toBe(false);
  });
});
