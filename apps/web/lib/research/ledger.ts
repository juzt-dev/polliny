import "server-only";
import { PROGRAM_ID } from "@polliny/chain";
import { PublicKey } from "@solana/web3.js";
import { fetchRewardVault, fetchStudy } from "@/lib/chain";
import { studyAddress, vaultAddress, vaultTokenAddress } from "@/lib/escrow";
import { shortAddr } from "@/lib/format";
import type { PublicLedger } from "@/lib/research/contract";
import {
  type SessionRow,
  featuredCampaign,
  listCampaignSessions,
  listRewards,
  publicTotals,
} from "@/lib/research/store";

/** Rows the landing shows; older rewards stay on the sponsor's report. */
const ROWS = 8;

/** Slots held by a completed interview or by a reservation that has not expired. */
export function slotsTaken(sessions: Pick<SessionRow, "status" | "expires_at">[], now: number): number {
  return sessions.filter(
    (s) =>
      s.status === "completed" ||
      ((s.status === "reserved" || s.status === "in_progress") && new Date(s.expires_at).getTime() > now),
  ).length;
}

/**
 * The public research ledger: the featured study's sponsor vault read from
 * devnet, its rewards (short wallet, amount, tx signatures) and totals across
 * studies. Everything here is either on chain already or a count.
 */
export async function buildPublicLedger(): Promise<PublicLedger> {
  const [campaign, totals] = await Promise.all([featuredCampaign(), publicTotals()]);
  const now = Date.now();
  let study: PublicLedger["study"] = null;
  if (campaign) {
    const [sessions, rewards, vault, budget] = await Promise.all([
      listCampaignSessions(campaign.id),
      listRewards(campaign.id),
      // Devnet down must not hide the payouts the database already knows about.
      fetchRewardVault(campaign.sponsorWallet).catch(() => null),
      fetchStudy(campaign.sponsorWallet, campaign.id).catch(() => null),
    ]);
    const sponsor = new PublicKey(campaign.sponsorWallet);
    const paid = rewards.filter((r) => r.status === "paid");
    study = {
      id: campaign.id,
      title: campaign.title,
      objective: campaign.objective,
      status: campaign.status,
      visibility: campaign.visibility,
      rewardUnits: campaign.rewardUnits,
      maxParticipants: campaign.maxParticipants,
      slotsLeft: Math.max(0, campaign.maxParticipants - slotsTaken(sessions, now)),
      completedInterviews: sessions.filter((s) => s.status === "completed").length,
      vaultAccount: vaultAddress(sponsor).toBase58(),
      vaultTokens: vaultTokenAddress(sponsor).toBase58(),
      vaultLockedUnits: vault?.lockedUnits ?? null,
      studyAccount: studyAddress(sponsor, campaign.id).toBase58(),
      studyReservedUnits: budget?.reservedUnits ?? null,
      paidCount: paid.length,
      paidUnits: paid.reduce((sum, r) => sum + BigInt(r.amount_units), 0n).toString(),
      rows: [...rewards]
        .reverse()
        .slice(0, ROWS)
        .map((r) => ({
          status: r.status,
          walletShort: shortAddr(r.wallet),
          amountUnits: BigInt(r.amount_units).toString(),
          lockTx: r.lock_tx,
          releaseTx: r.release_tx,
          createdAt: r.created_at,
        })),
    };
  }
  return {
    network: "devnet",
    programId: PROGRAM_ID.toBase58(),
    study,
    totals,
    serverNow: new Date(now).toISOString(),
  };
}
