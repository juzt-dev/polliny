import { utils } from "@anchor-lang/core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ed25519 } from "@noble/curves/ed25519";
import { PROGRAM_ID, agentPda, commissionPda, shopPda } from "@polliny/chain";
import { Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { type Mock, beforeEach, describe, expect, it, vi } from "vitest";
import { createApi } from "../src/api";
import type { ChainClient } from "../src/chain";
import { createServer, createTools } from "../src/tools";
import { createWallet } from "../src/wallet";

const API = "https://api.test";
const DISCLOSURE = "Affiliate link: the recommender may earn a commission.";
const SHOP_AUTHORITY = Keypair.generate().publicKey.toBase58();
const TREASURY = Keypair.generate().publicKey;
const REGISTER_SIG = "5".repeat(87);
const PRODUCT_ID = "0b6a3c2e-1d4f-4a5b-9c8d-7e6f5a4b3c2d";

type Call = { method: string; path: string; url: URL; body: unknown };
type Handler = (call: Call) => unknown;

/** A fetch stub routing `METHOD /path` to handlers; records every call. */
function fakeFetch(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const call: Call = {
      method,
      path: url.pathname,
      url,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const handler = routes[`${method} ${url.pathname}`];
    if (!handler) return Response.json({ error: "not found" }, { status: 404 });
    const result = handler(call);
    return result instanceof Response ? result : Response.json(result);
  });
  return { impl, calls };
}

type MockChain = { [K in keyof ChainClient]: Mock<ChainClient[K]> };

function fakeChain(overrides: Partial<ChainClient> = {}): MockChain {
  let n = 0;
  return {
    agentExists: vi.fn(async () => true),
    findRegisterTx: vi.fn(async () => REGISTER_SIG),
    treasury: vi.fn(async () => TREASURY),
    send: vi.fn(async (_ixs: TransactionInstruction[]) => `sig${++n}`),
    ...overrides,
  } as MockChain;
}

const ref = (byte: string) => byte.repeat(32);
const commission = (overrides: Record<string, unknown>) => ({
  orderRef: ref("ab"),
  status: "Locked",
  amountUsd: "3.00",
  unlockInSeconds: 0,
  explorer: "https://explorer.solana.com/tx/lockSig?cluster=devnet",
  shopAuthority: SHOP_AUTHORITY,
  ...overrides,
});

function setup(opts: { routes?: Record<string, Handler>; chain?: Partial<ChainClient>; commissions?: unknown[] } = {}) {
  const keypair = Keypair.generate();
  const wallet = createWallet(keypair);
  const walletStr = keypair.publicKey.toBase58();
  const { impl, calls } = fakeFetch({
    "GET /api/agents/nonce": () => ({ nonce: "n0nce", message: "Polliny registration: n0nce" }),
    "POST /api/agents/register": () => ({ ok: true }),
    "GET /api/products/search": () => ({
      results: [
        {
          productId: PRODUCT_ID,
          title: "Cat Shirt",
          priceUsd: "25.00",
          imageUrl: null,
          shop: "demo.myshopify.com",
          commissionPct: 12.5,
          shopRefundRate: 0.05,
          disclosure: DISCLOSURE,
        },
      ],
    }),
    "POST /api/links": () => ({ url: "https://polliny.xyz/r/Abc123XyZ0" }),
    [`GET /api/agents/${walletStr}/earnings`]: () => ({
      commissions: opts.commissions ?? [],
      totals: { locked: "0.00", released: "0.00", unfunded: "0.00" },
    }),
    ...opts.routes,
  });
  const chain = fakeChain(opts.chain);
  const api = createApi(API, impl);
  const tools = createTools({ api, chain, wallet });
  return { keypair, walletStr, wallet, calls, chain, tools };
}

/** The commission PDA a release instruction targets. */
function commissionOf(ix: TransactionInstruction): string {
  return ix.keys.map((k) => k.pubkey.toBase58()).find((k) =>
    [ref("01"), ref("05"), ref("ab")].some(
      (r) => commissionPda(shopPda(new PublicKey(SHOP_AUTHORITY)), Buffer.from(r, "hex")).toBase58() === k,
    ),
  )!;
}

