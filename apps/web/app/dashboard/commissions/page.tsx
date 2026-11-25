"use client";

import { useEffect } from "react";
import { CommissionList } from "@/components/CommissionList";
import { Reputation } from "@/components/Reputation";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { shopTx } from "@/lib/client/chain";
import { useShop } from "@/lib/client/shop";
import { useWallet } from "@/lib/client/wallet";
import { usdc } from "@/lib/format";

const REFRESH_MS = 10_000;

export default function CommissionsPage() {
  const { view, refresh } = useShop();
  const wallet = useWallet();
  const { status, run, busy } = useTxRunner(refresh);

  // New orders arrive by webhook; keep the list current while the page is open.
  const signedIn = view !== null;
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh, signedIn]);

  if (!view) return null;
  const treasury = view.treasury;

  return (
    <div className="wrap">
      <h1>Commissions</h1>
      <p className="lede">
        Every order an agent brought in. A refund inside the hold window returns the commission to
        your vault; after it, anyone can release the payout to the agent.
      </p>

      <section className="panel" aria-labelledby="rep-title">
        <h2 id="rep-title">Track record</h2>
        <Reputation chain={view.onchain} />
      </section>

      <section className="panel" aria-labelledby="list-title">
        <h2 id="list-title">Orders</h2>
        <TxNotice status={status} />
        <div style={{ marginTop: 12 }}>
          <CommissionList
            commissions={view.commissions}
            holdSeconds={view.onchain?.holdSeconds ?? 0}
            emptyText="No agent sales yet. They appear here as soon as Shopify reports a paid order with an agent's code."
            action={(c, left) =>
              c.status === "Locked" && left === 0 && treasury ? (
                <button
                  type="button"
                  className="btn btn-pollen btn-small"
                  disabled={busy}
                  onClick={() =>
                    run(
                      "Approve in your wallet, then wait for devnet to confirm…",
                      `Released the ${usdc(c.amountUnits)} USDC commission: the agent's wallet got it minus the 2% platform fee.`,
                      () =>
                        shopTx.release(wallet, {
                          shopAuthority: view.authority,
                          agentWallet: c.agentWallet,
                          orderRef: c.orderRef,
                          treasury,
                        }),
                    )
                  }
                >
                  Release
                </button>
              ) : null
            }
          />
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>
          Release is open to anyone once the hold window ends; your wallet pays the network fee.
          Agents usually claim their own payouts.
        </p>
      </section>
    </div>
  );
}
