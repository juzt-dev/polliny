import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { parseConfig, rpcHost } from "../src/config";
import { createWallet, loadKeypair } from "../src/wallet";

describe("parseConfig", () => {
  it("uses devnet and polliny.xyz by default", () => {
    expect(parseConfig(["--keypair", "/k.json"], {})).toEqual({
      keypairPath: "/k.json",
      apiUrl: "https://polliny.xyz",
      rpcUrl: "https://api.devnet.solana.com",
    });
  });

  it("reads env vars, and flags win over env", () => {
    const env = {
      POLLINY_KEYPAIR: "/env.json",
      POLLINY_API_URL: "http://localhost:3000/",
      SOLANA_RPC_URL: "http://127.0.0.1:8899",
    };
    expect(parseConfig([], env)).toEqual({
      keypairPath: "/env.json",
      apiUrl: "http://localhost:3000",
      rpcUrl: "http://127.0.0.1:8899",
    });
    expect(
      parseConfig(["--keypair", "/flag.json", "--api", "https://staging.polliny.xyz", "--rpc", "https://rpc.test"], env),
    ).toEqual({
      keypairPath: "/flag.json",
      apiUrl: "https://staging.polliny.xyz",
      rpcUrl: "https://rpc.test",
    });
  });

  it("requires a keypair and valid URLs", () => {
    expect(() => parseConfig([], {})).toThrow(/--keypair/);
    expect(() => parseConfig(["--keypair", "/k.json", "--rpc", "nope"], {})).toThrow(/not a valid URL/);
    expect(() => parseConfig(["--keypair", "/k.json", "--api", "ftp://x"], {})).toThrow(/http/);
  });
});

describe("rpcHost", () => {
  it("keeps only the host, dropping a query or path api key and credentials", () => {
    expect(rpcHost("https://devnet.helius-rpc.com/?api-key=SECRET")).toBe("devnet.helius-rpc.com");
    expect(rpcHost("https://x.solana-devnet.quiknode.pro/SECRETTOKEN/")).toBe("x.solana-devnet.quiknode.pro");
    expect(rpcHost("https://user:pass@rpc.test:8899/path")).toBe("rpc.test:8899");
  });
});

describe("loadKeypair", () => {
  const dir = mkdtempSync(join(tmpdir(), "polliny-mcp-"));

  it("loads a Solana keypair JSON file", () => {
    const keypair = Keypair.generate();
    const path = join(dir, "ok.json");
    writeFileSync(path, JSON.stringify(Array.from(keypair.secretKey)));
    expect(loadKeypair(path).publicKey.equals(keypair.publicKey)).toBe(true);
  });

  it("does not echo file contents in errors", () => {
    const secretish = "SECRETCONTENT123";
    const path = join(dir, "bad.json");
    writeFileSync(path, `[${secretish}`);
    expect(() => loadKeypair(path)).toThrow(/not a Solana keypair/);
    try {
      loadKeypair(path);
    } catch (err) {
      expect(String(err)).not.toContain(secretish);
    }
    expect(() => loadKeypair(join(dir, "missing.json"))).toThrow(/Cannot read keypair file/);
  });

  it("the wallet exposes only the public key", () => {
    const keypair = Keypair.generate();
    const wallet = createWallet(keypair);
    expect(Object.keys(wallet).sort()).toEqual(["publicKey", "signMessage"]);
    expect(JSON.stringify(wallet)).toBe(JSON.stringify({ publicKey: keypair.publicKey.toBase58() }));
  });
});