describe("claim", () => {
  it("does not send a tx while the hold is running (Review Focus)", async () => {
    const { tools, chain } = setup({ commissions: [commission({ unlockInSeconds: 45 })] });
    const out = await tools.claim({ orderRef: ref("ab") });
    expect(out).toContain("Not claimable yet — 45s remaining");
    expect(chain.send).not.toHaveBeenCalled();
  });

  it("reports an already Released commission without a tx (Review Focus)", async () => {
    const { tools, chain } = setup({ commissions: [commission({ status: "Released" })] });
    const out = await tools.claim({ orderRef: ref("ab") });
    expect(out).toContain("Already released");
    expect(chain.send).not.toHaveBeenCalled();
  });

  it("reports Cancelled and Unfunded commissions without a tx", async () => {
    const { tools, chain } = setup({
      commissions: [
        commission({ orderRef: ref("01"), status: "Cancelled" }),
        commission({ orderRef: ref("02"), status: "Unfunded" }),
      ],
    });
    expect(await tools.claim({ orderRef: ref("01") })).toMatch(/Cancelled/);
    expect(await tools.claim({ orderRef: ref("02") })).toMatch(/Unfunded/);
    expect(chain.send).not.toHaveBeenCalled();
  });

  it("releases a claimable commission with the agent as payer and returns the Explorer link", async () => {
    const { tools, chain, keypair } = setup({ commissions: [commission({ orderRef: ref("ab") })] });
    const out = await tools.claim({ orderRef: ref("ab") });

    expect(chain.send).toHaveBeenCalledTimes(1);
    const [ixs] = chain.send.mock.calls[0]!;
    expect(ixs).toHaveLength(1);
    const ix = ixs[0]!;
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
    expect(ix.keys[0]).toMatchObject({ isSigner: true });
    expect(ix.keys[0]!.pubkey.equals(keypair.publicKey)).toBe(true);
    const keys = ix.keys.map((k) => k.pubkey.toBase58());
    expect(keys).toContain(TREASURY.toBase58());
    expect(keys).toContain(agentPda(keypair.publicKey).toBase58());
    expect(commissionOf(ix)).toBeDefined();
    expect(out).toContain("https://explorer.solana.com/tx/sig1?cluster=devnet");
  });

  it("with no orderRef claims only the claimable commissions, one tx each", async () => {
    const { tools, chain } = setup({
      commissions: [
        commission({ orderRef: ref("01") }),
        commission({ orderRef: ref("02"), unlockInSeconds: 45 }),
        commission({ orderRef: ref("03"), status: "Released" }),
        commission({ orderRef: ref("04"), status: "Cancelled" }),
        commission({ orderRef: ref("05") }),
      ],
    });
    const out = await tools.claim({});

    expect(chain.send).toHaveBeenCalledTimes(2);
    const targets = chain.send.mock.calls.map(([ixs]) => commissionOf(ixs[0]!));
    const shop = shopPda(new PublicKey(SHOP_AUTHORITY));
    expect(targets).toEqual([
      commissionPda(shop, Buffer.from(ref("01"), "hex")).toBase58(),
      commissionPda(shop, Buffer.from(ref("05"), "hex")).toBase58(),
    ]);
    expect(out).toContain("https://explorer.solana.com/tx/sig1?cluster=devnet");
    expect(out).toContain("https://explorer.solana.com/tx/sig2?cluster=devnet");
    expect(chain.treasury).toHaveBeenCalled();
  });

  it("says so when nothing is claimable", async () => {
    const { tools, chain } = setup({
      commissions: [commission({ unlockInSeconds: 120 }), commission({ orderRef: ref("03"), status: "Released" })],
    });
    const out = await tools.claim({});
    expect(out).toMatch(/Nothing claimable/);
    expect(out).toContain("120s");
    expect(chain.send).not.toHaveBeenCalled();
  });

  it("reports an on-chain StillHeld error as text instead of throwing", async () => {
    const stillHeld = Object.assign(new Error("Simulation failed: custom program error: 0x1775"), {
      logs: [
        "Program log: AnchorError occurred. Error Code: StillHeld. Error Number: 6005. Error Message: Commission is still in its hold period.",
      ],
    });
    const { tools } = setup({
      commissions: [commission({ orderRef: ref("01") }), commission({ orderRef: ref("05") })],
      chain: { send: vi.fn().mockRejectedValueOnce(stillHeld).mockResolvedValueOnce("sigOk") },
    });
    const out = await tools.claim({});
    expect(out).toMatch(/StillHeld/);
    expect(out).toContain(`${ref("01")}: Hold window ending — try again in a few seconds`);
    expect(out).toContain("https://explorer.solana.com/tx/sigOk?cluster=devnet");
  });

  it("explains StillHeld at the boundary when claiming one orderRef (chain clock lags)", async () => {
    const stillHeld = new Error('Transaction x failed: {"InstructionError":[0,{"Custom":6005}]}');
    const { tools } = setup({
      commissions: [commission({ orderRef: ref("01"), unlockInSeconds: 0 })],
      chain: { send: vi.fn().mockRejectedValueOnce(stillHeld) },
    });
    const out = await tools.claim({ orderRef: ref("01") });
    expect(out).toBe(`${ref("01")}: Hold window ending — try again in a few seconds (StillHeld)`);
  });

  it("reports an unknown orderRef", async () => {
    const { tools, chain } = setup({ commissions: [commission({})] });
    expect(await tools.claim({ orderRef: ref("ff") })).toMatch(/No commission/);
    expect(chain.send).not.toHaveBeenCalled();
  });
});

