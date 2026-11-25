import { fromUnits } from "@polliny/chain";

/** USDC base units (6 decimals) as a USD string with at least 2 decimals: 3_000_000 → "3.00". */
export function usdFromUnits(units: bigint | number): string {
  const [whole, fraction = ""] = fromUnits(BigInt(units)).split(".");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}

/** Cents as a USD string: 4500 → "45.00". */
export function usdFromCents(cents: number): string {
  return usdFromUnits(BigInt(cents) * 10_000n);
}

/** A non-negative USD amount with at most 2 decimals ("45", "45.5") as cents, else null. */
export function centsFromUsd(value: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}
