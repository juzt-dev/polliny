import { Keypair } from "@solana/web3.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PermanentError,
  getShopCommissionBps,
  setAttestorContextForTests,
} from "@/lib/attestor";
import { type ChainContext, setChainForTests } from "@/lib/chain";

const attestor = Keypair.generate();
const SECRET_JSON = JSON.stringify(Array.from(attestor.secretKey));
const AUTHORITY = Keypair.generate().publicKey.toBase58();

const configFetch = vi.fn();
const shopFetch = vi.fn();

beforeEach(() => {
  configFetch.mockReset();
  shopFetch.mockReset().mockResolvedValue({ commissionBps: 1500 });
  process.env.ATTESTOR_SECRET_KEY = SECRET_JSON;
  setAttestorContextForTests(undefined);
  setChainForTests({
    connection: {},
    program: {
      account: {
        config: { fetch: configFetch },
        shop: { fetchNullable: shopFetch },
      },
    },
  } as unknown as ChainContext);
});

afterEach(() => {
  delete process.env.ATTESTOR_SECRET_KEY;
  setAttestorContextForTests(undefined);
  setChainForTests(undefined);
  vi.restoreAllMocks();
});

describe("attestor startup check against Config.attestor", () => {
  it("proceeds when the key matches, and checks only once", async () => {
    configFetch.mockResolvedValue({ attestor: attestor.publicKey });
    expect(await getShopCommissionBps(AUTHORITY)).toBe(1500);
    expect(await getShopCommissionBps(AUTHORITY)).toBe(1500);
    expect(configFetch).toHaveBeenCalledTimes(1);
  });

  it("logs a clear error and fails transiently (500, Shopify retries) on a mismatch", async () => {
    const onChain = Keypair.generate().publicKey;
    configFetch.mockResolvedValue({ attestor: onChain });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const failure = await getShopCommissionBps(AUTHORITY).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBeInstanceOf(PermanentError);
    expect(String(failure)).toMatch(/does not match on-chain Config\.attestor/);
    expect(shopFetch).not.toHaveBeenCalled();

    const logged = errSpy.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toContain(attestor.publicKey.toBase58());
    expect(logged).toContain(onChain.toBase58());
    expect(logged).not.toContain(SECRET_JSON);

    // Not cached: once the key is fixed (or Config rotated), the next webhook succeeds.
    configFetch.mockResolvedValue({ attestor: attestor.publicKey });
    expect(await getShopCommissionBps(AUTHORITY)).toBe(1500);
  });
});
