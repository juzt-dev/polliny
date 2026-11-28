import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { KNOWN_PROGRAMS } from "@/lib/research/contract";
import {
  MAX_PROGRAM_NAME,
  cleanProgramName,
  pasteAsList,
  presetLabel,
  programTarget,
  sharedProgramIds,
  splitProgramIds,
  whyNotDeployed,
  whyNotProgramId,
  whyNotProgramIds,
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
    // A label joined from several presets must survive a round trip through the form.
    expect(whyNotProgramName(`${KNOWN_PROGRAMS[1].label} + ${KNOWN_PROGRAMS[3].label}`)).toBeNull();
  });

  it("names presets when no name is given, even past the typed-name limit", () => {
    const all = KNOWN_PROGRAMS.map((p) => p.id);
    const label = presetLabel(all);
    expect(label).toBe(KNOWN_PROGRAMS.map((p) => p.label).join(" + "));
    expect(label!.length).toBeGreaterThan(MAX_PROGRAM_NAME);
    expect(programTarget(all, undefined)).toEqual({ programIds: all, programLabel: label });
    expect(presetLabel([JUP.id, DRIFT])).toBeNull();
    expect(presetLabel([])).toBeNull();
  });

  it("turns pasted lines into a comma list the field can hold", () => {
    const pasted = `${JUP.id}\r\n  ${DRIFT}  \n\n`;
    expect(pasteAsList("", pasted, "")).toBe(`${JUP.id}, ${DRIFT}`);
    expect(whyNotProgramIds(pasteAsList("", pasted, ""))).toBeNull();
  });

  it("keeps pasted lines apart from the ids already in the field", () => {
    const RAY = KNOWN_PROGRAMS[1].id;
    // The cursor sits right after an id, and the paste starts with a line break.
    expect(pasteAsList(JUP.id, `\n${DRIFT}`, "")).toBe(`${JUP.id}, ${DRIFT}`);
    expect(pasteAsList(`${JUP.id}, `, `${DRIFT}\n`, RAY)).toBe(`${JUP.id}, ${DRIFT}, ${RAY}`);
    expect(whyNotProgramIds(pasteAsList(JUP.id, `\n${DRIFT}\n`, RAY))).toBeNull();
  });

  it("reads several ids from one field", () => {
    expect(splitProgramIds(` ${JUP.id}, ${DRIFT}\n${JUP.id} `)).toEqual([JUP.id, DRIFT]);
    expect(whyNotProgramIds(`${JUP.id}, ${DRIFT}`)).toBeNull();
    expect(whyNotProgramIds("")).toBe("Enter a program id");
    expect(whyNotProgramIds(`${JUP.id}, nope`)).toMatch(/^nope: /);
    const five = [...KNOWN_PROGRAMS.map((p) => p.id), DRIFT].join(",");
    expect(whyNotProgramIds(five)).toMatch(/Up to 4/);
  });

  it("refuses an address no transaction can call", () => {
    expect(whyNotDeployed(DRIFT, { executable: true }, "mainnet-beta")).toBeNull();
    expect(whyNotDeployed(DRIFT, { executable: false }, "mainnet-beta")).toMatch(/is an account .* not a program/);
    expect(whyNotDeployed(DRIFT, null, "mainnet-beta")).toMatch(/Nothing is deployed at dRif…33UH on mainnet-beta/);
  });

  it("lists only real program ids as shared", () => {
    for (const id of sharedProgramIds()) {
      expect(new PublicKey(id).toBase58()).toBe(id);
      expect(whyNotProgramId(id)).toMatch(/Almost every wallet/);
    }
    for (const p of KNOWN_PROGRAMS) expect(whyNotProgramId(p.id)).toBeNull();
  });
});
