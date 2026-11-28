import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { KNOWN_PROGRAMS } from "@/lib/research/contract";
import {
  MAX_PROGRAM_NAME,
  cleanProgramName,
  programTarget,
  sharedProgramIds,
  whyNotProgramId,
  whyNotProgramName,
} from "@/lib/research/programs";

const JUP = KNOWN_PROGRAMS[0];
const DRIFT = "dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH";

describe("program target", () => {
  it("labels presets without a name", () => {
    expect(programTarget([JUP.id], undefined)).toEqual({ programIds: [JUP.id], programLabel: JUP.label });
    const two = programTarget([KNOWN_PROGRAMS[1].id, KNOWN_PROGRAMS[3].id], undefined);
    expect(two).toEqual({
      programIds: [KNOWN_PROGRAMS[1].id, KNOWN_PROGRAMS[3].id],
      programLabel: `${KNOWN_PROGRAMS[1].label} + ${KNOWN_PROGRAMS[3].label}`,
    });
  });

  it("takes any program id with a name, cleaned", () => {
    expect(programTarget([` ${DRIFT} `], "  Drift   Protocol ")).toEqual({ programIds: [DRIFT], programLabel: "Drift Protocol" });
  });

  it("requires a name for a program outside the presets", () => {
    expect(programTarget([DRIFT], undefined)).toEqual({ error: expect.stringMatching(/programLabel is required/) });
  });

  it("rejects bad ids, shared programs, empty and oversized lists", () => {
    expect(programTarget([], "X")).toHaveProperty("error");
    expect(programTarget("nope", "X")).toHaveProperty("error");
    expect(programTarget([JUP.id, DRIFT, KNOWN_PROGRAMS[1].id, KNOWN_PROGRAMS[2].id, KNOWN_PROGRAMS[3].id], "X")).toHaveProperty("error");
    expect(programTarget(["0xabc"], "X")).toHaveProperty("error");
    expect(programTarget(["11111111111111111111111111111111"], "X")).toEqual({
      error: expect.stringMatching(/System Program/),
    });
  });

  it("drops a repeated id", () => {
    expect(programTarget([DRIFT, DRIFT], "Drift")).toEqual({ programIds: [DRIFT], programLabel: "Drift" });
  });

  it("checks the name participants will read", () => {
    expect(whyNotProgramName(cleanProgramName("   "))).toBe("Name the program");
    expect(whyNotProgramName("x".repeat(MAX_PROGRAM_NAME + 1))).toMatch(/characters/);
    expect(whyNotProgramName("{{protocol_name}}")).toMatch(/only/);
    expect(whyNotProgramName("Kamino Lend (v2)")).toBeNull();
    expect(whyNotProgramName("Raydium + Orca")).toMatch(/only/); // " + " joins several programs
  });

  it("lists only real program ids as shared", () => {
    for (const id of sharedProgramIds()) {
      expect(new PublicKey(id).toBase58()).toBe(id);
      expect(whyNotProgramId(id)).toMatch(/Almost every wallet/);
    }
    for (const p of KNOWN_PROGRAMS) expect(whyNotProgramId(p.id)).toBeNull();
  });
});
