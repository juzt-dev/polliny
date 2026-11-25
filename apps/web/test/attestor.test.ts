import { utils } from "@anchor-lang/core";
import { Keypair } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { classifyChainError, parseSecretKey } from "@/lib/attestor";

describe("classifyChainError", () => {
  it("treats an existing Commission PDA as already processed", () => {
    const err = Object.assign(new Error("Simulation failed."), {
      logs: [
        "Program 11111111111111111111111111111111 invoke [2]",
        "Allocate: account Address { address: Ab12, base: None } already in use",
      ],
    });
    expect(classifyChainError(err)).toEqual({ kind: "already_in_use" });
  });

  it("recognizes AgentNotRegistered by Anchor log, hex code or confirm status", () => {
    const viaLog = Object.assign(new Error("Simulation failed."), {
      logs: ["Program log: AnchorError ... Error Code: AgentNotRegistered."],
    });
    expect(classifyChainError(viaLog)).toEqual({
      kind: "permanent",
      name: "AgentNotRegistered",
    });
    expect(
      classifyChainError(new Error("custom program error: 0x1777")),
    ).toEqual({ kind: "permanent", name: "AgentNotRegistered" });
    expect(
      classifyChainError(
        new Error('Transaction x failed ({"err":{"InstructionError":[0,{"Custom":6004}]}})'),
      ),
    ).toEqual({ kind: "permanent", name: "NotLocked" });
  });

  it("treats the planned on-chain hold-window error as permanent", () => {
    const err = Object.assign(new Error("Simulation failed."), {
      logs: ["Program log: AnchorError occurred. Error Code: HoldWindowPassed."],
    });
    expect(classifyChainError(err)).toEqual({
      kind: "permanent",
      name: "HoldWindowPassed",
    });
  });

  it("treats RPC and unknown failures as transient", () => {
    expect(classifyChainError(new Error("fetch failed"))).toEqual({
      kind: "transient",
    });
    expect(classifyChainError("block height exceeded")).toEqual({
      kind: "transient",
    });
  });
});

describe("parseSecretKey", () => {
  it("parses a keypair file's JSON array", () => {
    const kp = Keypair.generate();
    const parsed = parseSecretKey(JSON.stringify(Array.from(kp.secretKey)));
    expect(parsed.publicKey.equals(kp.publicKey)).toBe(true);
  });

  it("parses a base58 64-byte secret key (Phantom export format), trimmed", () => {
    const kp = Keypair.generate();
    const parsed = parseSecretKey(` ${utils.bytes.bs58.encode(kp.secretKey)}\n`);
    expect(parsed.publicKey.equals(kp.publicKey)).toBe(true);
  });

  it("rejects missing or malformed values without echoing them", () => {
    const message =
      "ATTESTOR_SECRET_KEY must be a JSON array of 64 bytes or a base58 64-byte secret key";
    expect(() => parseSecretKey(undefined)).toThrow(/ATTESTOR_SECRET_KEY/);
    expect(() => parseSecretKey("not-json-secret")).toThrow(message);
    expect(() => parseSecretKey("[1,2,3]")).toThrow(message);
    // Valid base58, wrong length (a public key is 32 bytes).
    const pubkey = Keypair.generate().publicKey.toBase58();
    expect(() => parseSecretKey(pubkey)).toThrow(message);
    // 64 bytes whose second half is not the first half's public key.
    const bad = utils.bytes.bs58.encode(new Uint8Array(64).fill(9));
    let thrown: unknown;
    try {
      parseSecretKey(bad);
    } catch (err) {
      thrown = err;
    }
    expect(String(thrown)).toContain("ATTESTOR_SECRET_KEY");
    expect(String(thrown)).not.toContain(bad);
  });
});
