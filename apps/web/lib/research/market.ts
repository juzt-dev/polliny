import { type ProgramScan, activityFor, checkEligibility } from "@/lib/research/analytics";
import {
  type Campaign,
  type EligibilityRules,
  MAX_SCAN_LIMIT,
  type MarketMatch,
  type MarketStudy,
} from "@/lib/research/contract";

/**
 * Study market, pure part: card shaping and scoring one wallet scan against
 * many studies. No server, database or env access; the loader lives elsewhere.
 */

/**
 * Fills the program-name placeholder that an older or hand-edited draft can still carry
 * in its title or objective, so participants never see `{{protocol_name}}`.
 */
export function withProgramName(text: string, label: string): string {
  return text.replaceAll("{{protocol_name}}", label);
}

/** True when the study takes any wallet, so no history scan is needed. */
export function isAnyWallet(e: EligibilityRules): boolean {
  return e.minInteractions <= 0 && e.minInactiveDays <= 0;
}

/** The eligibility rule in plain words, for the market card. */
export function ruleText(e: EligibilityRules): string {
  const label = e.programLabel;
  const n = e.minInteractions;
  const d = e.minInactiveDays;
  if (isAnyWallet(e)) return "Open to any wallet";
  const used = `Used ${label} at least ${n} ${n === 1 ? "time" : "times"}`;
  const days = `${d} ${d === 1 ? "day" : "days"}`;
  if (n > 0 && d > 0) return `${used}, not in the last ${days}`;
  if (n > 0) return used;
  return `Has not used ${label} in the last ${days}`;
}

export function toMarketStudy(c: Campaign, slotsLeft: number): MarketStudy {
  return {
    id: c.id,
    title: withProgramName(c.title, c.eligibility.programLabel),
    programLabel: c.eligibility.programLabel,
    rewardUnits: c.rewardUnits,
    minutes: Math.max(1, Math.ceil(c.completion.minDurationSecs / 60)),
    rule: ruleText(c.eligibility),
    anyWallet: isAnyWallet(c.eligibility),
    slotsLeft,
    maxParticipants: c.maxParticipants,
  };
}

/**
 * What one wallet scan must cover for these studies (the largest limit; each study
 * is then scored over its own newest `scanLimit`); null when every study takes any wallet.
 */
export function scanPlan(studies: Campaign[]): { programIds: string[]; scanLimit: number } | null {
  const programIds = new Set<string>();
  let scanLimit = 0;
  for (const s of studies) {
    if (isAnyWallet(s.eligibility)) continue;
    for (const id of s.eligibility.programIds) programIds.add(id);
    scanLimit = Math.max(scanLimit, s.eligibility.scanLimit);
  }
  if (programIds.size === 0) return null;
  return { programIds: [...programIds], scanLimit: Math.min(scanLimit, MAX_SCAN_LIMIT) };
}

/**
 * Score one wallet against many studies. `scan` is null when nothing needed
 * scanning; a study that needs one is then reported as unreadable, never as eligible.
 */
export function scoreMarket(scan: ProgramScan | null, studies: Campaign[], now: number): MarketMatch {
  const fallback: ProgramScan = {
    wallet: "",
    scannedTxs: 0,
    oldestScannedAt: null,
    historyComplete: false,
    sigs: [],
    perProgram: {},
    error: "wallet was not scanned",
  };
  const results: MarketMatch["results"] = {};
  for (const s of studies) {
    const e = s.eligibility;
    results[s.id] = isAnyWallet(e)
      ? { eligible: true, reasons: [] }
      : checkEligibility(activityFor(scan ?? fallback, e.programIds, now, Math.min(e.scanLimit, MAX_SCAN_LIMIT)), e);
  }
  return {
    results,
    scannedTxs: scan?.scannedTxs ?? 0,
    ...(scan?.error === undefined ? {} : { error: scan.error }),
  };
}
