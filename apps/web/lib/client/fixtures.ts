import { exampleView } from "@/app/demo/example";
import type { DashboardView, ProductView } from "@/lib/views";

/**
 * Signed-in dashboard data for the development preview at /dev/dashboard, so every page can be
 * checked without a wallet, devnet or the database. The values are chosen to stress the layout:
 * a long shop domain and product title (must wrap at 375 px), products without images, disabled
 * products, and an empty shop. Addresses are placeholders; their Explorer links go nowhere.
 */

const ADDRESSES = {
  authority: "Fx7Rexampleexampleexampleexampleexample4dWp",
  shopPda: "Shp2exampleexampleexampleexampleexampleK9qA",
  vaultPda: "Vt8mexampleexampleexampleexampleexampleZ3cE",
  programId: "PLnyexampleexampleexampleexampleexample7hRs",
  treasury: "Trs5exampleexampleexampleexampleexampleW2nB",
} as const;

const SHOP_DOMAIN = "aurora-and-ash-handmade-ceramics-studio.myshopify.com";
const IMAGES = ["/landing/1fb66be68e0cf057f6aac34eed052f08.jpg", "/landing/214e39a9fecb32906db20fcb3b4102d0.jpg"];
const WALLET = { lamports: 2_000_000_000, usdcUnits: "125000000" };

function product(
  id: number,
  title: string,
  priceCents: number | null,
  opts: { image?: boolean; active?: boolean; handle?: string | null } = {},
): ProductView {
  const { image = true, active = true, handle = title.toLowerCase().replace(/[^a-z0-9]+/g, "-") } = opts;
  return {
    id: `gid://shopify/Product/${8_100_000_000 + id}`,
    title,
    priceCents,
    imageUrl: image ? IMAGES[id % IMAGES.length] : null,
    active,
    url: handle ? `https://${SHOP_DOMAIN}/products/${handle}` : null,
  };
}

const PRODUCTS: ProductView[] = [
  product(1, "Hand-thrown stoneware mug with speckled oatmeal glaze, 350 ml, dishwasher safe", 3800),
  product(2, "Ash glaze serving bowl", 6400),
  product(3, "Porcelain bud vase, set of three", 4200, { image: false }),
  product(4, "Charcoal dinner plate", 3200, { active: false }),
  product(5, "Gift card", null, { image: false, handle: null }),
  product(6, "Moon jar, large", 18_000, { active: false }),
  product(7, "Pour-over coffee dripper", 4600),
  product(8, "Seconds: espresso cup, small chip on the foot", 1400, { active: false }),
];

export function dashboardFixture(state: "full" | "new", nowMs: number): DashboardView {
  const base = { ...exampleView(nowMs), ...ADDRESSES, wallet: WALLET };
  if (state === "new") {
    return { ...base, onchain: null, shop: null, products: [], commissions: [] };
  }
  return {
    ...base,
    shop: { shopDomain: SHOP_DOMAIN, buyerDiscountPct: 10, credentialsSaved: true },
    products: PRODUCTS,
  };
}
