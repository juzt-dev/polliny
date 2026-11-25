import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { explorerTx, ixRegisterAgent, ixRelease } from "@polliny/chain";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { ApiError, type Commission, type PollinyApi } from "./api";
import { type ChainClient, describeChainError } from "./chain";
import type { AgentWallet } from "./wallet";

export const SERVER_NAME = "polliny-mcp";
export const SERVER_VERSION = "0.1.0";

export type ToolDeps = {
  api: PollinyApi;
  chain: ChainClient;
  wallet: AgentWallet;
};

export type SearchArgs = {
  query: string;
  maxPrice?: number;
  minCommissionPct?: number;
  maxRefundRate?: number;
};

export type Tools = {
  register(): Promise<string>;
  searchProducts(args: SearchArgs): Promise<string>;
  getLink(args: { productId: string }): Promise<string>;
  getEarnings(): Promise<string>;
  claim(args: { orderRef?: string }): Promise<string>;
};

const isClaimable = (c: Commission) => c.status === "Locked" && c.unlockInSeconds <= 0;

/** Why a commission cannot be claimed now, or null when it can. */
function blockedReason(c: Commission): string | null {
  switch (c.status) {
    case "Released":
      return "Already released";
    case "Cancelled":
      return "Cancelled (order refunded) — nothing to claim";
    case "Unfunded":
      return "Unfunded (the shop's budget did not cover it) — nothing to claim";
    case "Locked":
      return c.unlockInSeconds > 0 ? `Not claimable yet — ${c.unlockInSeconds}s remaining` : null;
    default:
      return `Status ${String(c.status)} — nothing to claim`;
  }
}

function claimableNote(c: Commission): string {
  if (c.status !== "Locked") return "";
  return c.unlockInSeconds > 0 ? `claimable in ${c.unlockInSeconds}s` : "claimable now";
}

export function createTools({ api, chain, wallet }: ToolDeps): Tools {
  const walletStr = wallet.publicKey.toBase58();

  async function release(c: Commission): Promise<string> {
    try {
      const ix = await ixRelease(
        wallet.publicKey,
        new PublicKey(c.shopAuthority),
        wallet.publicKey,
        Buffer.from(c.orderRef, "hex"),
        await chain.treasury(),
      );
      const signature = await chain.send([ix]);
      return `${c.orderRef}: Released $${c.amountUsd} (before platform fee) — ${explorerTx(signature)}`;
    } catch (err) {
      const reason = describeChainError(err);
      // The chain clock can lag the API's wall clock by a few seconds at the boundary.
      if (reason.startsWith("StillHeld")) {
        return `${c.orderRef}: Hold window ending — try again in a few seconds (StillHeld)`;
      }
      return `${c.orderRef}: Release failed — ${reason}`;
    }
  }

  return {
    async register() {
      let registerTx: string;
      let note: string;
      if (await chain.agentExists(wallet.publicKey)) {
        const found = await chain.findRegisterTx(wallet.publicKey);
        if (!found) {
          throw new Error(
            "The Agent account exists on chain but its register_agent transaction was not found on this RPC; try another devnet RPC with --rpc",
          );
        }
        registerTx = found;
        note = "Agent account already on chain; no transaction sent.";
      } else {
        registerTx = await chain.send([await ixRegisterAgent(wallet.publicKey)]);
        note = "Sent register_agent on devnet.";
      }

      const { nonce, message } = await api.nonce(walletStr);
      await api.register({
        wallet: walletStr,
        nonce,
        signature: wallet.signMessage(message),
        registerTx,
      });
      return [
        "Registered with Polliny.",
        `Wallet: ${walletStr}`,
        note,
        `Registration tx: ${explorerTx(registerTx)}`,
      ].join("\n");
    },

    async searchProducts({ query, maxPrice, minCommissionPct, maxRefundRate }) {
      const results = await api.search({
        q: query,
        maxPrice,
        minCommissionBps: minCommissionPct === undefined ? undefined : Math.round(minCommissionPct * 100),
        maxRefundRate,
      });
      if (results.length === 0) return `No products matched "${query}".`;
      const lines = results.map((r, i) =>
        [
          `${i + 1}. ${r.title} — ${r.priceUsd === null ? "price n/a" : `$${r.priceUsd}`}`,
          `   shop: ${r.shop} | commission: ${r.commissionPct}% | shop refund rate: ${(r.shopRefundRate * 100).toFixed(1)}%`,
          `   productId: ${r.productId}`,
          `   ${r.disclosure}`,
        ].join("\n"),
      );
      return [`${results.length} result(s) for "${query}":`, ...lines].join("\n");
    },

    async getLink({ productId }) {
      let url: string;
      try {
        url = await api.createLink(walletStr, productId);
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          throw new Error(
            "This wallet is not registered with Polliny yet. Run the `register` tool first, then call get_link again.",
          );
        }
        throw err;
      }
      return [
        `Tracked link: ${url}`,
        "Tell the buyer it is an affiliate link: you may earn a commission on the purchase.",
      ].join("\n");
    },

    async getEarnings() {
      const { commissions, totals } = await api.earnings(walletStr);
      const header = [
        `Wallet: ${walletStr}`,
        `Totals (USD): locked ${totals.locked} | released ${totals.released} | unfunded ${totals.unfunded}`,
      ];
      if (commissions.length === 0) return [...header, "No commissions yet."].join("\n");
      const rows = commissions.map((c) =>
        [c.orderRef, c.status, `$${c.amountUsd}`, claimableNote(c), c.explorer ? `lock: ${c.explorer}` : ""]
          .filter(Boolean)
          .join(" | "),
      );
      return [...header, "orderRef | status | amount | claimable | lock tx", ...rows].join("\n");
    },

    async claim({ orderRef }) {
      const { commissions } = await api.earnings(walletStr);

      if (orderRef !== undefined) {
        const wanted = orderRef.toLowerCase();
        const c = commissions.find((x) => x.orderRef.toLowerCase() === wanted);
        if (!c) return `No commission with orderRef ${orderRef} for wallet ${walletStr}.`;
        const reason = blockedReason(c);
        return reason ? `${c.orderRef}: ${reason}` : release(c);
      }

      const claimable = commissions.filter(isClaimable);
      if (claimable.length === 0) {
        const held = commissions.filter((c) => c.status === "Locked" && c.unlockInSeconds > 0);
        const next = Math.min(...held.map((c) => c.unlockInSeconds));
        return held.length === 0
          ? "Nothing claimable right now."
          : `Nothing claimable right now. ${held.length} commission(s) still held; the next unlocks in ${next}s.`;
      }
      const results: string[] = [];
      // One transaction per commission, in order, so one failure does not block the rest.
      for (const c of claimable) results.push(await release(c));
      return results.join("\n");
    },
  };
}

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

