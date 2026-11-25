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

  it("rejects missing or malformed values without echoing them", () => {
    expect(() => parseSecretKey(undefined)).toThrow(/ATTESTOR_SECRET_KEY/);
    expect(() => parseSecretKey("not-json-secret")).toThrow(
      "ATTESTOR_SECRET_KEY must be a JSON array of 64 bytes",
    );
    expect(() => parseSecretKey("[1,2,3]")).toThrow(/64 bytes/);
  });
});