describe("search_products", () => {
  it("includes the disclosure string in the output", async () => {
    const { tools } = setup();
    const out = await tools.searchProducts({ query: "cat shirt" });
    expect(out).toContain(DISCLOSURE);
    expect(out).toContain("Cat Shirt");
    expect(out).toContain(PRODUCT_ID);
  });

  it("converts minCommissionPct to minCommissionBps and passes the other filters", async () => {
    const { tools, calls } = setup();
    await tools.searchProducts({ query: "cat shirt", minCommissionPct: 12.5, maxPrice: 25, maxRefundRate: 0.1 });
    const search = calls.find((c) => c.path === "/api/products/search")!;
    expect(search.url.searchParams.get("q")).toBe("cat shirt");
    expect(search.url.searchParams.get("minCommissionBps")).toBe("1250");
    expect(search.url.searchParams.get("maxPrice")).toBe("25.00");
    expect(search.url.searchParams.get("maxRefundRate")).toBe("0.1");
  });

  it("rounds fractional percentages to whole basis points", async () => {
    const { tools, calls } = setup();
    await tools.searchProducts({ query: "mug", minCommissionPct: 7.255 });
    const search = calls.find((c) => c.path === "/api/products/search")!;
    expect(search.url.searchParams.get("minCommissionBps")).toBe("726");
    expect(search.url.searchParams.has("maxPrice")).toBe(false);
  });
});

describe("register", () => {
  it("skips the on-chain tx when the Agent PDA exists", async () => {
    const { tools, chain, calls, walletStr } = setup();
    const out = await tools.register();
    expect(chain.send).not.toHaveBeenCalled();
    expect(chain.findRegisterTx).toHaveBeenCalled();
    const post = calls.find((c) => c.method === "POST" && c.path === "/api/agents/register")!;
    expect(post.body).toMatchObject({ wallet: walletStr, nonce: "n0nce", registerTx: REGISTER_SIG });
    expect(out).toContain(walletStr);
    expect(out).toContain(`https://explorer.solana.com/tx/${REGISTER_SIG}?cluster=devnet`);
  });

  it("sends register_agent when the Agent PDA is missing, then POSTs a signed nonce", async () => {
    const { tools, chain, calls, keypair, walletStr } = setup({
      chain: { agentExists: vi.fn(async () => false) },
    });
    const out = await tools.register();

    expect(chain.send).toHaveBeenCalledTimes(1);
    const ix = chain.send.mock.calls[0]![0][0]!;
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
    expect(ix.keys.map((k) => k.pubkey.toBase58())).toContain(agentPda(keypair.publicKey).toBase58());
    expect(chain.findRegisterTx).not.toHaveBeenCalled();

    const order = calls.map((c) => `${c.method} ${c.path}`);
    expect(order).toEqual(["GET /api/agents/nonce", "POST /api/agents/register"]);
    expect(calls[0]!.url.searchParams.get("wallet")).toBe(walletStr);
    const body = calls[1]!.body as Record<string, string>;
    expect(body).toMatchObject({ wallet: walletStr, nonce: "n0nce", registerTx: "sig1" });
    const signature = utils.bytes.bs58.decode(body.signature!);
    expect(
      ed25519.verify(signature, new TextEncoder().encode("Polliny registration: n0nce"), keypair.publicKey.toBytes()),
    ).toBe(true);
    expect(out).toContain("https://explorer.solana.com/tx/sig1?cluster=devnet");
  });

  it("names the API URL when it cannot be reached", async () => {
    const keypair = Keypair.generate();
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const tools = createTools({ api: createApi(API, down), chain: fakeChain(), wallet: createWallet(keypair) });
    await expect(tools.getEarnings()).rejects.toThrow(`Cannot reach the Polliny API at ${API} (fetch failed)`);
  });

  it("surfaces an API rejection as an error", async () => {
    const { tools } = setup({
      routes: { "POST /api/agents/register": () => Response.json({ error: "invalid signature" }, { status: 401 }) },
    });
    await expect(tools.register()).rejects.toThrow(/401.*invalid signature/);
  });
});

