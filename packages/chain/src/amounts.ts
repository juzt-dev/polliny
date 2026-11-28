/** USDC has 6 decimals. */
export const USDC_DECIMALS = 6;
const UNIT = 10n ** BigInt(USDC_DECIMALS);

/** Parses a decimal USD string ("12.34") into USDC base units (12_340_000n). */
export function toUnits(usd: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(usd.trim());
  if (!match) throw new Error(`Invalid USD amount: "${usd}" (max ${USDC_DECIMALS} decimals)`);
  const whole = match[1] ?? "0";
  const fraction = (match[2] ?? "").padEnd(USDC_DECIMALS, "0");
  return BigInt(whole) * UNIT + BigInt(fraction);
}

/** Formats USDC base units as a decimal string without trailing zeros. */
export function fromUnits(units: bigint): string {
  if (units < 0n) throw new RangeError("units must not be negative");
  const whole = units / UNIT;
  const fraction = (units % UNIT).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
