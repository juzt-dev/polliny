import { Addr } from "@/components/Addr";
import { Stat } from "@/components/ui";
import { holdWords, pct, usdc } from "@/lib/format";
import type { ShopView } from "@/lib/views";

/**
 * The shop's on-chain vault: free balance (can fund new commissions or be
 * withdrawn) against locked balance (reserved for commissions in their hold).
 * Sits inside the page's `pl-wrap`; it carries no wrapper of its own.
 */
export function VaultMeter({ view, title = "Shop vault on Solana" }: { view: ShopView; title?: string }) {
  const chain = view.onchain;
  const free = chain ? BigInt(chain.freeUnits) : 0n;
  const locked = chain ? BigInt(chain.lockedUnits) : 0n;
  const total = free + locked;
  // flex-grow weights; a zero total shows an empty track.
  const freeGrow = total > 0n ? Number((free * 1000n) / total) : 0;
  const lockedGrow = total > 0n ? 1000 - freeGrow : 0;

  return (
    <section className="pl-card pl-well pl-vault" aria-labelledby="vault-title">
      <div className="pl-well__top">
        <h2 id="vault-title" className="t-small muted">
          {title}
        </h2>
        {chain && (
          <p className="pl-vault__terms t-small muted">
            <span>
              Commission <strong className="num">{pct(chain.commissionBps)}</strong>
            </span>
            <span>
              Hold window <strong className="num">{holdWords(chain.holdSeconds)}</strong>
            </span>
          </p>
        )}
      </div>

      {chain ? (
        <>
          <dl className="pl-vault__figs">
            <Stat
              label={
                <>
                  <i className="pl-dot pl-dot--free" aria-hidden /> Free to pay new commissions
                </>
              }
              value={<span data-testid="free-balance">{usdc(free)}</span>}
              unit="USDC"
            />
            <Stat
              label={
                <>
                  <i className="pl-dot pl-dot--locked" aria-hidden /> Locked for orders in their hold window
                </>
              }
              value={<span data-testid="locked-balance">{usdc(locked)}</span>}
              unit="USDC"
              tone="pollen-text"
            />
          </dl>
          <div
            className="pl-meter"
            role="img"
            aria-label={`${usdc(free)} USDC free, ${usdc(locked)} USDC locked`}
          >
            <span style={{ flexGrow: freeGrow }} />
            <span style={{ flexGrow: lockedGrow, minWidth: locked > 0n ? 8 : 0 }} />
          </div>
        </>
      ) : (
        <p className="t-body muted">
          This wallet has no shop on chain yet. Creating one sets the commission rate and hold
          window, and opens a USDC vault the program controls.
        </p>
      )}

      <p className="pl-vault__addrs t-caption muted">
        <span>
          Shop account <Addr address={view.shopPda} />
        </span>
        <span>
          Vault <Addr address={view.vaultPda} />
        </span>
        <span>
          Program <Addr address={view.programId} />
        </span>
        <span>
          Owner wallet <Addr address={view.authority} />
        </span>
      </p>
    </section>
  );
}
