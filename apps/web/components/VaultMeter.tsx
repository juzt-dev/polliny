import { Addr } from "@/components/Addr";
import { holdWords, pct, usdc } from "@/lib/format";
import type { ShopView } from "@/lib/views";

/**
 * The shop's on-chain vault: free balance (can fund new commissions or be
 * withdrawn) against locked balance (reserved for commissions in their hold).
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
    <section className="vault" aria-labelledby="vault-title">
      <div className="wrap">
        <div className="vault-head">
          <h2 id="vault-title">{title}</h2>
          {chain && (
            <p className="vault-terms">
              <span>
                Commission <strong>{pct(chain.commissionBps)}</strong>
              </span>
              <span>
                Hold window <strong>{holdWords(chain.holdSeconds)}</strong>
              </span>
            </p>
          )}
        </div>

        {chain ? (
          <>
            <div className="vault-figures">
              <div>
                <p className="figure-label">
                  <span className="swatch swatch-free" aria-hidden />
                  Free to pay new commissions
                </p>
                <p className="figure-value" data-testid="free-balance">
                  {usdc(free)}
                  <small>USDC</small>
                </p>
              </div>
              <div className="figure-locked">
                <p className="figure-label">
                  <span className="swatch swatch-locked" aria-hidden />
                  Locked for orders in their hold window
                </p>
                <p className="figure-value" data-testid="locked-balance">
                  {usdc(locked)}
                  <small>USDC</small>
                </p>
              </div>
            </div>
            <div
              className="meter"
              role="img"
              aria-label={`${usdc(free)} USDC free, ${usdc(locked)} USDC locked`}
            >
              <span className="meter-free" style={{ flexGrow: freeGrow }} />
              <span className="meter-locked" style={{ flexGrow: lockedGrow }} />
            </div>
          </>
        ) : (
          <p className="vault-empty">
            This wallet has no shop on chain yet. Creating one sets the commission rate and hold
            window, and opens a USDC vault the program controls.
          </p>
        )}

        <p className="vault-addrs">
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
      </div>
    </section>
  );
}