describe("get_link and get_earnings", () => {
  it("returns the tracked URL", async () => {
    const { tools, calls, walletStr } = setup();
    const out = await tools.getLink({ productId: PRODUCT_ID });
    expect(out).toContain("https://polliny.xyz/r/Abc123XyZ0");
    expect(calls[0]!.body).toEqual({ wallet: walletStr, productId: PRODUCT_ID });
  });

  it("tells the agent to run the register tool when the API answers 403", async () => {
    const { tools } = setup({
      routes: {
        "POST /api/links": () => Response.json({ error: "agent not registered" }, { status: 403 }),
      },
    });
    await expect(tools.getLink({ productId: PRODUCT_ID })).rejects.toThrow(
      "This wallet is not registered with Polliny yet. Run the `register` tool first, then call get_link again.",
    );
  });

  it("lists commissions with status and seconds until claimable", async () => {
    const { tools } = setup({
      commissions: [
        commission({ orderRef: ref("01"), unlockInSeconds: 45 }),
        commission({ orderRef: ref("02") }),
        commission({ orderRef: ref("03"), status: "Released", amountUsd: "1.25" }),
      ],
    });
    const out = await tools.getEarnings();
    expect(out).toContain(ref("01"));
    expect(out).toMatch(/Locked.*claimable in 45s/);
    expect(out).toMatch(/Locked.*claimable now/);
    expect(out).toContain("Released");
    expect(out).toContain("1.25");
  });
});

describe("secret key", () => {
  let keypair: Keypair;
  const outputs: string[] = [];

  beforeEach(async () => {
    outputs.length = 0;
    const ctx = setup({ chain: { agentExists: vi.fn(async () => false) }, commissions: [commission({})] });
    keypair = ctx.keypair;
    outputs.push(
      await ctx.tools.register(),
      await ctx.tools.searchProducts({ query: "cat" }),
      await ctx.tools.getLink({ productId: PRODUCT_ID }),
      await ctx.tools.getEarnings(),
      await ctx.tools.claim({}),
    );
  });

  it("never appears in any tool output", () => {
    const secret = keypair.secretKey;
    const forms = [
      utils.bytes.bs58.encode(secret),
      Buffer.from(secret).toString("hex"),
      Buffer.from(secret).toString("base64"),
      JSON.stringify(Array.from(secret)),
      Array.from(secret).join(","),
      utils.bytes.bs58.encode(secret.slice(0, 32)),
    ];
    expect(outputs[0]).toContain(keypair.publicKey.toBase58());
    for (const out of outputs) {
      for (const form of forms) expect(out).not.toContain(form);
    }
  });
});

describe("MCP server", () => {
  async function connect(ctx: ReturnType<typeof setup>) {
    const server = createServer(ctx.tools);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0.0.0" });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    return client;
  }

  it("exposes the five tools", async () => {
    const client = await connect(setup());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ["claim", "get_earnings", "get_link", "register", "search_products"],
    );
  });

  it("asks for 1–4 keywords in the search query", async () => {
    const client = await connect(setup());
    const { tools } = await client.listTools();
    const search = tools.find((t) => t.name === "search_products")!;
    const query = (search.inputSchema.properties as Record<string, { description?: string }>).query!;
    expect(query.description).toMatch(/1–4 keywords/);
    expect(search.description).toMatch(/keywords/);
  });

  it("returns text content, and errors as isError text", async () => {
    const ctx = setup({
      routes: { "POST /api/links": () => Response.json({ error: "product not found" }, { status: 404 }) },
    });
    const client = await connect(ctx);

    const search = await client.callTool({ name: "search_products", arguments: { query: "cat", minCommissionPct: 10 } });
    expect(search.isError).toBeFalsy();
    expect((search.content as { type: string; text: string }[])[0]).toMatchObject({ type: "text" });
    expect((search.content as { text: string }[])[0]!.text).toContain(DISCLOSURE);
    expect(ctx.calls.at(-1)!.url.searchParams.get("minCommissionBps")).toBe("1000");

    const link = await client.callTool({ name: "get_link", arguments: { productId: PRODUCT_ID } });
    expect(link.isError).toBe(true);
    expect((link.content as { text: string }[])[0]!.text).toMatch(/404.*product not found/);
  });
});
