import { explorerTx } from "@polliny/chain";
import { listAgentCommissions } from "@/lib/agentStore";
import { parseWallet } from "@/lib/chain";
import { refreshCommissionFromChain } from "@/lib/commissionRefresh";
import { internalError, jsonError } from "@/lib/http";
import { usdFromUnits } from "@/lib/usd";

/**
 * Devnet's on-chain clock can lag the wall clock by a few seconds, so a
 * release right at `unlock_ts` may still fail with StillHeld. A Locked row
 * reads as claimable only this long after its unlock time.
 */
const CLAIM_MARGIN_MS = 2_000;

/**
 * `GET /api/agents/{wallet}/earnings` → the agent's commissions and USD totals
 * by status (Cancelled rows are listed but not totalled). Each commission
 * carries its shop's authority (base58) so the agent can derive the PDAs to
 * release it on chain.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ wallet: string }> },
): Promise<Response> {
  const wallet = parseWallet((await params).wallet)?.toBase58();
  if (!wallet) return jsonError(400, "invalid wallet");

  try {
    const now = Date.now();
    const rows = await Promise.all(
      (await listAgentCommissions(wallet)).map((row) =>
        refreshCommissionFromChain(row.shop_authority, row, now),
      ),
    );

    const totals = { locked: 0n, released: 0n, unfunded: 0n };
    const commissions = rows.map((row) => {
      const units = BigInt(row.amount_units);
      if (row.status === "Locked") totals.locked += units;
      else if (row.status === "Released") totals.released += units;
      else if (row.status === "Unfunded") totals.unfunded += units;

      const unlockMs = row.unlock_ts ? new Date(row.unlock_ts).getTime() : now;
      return {
        orderRef: row.order_ref,
        status: row.status,
        amountUsd: usdFromUnits(units),
        unlockInSeconds:
          row.status === "Locked"
            ? Math.max(0, Math.ceil((unlockMs + CLAIM_MARGIN_MS - now) / 1000))
            : 0,
        explorer: row.lock_tx ? explorerTx(row.lock_tx) : null,
        shopAuthority: row.shop_authority,
      };
    });

    return Response.json({
      commissions,
      totals: {
        locked: usdFromUnits(totals.locked),
        released: usdFromUnits(totals.released),
        unfunded: usdFromUnits(totals.unfunded),
      },
    });
  } catch (err) {
    return internalError("agents/earnings", err);
  }
}
