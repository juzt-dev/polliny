import "server-only";
import { fetchCommissionStatus, findLatestCommissionTx } from "@/lib/chain";
import type { CommissionStatus } from "@/lib/shopify/events";
import { saveCommissionChainState } from "@/lib/shopStore";

/** The commission row fields the chain refresh reads and updates. */
export type ChainBackedCommission = {
  order_ref: string;
  status: CommissionStatus;
  unlock_ts: string | null;
  release_tx: string | null;
};

/**
 * Rows whose stored state can lag the chain: Locked past unlock time (the
 * agent or the dashboard may have released it), or Released without its tx.
 */
function needsRefresh(row: ChainBackedCommission, now: number): boolean {
  if (row.status === "Released") return !row.release_tx;
  return row.status === "Locked" && !!row.unlock_ts && new Date(row.unlock_ts).getTime() <= now;
}

/**
 * Reads the Commission account back and saves a changed status, with the
 * release tx once Released (the newest tx on the PDA, a bounded lookup). The
 * agent earnings API and the dashboard/demo view share this, so whichever runs
 * first records the release tx. Keeps the stored row when the chain read fails.
 */
export async function refreshCommissionFromChain<T extends ChainBackedCommission>(
  shopAuthority: string,
  row: T,
  now: number,
): Promise<T> {
  if (!needsRefresh(row, now)) return row;
  try {
    const status = await fetchCommissionStatus(shopAuthority, row.order_ref);
    if (!status) return row;
    const releaseTx =
      status === "Released" && !row.release_tx
        ? await findLatestCommissionTx(shopAuthority, row.order_ref)
        : null;
    if (status === row.status && !releaseTx) return row;
    await saveCommissionChainState(row.order_ref, status, releaseTx);
    return { ...row, status, release_tx: releaseTx ?? row.release_tx };
  } catch (err) {
    console.error(`[commissions] could not refresh ${row.order_ref}`, err);
    return row;
  }
}
