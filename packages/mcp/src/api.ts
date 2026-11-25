/** Client for the Polliny agent HTTP API (`apps/web/app/api`). */

export type CommissionStatus = "Locked" | "Released" | "Cancelled" | "Unfunded";

export type Commission = {
  /** 32-byte order reference, hex. */
  orderRef: string;
  status: CommissionStatus;
  amountUsd: string;
  unlockInSeconds: number;
  /** Explorer link of the lock transaction. */
  explorer: string | null;
  /** The shop's authority (base58); seeds the Shop and Commission PDAs. */
  shopAuthority: string;
};

export type Earnings = {
  commissions: Commission[];
  totals: { locked: string; released: string; unfunded: string };
};

export type SearchResult = {
  productId: string;
  title: string;
  priceUsd: string | null;
  imageUrl: string | null;
  shop: string;
  commissionPct: number;
  shopRefundRate: number;
  disclosure: string;
};

export type SearchQuery = {
  q: string;
  /** USD. */
  maxPrice?: number;
  minCommissionBps?: number;
  maxRefundRate?: number;
  limit?: number;
};

export type RegisterBody = {
  wallet: string;
  nonce: string;
  signature: string;
  registerTx: string;
};

export type PollinyApi = {
  nonce(wallet: string): Promise<{ nonce: string; message: string }>;
  register(body: RegisterBody): Promise<void>;
  search(query: SearchQuery): Promise<SearchResult[]>;
  createLink(wallet: string, productId: string): Promise<string>;
  earnings(wallet: string): Promise<Earnings>;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`Polliny API ${status}: ${message}`);
    this.name = "ApiError";
  }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export function createApi(baseUrl: string, fetchImpl: Fetch = fetch): PollinyApi {
  const base = baseUrl.replace(/\/+$/, "");

  async function call<T>(path: string, init?: { method: "POST"; body: unknown }): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method: init?.method ?? "GET",
        headers: init ? { "content-type": "application/json" } : undefined,
        body: init ? JSON.stringify(init.body) : undefined,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(`Cannot reach the Polliny API at ${base} (${reason})`);
    }
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (!res.ok) {
      const reason = typeof body?.error === "string" ? body.error : res.statusText || "request failed";
      throw new ApiError(res.status, reason);
    }
    if (body === null) throw new ApiError(res.status, "response was not JSON");
    return body as T;
  }

  return {
    nonce: (wallet) =>
      call(`/api/agents/nonce?${new URLSearchParams({ wallet })}`),

    async register(body) {
      await call("/api/agents/register", { method: "POST", body });
    },

    async search({ q, maxPrice, minCommissionBps, maxRefundRate, limit }) {
      const params = new URLSearchParams({ q });
      if (maxPrice !== undefined) params.set("maxPrice", maxPrice.toFixed(2));
      if (minCommissionBps !== undefined) params.set("minCommissionBps", String(minCommissionBps));
      if (maxRefundRate !== undefined) params.set("maxRefundRate", String(maxRefundRate));
      if (limit !== undefined) params.set("limit", String(limit));
      const { results } = await call<{ results: SearchResult[] }>(`/api/products/search?${params}`);
      return results;
    },

    async createLink(wallet, productId) {
      const { url } = await call<{ url: string }>("/api/links", {
        method: "POST",
        body: { wallet, productId },
      });
      return url;
    },

    earnings: (wallet) => call(`/api/agents/${encodeURIComponent(wallet)}/earnings`),
  };
}