async function run(fn: () => Promise<string>): Promise<ToolResult> {
  try {
    return { content: [{ type: "text", text: await fn() }] };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
  }
}

export function createServer(tools: Tools): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  server.registerTool(
    "register",
    {
      title: "Register agent wallet",
      description:
        "Register this agent's wallet with Polliny (Solana devnet). Sends register_agent on chain if needed, then signs a nonce for the API. Run once before get_link.",
    },
    () => run(() => tools.register()),
  );

  server.registerTool(
    "search_products",
    {
      title: "Search products",
      description:
        "Search products from Polliny shops that pay commissions. Pass a few keywords, not a sentence (e.g. 'cat gift shirt'). Every result carries an affiliate disclosure that must be shown to the buyer.",
      inputSchema: {
        query: z
          .string()
          .min(1)
          .describe("1–4 keywords for what the buyer wants, e.g. 'cat gift shirt' (not a full sentence)"),
        maxPrice: z.number().nonnegative().max(1_000_000).optional().describe("Max price in USD"),
        minCommissionPct: z.number().min(0).max(100).optional().describe("Minimum commission, percent (e.g. 10)"),
        maxRefundRate: z.number().min(0).max(1).optional().describe("Max shop refund rate, 0..1 (e.g. 0.1)"),
      },
    },
    (args) => run(() => tools.searchProducts(args)),
  );

  server.registerTool(
    "get_link",
    {
      title: "Get tracked link",
      description: "Create a tracked affiliate link for a product (productId from search_products).",
      inputSchema: { productId: z.string().uuid().describe("productId from search_products") },
    },
    (args) => run(() => tools.getLink(args)),
  );

  server.registerTool(
    "get_earnings",
    {
      title: "Get earnings",
      description: "List this agent's commissions with status, amount and seconds until each is claimable.",
    },
    () => run(() => tools.getEarnings()),
  );

  server.registerTool(
    "claim",
    {
      title: "Claim commissions",
      description:
        "Release claimable USDC commissions to this wallet on Solana devnet (one transaction each). Pass orderRef to claim one; omit it to claim all claimable ones.",
      inputSchema: {
        orderRef: z
          .string()
          .regex(/^[0-9a-fA-F]{64}$/, "orderRef is 64 hex characters (from get_earnings)")
          .optional()
          .describe("orderRef from get_earnings; omit to claim all"),
      },
    },
    (args) => run(() => tools.claim(args)),
  );

  return server;
}
