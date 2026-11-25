/* eslint-disable @next/next/no-img-element -- Shopify CDN images of any host; no optimizer config needed */
import { dollars, usdc } from "@/lib/format";
import type { ProductView } from "@/lib/views";

/**
 * Active products with what an agent earns on one sale: the commission rate
 * applies to the price after the buyer's agent-code discount.
 */
export function ProductTiles({
  products,
  commissionBps,
  buyerDiscountPct,
}: {
  products: ProductView[];
  commissionBps: number | null;
  buyerDiscountPct: number;
}) {
  if (products.length === 0) {
    return <p className="muted">No products are offered to agents yet.</p>;
  }
  return (
    <ul className="tiles">
      {products.map((p) => {
        // cents → USDC units (×10_000), minus the discount, times bps / 10_000.
        const earn =
          p.priceCents !== null && commissionBps !== null
            ? usdc(
                (BigInt(p.priceCents) * 10_000n * BigInt(100 - buyerDiscountPct) * BigInt(commissionBps)) /
                  1_000_000n,
              )
            : null;
        const body = (
          <>
            <div className="tile-img">
              {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy" /> : null}
            </div>
            <h3>{p.title}</h3>
            <p className="tile-meta">
              <span>{p.priceCents !== null ? dollars(p.priceCents) : "No price"}</span>
              {earn && <span className="tile-earn">Agent earns {earn} USDC</span>}
            </p>
          </>
        );
        return (
          <li className="tile" key={p.id}>
            {p.url ? (
              <a href={p.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>
                {body}
              </a>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
