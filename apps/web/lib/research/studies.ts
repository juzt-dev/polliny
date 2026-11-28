import type { Campaign, RewardStatus, SessionState, StudyStats } from "@/lib/research/contract";

/** What the budget column says about a study, in USDC units. */
export type BudgetLeft =
  | { kind: "draft"; needUnits: bigint | null }
  | { kind: "live"; leftUnits: bigint; grossUnits: bigint }
  | { kind: "closed"; leftUnits: bigint };

/**
 * A draft needs its gross budget minus what its study account already holds (reserved before
 * Publish) and what the vault's free balance covers (unknown without a vault reading). A live
 * or closed study has its gross budget minus what rewards took from it.
 */
export function budgetLeft(
  campaign: Campaign,
  stats: StudyStats,
  vaultFreeUnits: string | null,
  heldUnits = "0",
): BudgetLeft {
  const gross = BigInt(campaign.grossBudgetUnits);
  if (campaign.status === "draft") {
    if (vaultFreeUnits === null) return { kind: "draft", needUnits: null };
    const need = gross - BigInt(heldUnits) - BigInt(vaultFreeUnits);
    return { kind: "draft", needUnits: need > 0n ? need : 0n };
  }
  const left = gross - BigInt(stats.spentGrossUnits);
  const leftUnits = left > 0n ? left : 0n;
  return campaign.status === "live" ? { kind: "live", leftUnits, grossUnits: gross } : { kind: "closed", leftUnits };
}

export type SessionActivity = {
  campaign_id: string;
  status: SessionState;
  reserved_at: string;
  expires_at: string;
  completed_at: string | null;
};

export type RewardActivity = {
  campaign_id: string;
  status: RewardStatus;
  amount_units: number | string;
  gross_units: number | string;
  created_at: string;
};

const latest = (a: string | null, b: string | null): string | null =>
  !a ? b : !b ? a : Date.parse(b) > Date.parse(a) ? b : a;

/** Rolls sessions and rewards up into one StudyStats per campaign id (every id gets an entry). */
export function summarizeStudies(
  campaignIds: string[],
  sessions: SessionActivity[],
  rewards: RewardActivity[],
  now: number,
): Record<string, StudyStats> {
  const acc: Record<string, { s: StudyStats; paid: bigint; spent: bigint }> = {};
  for (const id of campaignIds) {
    acc[id] = {
      s: { completed: 0, running: 0, paidCount: 0, paidUnits: "0", spentGrossUnits: "0", lastActivityAt: null },
      paid: 0n,
      spent: 0n,
    };
  }
  for (const row of sessions) {
    const a = acc[row.campaign_id];
    if (!a) continue;
    if (row.status === "completed") a.s.completed += 1;
    if ((row.status === "reserved" || row.status === "in_progress") && Date.parse(row.expires_at) > now) {
      a.s.running += 1;
    }
    a.s.lastActivityAt = latest(latest(a.s.lastActivityAt, row.reserved_at), row.completed_at);
  }
  for (const row of rewards) {
    const a = acc[row.campaign_id];
    if (!a) continue;
    if (row.status !== "failed") a.spent += BigInt(row.gross_units);
    if (row.status === "paid") {
      a.s.paidCount += 1;
      a.paid += BigInt(row.amount_units);
    }
    a.s.lastActivityAt = latest(a.s.lastActivityAt, row.created_at);
  }
  return Object.fromEntries(
    Object.entries(acc).map(([id, a]) => [
      id,
      { ...a.s, paidUnits: a.paid.toString(), spentGrossUnits: a.spent.toString() },
    ]),
  );
}
