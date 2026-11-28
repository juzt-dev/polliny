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

