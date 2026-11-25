import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { orderRef } from "../src/orderRef";

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("orderRef", () => {
  it("is the SHA-256 of '{domain}:{id}'", () => {
    const expected = createHash("sha256").update("demo.myshopify.com:1001").digest("hex");
    expect(hex(orderRef("demo.myshopify.com", 1001))).toBe(expected);
  });

  it("returns 32 bytes", () => {
    expect(orderRef("demo.myshopify.com", 1001)).toHaveLength(32);
  });

  it("is stable for string and number ids", () => {
    expect(hex(orderRef("demo.myshopify.com", "1001"))).toBe(hex(orderRef("demo.myshopify.com", 1001)));
  });

  it("differs per shop domain and per order id", () => {
    const base = hex(orderRef("demo.myshopify.com", 1001));
    expect(hex(orderRef("other.myshopify.com", 1001))).not.toBe(base);
    expect(hex(orderRef("demo.myshopify.com", 1002))).not.toBe(base);
  });
});
