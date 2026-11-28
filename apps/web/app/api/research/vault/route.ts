import { fetchRewardVault, fetchStudy, fetchVaultMoves, fetchWalletBalances } from "@/lib/chain";
import { internalError } from "@/lib/http";
import type { VaultView } from "@/lib/research/contract";
import { type PaidReward, type StudyOnChain, vaultEvents, vaultStudies } from "@/lib/research/funds";
import { noStore } from "@/lib/research/routes";
import { listCampaigns, listPaidRewards } from "@/lib/research/store";
import { requireSponsorSession } from "@/lib/session";

/** How many vault transactions the activity list reads from the chain. */
const ACTIVITY_LIMIT = 25;

/**
 * `GET /api/research/vault` → VaultView: the signed-in sponsor's vault balances,
 * money per study and recent vault activity. Chain reads that fail come back
 * as null so the page can say which part is missing.
 */
export async function GET(request: Request): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  try {
    const campaigns = await listCampaigns(auth.sponsor);
    const [rows, chain, wallet, moves] = await Promise.all([
      listPaidRewards(campaigns.map((c) => c.id)),
      Promise.all([
        fetchRewardVault(auth.sponsor),
        // Drafts too: the funding wizard reserves a draft's budget in its study account before Publish.
        Promise.all(campaigns.map((c) => fetchStudy(auth.sponsor, c.id))),
      ]).catch((err: unknown) => {
        console.warn("[research/vault] chain read failed", err);
        return null;
      }),
      fetchWalletBalances(auth.sponsor).catch(() => null),
      fetchVaultMoves(auth.sponsor, ACTIVITY_LIMIT).catch((err: unknown) => {
        console.warn("[research/vault] activity read failed", err);
        return null;
      }),
    ]);

    const paid: PaidReward[] = rows.map((r) => ({
      campaignId: r.campaign_id,
      amountUnits: BigInt(r.amount_units).toString(),
      grossUnits: BigInt(r.gross_units).toString(),
      releaseTx: r.release_tx,
    }));
    let onChain: Map<string, StudyOnChain> | null = null;
    let vault: VaultView["vault"] = null;
    if (chain) {
      const [v, studies] = chain;
      onChain = new Map(
        campaigns.map((c, i) => {
          const s = studies[i];
          return [c.id, s ? { leftUnits: s.reservedUnits, closed: s.closed } : null];
        }),
      );
      const reserved = studies.reduce((sum, s) => (s && !s.closed ? sum + BigInt(s.reservedUnits) : sum), 0n);
      vault = {
        exists: v !== null,
        freeUnits: v?.freeUnits ?? "0",
        lockedUnits: v?.lockedUnits ?? "0",
        reservedUnits: reserved.toString(),
      };
    }

    const body: VaultView = {
      vault,
      wallet,
      paid: {
        units: paid.reduce((s, p) => s + BigInt(p.amountUnits), 0n).toString(),
        feeUnits: paid.reduce((s, p) => s + BigInt(p.grossUnits) - BigInt(p.amountUnits), 0n).toString(),
        count: paid.length,
      },
      studies: vaultStudies(campaigns, paid, onChain, vault?.freeUnits ?? null),
      activity: moves ? vaultEvents(moves, paid, campaigns) : null,
    };
    return Response.json(body, { headers: noStore });
  } catch (err) {
    return internalError("research/vault", err);
  }
}
