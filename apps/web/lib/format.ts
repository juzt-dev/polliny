/** Display helpers safe for server and client bundles (no chain imports). */

const USDC_DECIMALS = 6;

/** USDC base units ("15000000") → "15.00"; keeps up to 6 decimals when needed. */
export function usdc(units: string | number | bigint): string {
  const value = BigInt(units);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 10n ** BigInt(USDC_DECIMALS);
  const fraction = (abs % 10n ** BigInt(USDC_DECIMALS))
    .toString()
    .padStart(USDC_DECIMALS, "0")
    .replace(/0+$/, "")
    .padEnd(2, "0");
  return `${negative ? "-" : ""}${whole.toLocaleString("en-US")}.${fraction}`;
}

/** Cents → "$24.00". */
export function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * USDC base units an agent earns on one sale: the commission rate applies to the price after the
 * buyer's agent-code discount. Cents → USDC units (×10_000), minus the discount, times bps / 10_000.
 */
export function agentEarnUnits(priceCents: number, commissionBps: number, buyerDiscountPct: number): bigint {
  return (BigInt(priceCents) * 10_000n * BigInt(100 - buyerDiscountPct) * BigInt(commissionBps)) / 1_000_000n;
}

/** Basis points → "15%" / "12.5%". */
export function pct(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

/** "5owz…pfit". */
export function shortAddr(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

export function explorerAddress(address: string): string {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`;
}

export function explorerTx(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

/** Seconds → "1:05" / "12s". */
export function clock(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Hold window in words: 120 → "2 minutes", 86400 → "1 day". */
export function holdWords(seconds: number): string {
  const units: [number, string][] = [
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
  ];
  for (const [size, name] of units) {
    if (seconds >= size && seconds % size === 0) {
      const n = seconds / size;
      return `${n} ${name}${n === 1 ? "" : "s"}`;
    }
  }
  return `${seconds} seconds`;
}
