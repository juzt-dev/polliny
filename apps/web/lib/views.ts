/**
 * JSON shapes the shop routes send to the browser. Types only, so client
 * components can import them. USDC amounts are base-unit strings (6 decimals).
 */

export type CommissionStatusName = "Locked" | "Cancelled" | "Released" | "Unfunded";

export type OnchainShop = {
  commissionBps: number;
  holdSeconds: number;
  freeUnits: string;
  lockedUnits: string;
  ordersLocked: number;
  ordersCancelled: number;
  ordersUnfunded: number;
  amountReleasedUnits: string;
};

export type ProductView = {
  id: string;
  title: string;
  priceCents: number | null;
  imageUrl: string | null;
  active: boolean;
  /** Storefront page, when the product has a handle. */
  url: string | null;
};

export type CommissionView = {
  orderRef: string;
  agentWallet: string;
  status: CommissionStatusName;
  amountUnits: string;
  subtotalUnits: string;
  /** ISO time the hold window ends. */
  unlockAt: string | null;
  lockTx: string | null;
  cancelTx: string | null;
  releaseTx: string | null;
  createdAt: string;
};

export type ShopView = {
  authority: string;
  shopPda: string;
  vaultPda: string;
  programId: string;
  /** `Config.treasury`, needed to build `release`; null when the read failed. */
  treasury: string | null;
  /** Null until `create_shop` has run for this authority. */
  onchain: OnchainShop | null;
  /** Null until the Shopify store is connected. Secrets are never included. */
  shop: { shopDomain: string; buyerDiscountPct: number; credentialsSaved: boolean } | null;
  products: ProductView[];
  commissions: CommissionView[];
  /** Server clock (ISO) when the view was built. */
  serverNow: string;
};

/** The dashboard view adds the connected wallet's own balances. */
export type DashboardView = ShopView & {
  wallet: { lamports: number; usdcUnits: string } | null;
};
