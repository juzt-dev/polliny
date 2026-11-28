/**
 * The sponsor's vault as the Funds page shows it. Pure and safe for client bundles.
 *
 * On chain, reserving (the funding wizard's step before Publish) moves a study's
 * budget from the vault's free balance into the study; each interview that passes moves one reward from the study
 * to the vault's locked balance; the payout sends it out. So the USDC in the
 * vault is free + locked + what open studies still hold.
 */
import type { Campaign, VaultEvent, VaultStudy } from "./contract";

/** A change of the vault's token account in one transaction (USDC base units, signed). */
export type TokenMove = { signature: string; at: string | null; delta: bigint };

/** A reward paid from the vault, as the database recorded it. */
export type PaidReward = { campaignId: string; amountUnits: string; grossUnits: string; releaseTx: string | null };

/**
 * Turns token moves into deposits, withdrawals and payouts (a payout is a
 * move whose signature is a recorded reward release), and adds one "reserve"
 * event per published study. Newest first; events without a time go last.
 */
export function vaultEvents(moves: TokenMove[], paid: PaidReward[], campaigns: Campaign[]): VaultEvent[] {
  const byRelease = new Map(paid.filter((p) => p.releaseTx).map((p) => [p.releaseTx, p]));
  const events: VaultEvent[] = [];
  for (const m of moves) {
    if (m.delta === 0n) continue;
    const units = (m.delta < 0n ? -m.delta : m.delta).toString();
    const reward = byRelease.get(m.signature);
    if (m.delta > 0n) {
      events.push({ kind: "deposit", units, feeUnits: null, campaignId: null, signature: m.signature, at: m.at });
    } else if (reward) {
      events.push({
        kind: "payout",
        units,
        feeUnits: (BigInt(reward.grossUnits) - BigInt(reward.amountUnits)).toString(),
        campaignId: reward.campaignId,
        signature: m.signature,
        at: m.at,
      });
    } else {
      events.push({ kind: "withdraw", units, feeUnits: null, campaignId: null, signature: m.signature, at: m.at });
    }
  }
  for (const c of campaigns) {
    if (c.status === "draft" || !c.publishedAt) continue;
    events.push({
      kind: "reserve",
      units: c.grossBudgetUnits,
      feeUnits: null,
      campaignId: c.id,
      signature: null,
      at: c.publishedAt,
    });
  }
  return events.sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
}

/** On-chain state of one study, or null when the study account does not exist (or could not be read). */
export type StudyOnChain = { leftUnits: string; closed: boolean } | null;

/** One row per study: what it reserved, paid and still holds; a draft's missing deposit. */
export function vaultStudies(
  campaigns: Campaign[],
  paid: PaidReward[],
  onChain: Map<string, StudyOnChain> | null,
  freeUnits: string | null,
): VaultStudy[] {
  const paidBy = new Map<string, bigint>();
  for (const p of paid) paidBy.set(p.campaignId, (paidBy.get(p.campaignId) ?? 0n) + BigInt(p.amountUnits));
  return campaigns.map((c) => {
    const chain = onChain?.get(c.id) ?? null;
    const draft = c.status === "draft";
    let needUnits: string | null = null;
    if (draft && freeUnits !== null) {
      // A draft the funding wizard already reserved holds part or all of its budget in its study account.
      const held = chain && !chain.closed ? BigInt(chain.leftUnits) : 0n;
      const need = BigInt(c.grossBudgetUnits) - held - BigInt(freeUnits);
      needUnits = (need > 0n ? need : 0n).toString();
    }
    return {
      id: c.id,
      title: c.title,
      status: c.status,
      budgetUnits: draft ? null : c.grossBudgetUnits,
      paidUnits: (paidBy.get(c.id) ?? 0n).toString(),
      leftUnits: draft ? null : chain ? (chain.closed ? "0" : chain.leftUnits) : null,
      closedOnChain: draft || !chain ? null : chain.closed,
      needUnits,
    };
  });
}

/** Total USDC in the vault and its three parts. */
export function vaultTotal(v: { freeUnits: string; lockedUnits: string; reservedUnits: string }): bigint {
  return BigInt(v.freeUnits) + BigInt(v.lockedUnits) + BigInt(v.reservedUnits);
}
