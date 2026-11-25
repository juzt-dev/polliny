import { sha256 } from "@noble/hashes/sha256";

/** 32-byte order reference: SHA-256 of "{shopDomain}:{orderId}". */
export function orderRef(shopDomain: string, orderId: string | number): Uint8Array {
  return sha256(new TextEncoder().encode(`${shopDomain}:${orderId}`));
}
