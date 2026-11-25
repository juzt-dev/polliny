import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for the few PostgREST builder calls agentStore makes.
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};

function query(table: string) {
  let op: "select" | "insert" | "upsert" | "delete" = "select";
  let payload: Row | undefined;
  let returning = false;
  let single = false;
  let order: { col: string; ascending: boolean } | undefined;
  let range: [number, number] | undefined;
  const filters: ((r: Row) => boolean)[] = [];

  const run = () => {
    const rows = (tables[table] ??= []);
    if (op === "insert" || op === "upsert") {
      rows.push({ ...payload });
      return { data: null, error: null };
    }
    let matched = rows.filter((r) => filters.every((f) => f(r)));
    if (op === "delete") {
      tables[table] = rows.filter((r) => !matched.includes(r));
      return { data: returning ? matched : null, error: null };
    }
    if (order) {
      const { col, ascending } = order;
      matched = [...matched].sort(
        (a, b) => String(a[col]).localeCompare(String(b[col])) * (ascending ? 1 : -1),
      );
    }
    if (range) matched = matched.slice(range[0], range[1] + 1);
    return { data: single ? (matched[0] ?? null) : matched, error: null };
  };

  const builder = {
    select: () => {
      if (op !== "select") returning = true;
      return builder;
    },
    insert: (v: Row) => ((op = "insert"), (payload = v), builder),
    upsert: (v: Row) => ((op = "upsert"), (payload = v), builder),
    delete: () => ((op = "delete"), builder),
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), builder),
    lt: (c: string, v: string) => (filters.push((r) => String(r[c]) < v), builder),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), builder),
    order: (col: string, opts: { ascending: boolean }) => (
      (order = { col, ascending: opts.ascending }), builder
    ),
    range: (from: number, to: number) => ((range = [from, to]), builder),
    maybeSingle: () => ((single = true), builder),
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(run()).then(resolve, reject),
  };
  return builder;
}

vi.mock("@/lib/db", () => ({ getDb: () => ({ from: query }) }));
vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  agentAccountExists: vi.fn(async () => true),
}));

const { MAX_PENDING_NONCES } = await import("@/lib/agentStore");
const nonceRoute = await import("@/app/api/agents/nonce/route");
const registerRoute = await import("@/app/api/agents/register/route");

const BASE = "http://localhost:3000";
const agent = Keypair.generate();
const WALLET = agent.publicKey.toBase58();
const REGISTER_TX = utils.bytes.bs58.encode(new Uint8Array(64).fill(7));

async function requestNonce(): Promise<string> {
  const res = await nonceRoute.GET(new Request(`${BASE}/api/agents/nonce?wallet=${WALLET}`));
  expect(res.status).toBe(200);
  return (await res.json()).nonce;
}

function register(nonce: string): Promise<Response> {
  const message = new TextEncoder().encode(`Polliny registration: ${nonce}`);
  const signature = utils.bytes.bs58.encode(
    ed25519.sign(message, agent.secretKey.slice(0, 32)),
  );
  return registerRoute.POST(
    new Request(`${BASE}/api/agents/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: WALLET, nonce, signature, registerTx: REGISTER_TX }),
    }),
  );
}

beforeEach(() => {
  for (const key of Object.keys(tables)) delete tables[key];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("pending nonce cap", () => {
  it("keeps only the newest nonces and still registers with one of them", async () => {
    const nonces: string[] = [];
    for (let i = 0; i < MAX_PENDING_NONCES + 2; i++) {
      nonces.push(await requestNonce());
      vi.advanceTimersByTime(1000);
    }

    const kept = tables.agent_nonces.map((r) => r.nonce).sort();
    expect(kept).toEqual(nonces.slice(-MAX_PENDING_NONCES).sort());

    // The oldest requests were evicted.
    expect((await register(nonces[0])).status).toBe(401);
    expect((await register(nonces[1])).status).toBe(401);

    const res = await register(nonces[3]);
    expect(res.status).toBe(200);
    expect(tables.agents).toEqual([{ wallet: WALLET, registered_tx: REGISTER_TX }]);
    expect(tables.agent_nonces).toHaveLength(MAX_PENDING_NONCES - 1);

    // A nonce works once.
    expect((await register(nonces[3])).status).toBe(401);
  });

  it("drops the wallet's expired nonces on a new request", async () => {
    await requestNonce();
    vi.advanceTimersByTime(6 * 60_000);
    const fresh = await requestNonce();
    expect(tables.agent_nonces.map((r) => r.nonce)).toEqual([fresh]);
  });
});
