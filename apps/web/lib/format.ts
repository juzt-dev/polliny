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

/**
 * USDC base units to cents, for tables and sentences: "up" for an amount someone must pay (never
 * short), "down" for what is left (never more than there is), "near" for a total shown as context.
 * "near" keeps every digit of an amount under half a cent, which would otherwise read as 0.00.
 */
export function usdc2(units: string | number | bigint, mode: "up" | "down" | "near" = "near"): string {
  const value = BigInt(units);
  const cent = 10_000n;
  if (mode === "near" && value !== 0n && value * 2n < cent && value * 2n > -cent) return usdc(value);
  const rest = ((value % cent) + cent) % cent;
  let cents = (value - rest) / cent;
  if (rest > 0n && (mode === "up" || (mode === "near" && rest * 2n >= cent))) cents += 1n;
  return usdc(cents * cent);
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

/** "just now", "4 min ago", "3 h ago", "yesterday", "5 days ago", then "Nov 21" (UTC). */
export function ago(iso: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

