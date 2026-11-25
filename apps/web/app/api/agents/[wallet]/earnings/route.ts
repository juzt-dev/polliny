import { explorerTx } from "@polliny/chain";
import {
  type AgentCommission,
  listAgentCommissions,
  updateCommissionStatus,
} from "@/lib/agentStore";
import { fetchCommissionStatus, parseWallet } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { usdFromUnits } from "@/lib/usd";

/**
 * A Locked row past its unlock time may have been released on chain by the
 * agent; read the account and save a changed status. Keeps the stored status
 * when the chain read fails.
 */
async function refreshStatus(row: AgentCommission, now: number): Promise<AgentCommission> {
  if (row.status !== "Locked" || !row.unlock_ts) return row;
  if (new Date(row.unlock_ts).getTime() > now) return row;
  try {
    const status = await fetchCommissionStatus(row.shop_authority, row.order_ref);
    if (!status || status === row.status) return row;
    await updateCommissionStatus(row.order_ref, status);
    return { ...row, status };
  } catch (err) {
    console.error(`[earnings] could not refresh ${row.order_ref}`, err);
    return row;
  }
}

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
      (await listAgentCommissions(wallet)).map((row) => refreshStatus(row, now)),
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
          row.status === "Locked" ? Math.max(0, Math.ceil((unlockMs - now) / 1000)) : 0,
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
