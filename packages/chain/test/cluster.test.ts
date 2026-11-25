import { describe, expect, it } from "vitest";
import { DEVNET_GENESIS_HASH, assertDevnet, parseRpcUrl } from "../src/cluster";

describe("assertDevnet", () => {
  it("accepts the devnet genesis hash", async () => {
    await expect(assertDevnet({ getGenesisHash: async () => DEVNET_GENESIS_HASH })).resolves.toBeUndefined();
  });

  it("rejects any other cluster even if the URL says devnet", async () => {
    // mainnet-beta genesis hash
    const mainnet = { getGenesisHash: async () => "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d" };
    await expect(assertDevnet(mainnet)).rejects.toThrow(/not devnet/);
  });

  it("propagates RPC failures instead of continuing", async () => {
    const down = {
      getGenesisHash: async (): Promise<string> => {
        throw new Error("network down");
      },
    };
    await expect(assertDevnet(down)).rejects.toThrow("network down");
  });
});

describe("parseRpcUrl", () => {
  it("parses http(s) URLs", () => {
    expect(parseRpcUrl("https://api.devnet.solana.com").hostname).toBe("api.devnet.solana.com");
  });

  it("gives a friendly error for non-URLs and other protocols", () => {
    expect(() => parseRpcUrl("not a url")).toThrow("SOLANA_RPC_URL is not a valid URL");
    expect(() => parseRpcUrl("ftp://x.example.com")).toThrow(/http\(s\)/);
  });
});
