"use client";

import { useEffect } from "react";
import { CommissionList } from "@/components/CommissionList";
import { Reputation } from "@/components/Reputation";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { Button, SectionHead } from "@/components/ui";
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
    <div className="pl-wrap">
      <SectionHead
        id="commissions-title"
        as="h1"
        title="Commissions"
        lead="Every order an agent brought in. A refund inside the hold window returns the commission to your vault; after it, anyone can release the payout to the agent."
      />

      <section className="pl-block" aria-labelledby="rep-title">
        <h2 id="rep-title" className="t-small muted">
          Track record
        </h2>
        <div className="dash-commissions__body">
          <Reputation chain={view.onchain} />
        </div>
      </section>

      <section className="pl-block" aria-labelledby="list-title">
        <h2 id="list-title" className="t-small muted">
          Orders
        </h2>
        <div className="dash-commissions__body">
          <TxNotice status={status} />
          <CommissionList
            commissions={view.commissions}
            holdSeconds={view.onchain?.holdSeconds ?? 0}
            emptyText="No agent sales yet. They appear here as soon as Shopify reports a paid order with an agent's code."
            action={(c, left) =>
              c.status === "Locked" && left === 0 && treasury ? (
                <Button
                  size="xs"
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
                </Button>
              ) : null
            }
          />
          <p className="t-small muted">
            Release is open to anyone once the hold window ends; your wallet pays the network fee.
            Agents usually claim their own payouts.
          </p>
        </div>
      </section>
    </div>
  );
}
