import { describe, expect, it } from "vitest";
import { loadHint } from "@/components/console/parts";
import { looksOffNetwork, setOffNetwork } from "@/lib/client/network";

describe("looksOffNetwork", () => {
  it("flags a send that never reached devnet", () => {
    expect(looksOffNetwork(new Error("Transaction simulation failed: Blockhash not found"))).toBe(true);
    expect(looksOffNetwork(new Error("Signature abc has expired: block height exceeded."))).toBe(true);
    const expired = new Error("block height exceeded");
    expired.name = "TransactionExpiredBlockheightExceededError";
    expect(looksOffNetwork(expired)).toBe(true);
  });

  it("leaves other failures alone", () => {
    expect(looksOffNetwork(new Error("User rejected the request."))).toBe(false);
    expect(looksOffNetwork(new Error("custom program error: 0x177b"))).toBe(false);
    expect(looksOffNetwork("insufficient lamports")).toBe(false);
  });

  it("can be set and cleared without listeners", () => {
    expect(() => {
      setOffNetwork(true);
      setOffNetwork(false);
    }).not.toThrow();
  });
});

describe("loadHint", () => {
  it("asks to check the connection when the request never left the browser", () => {
    expect(loadHint("Failed to fetch")).toBe("Check your connection, then try again.");
    expect(loadHint("Load failed")).toBe("Check your connection, then try again.");
  });

  it("says to wait when the server or chain failed", () => {
    expect(loadHint("Request failed (502)")).toMatch(/Try again in a minute/);
    expect(loadHint("Solana devnet did not answer.")).toMatch(/Try again in a minute/);
  });

  it("passes the server's reason through as a sentence", () => {
    expect(loadHint("campaign not found")).toBe("Campaign not found.");
    expect(loadHint("Sign in again.")).toBe("Sign in again.");
  });
});
