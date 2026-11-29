import { describe, expect, it } from "vitest";
import { MAX_COHORT } from "@/lib/research/contract";
import { presetLabel, whyNotProgramIds, whyNotProgramName } from "@/lib/research/programs";
import { SAMPLE_COHORTS } from "@/lib/research/samples";
import { MIN_STOPPED, checkCohortLines } from "@/lib/research/wizard";

describe("sample cohorts", () => {
  it("are listed once each", () => {
    expect(SAMPLE_COHORTS.length).toBeGreaterThan(0);
    expect(new Set(SAMPLE_COHORTS.map((s) => s.programId)).size).toBe(SAMPLE_COHORTS.length);
  });

  describe.each(SAMPLE_COHORTS)("$label", (s) => {
    it("names a usable program", () => {
      expect(whyNotProgramIds(s.programId)).toBeNull();
      expect(whyNotProgramName(s.programName)).toBeNull();
      // Not a preset, so the wizard fills it in as Other with the name typed.
      expect(presetLabel([s.programId])).toBeNull();
    });

    it("pastes cleanly into the wallet box", () => {
      const check = checkCohortLines(s.wallets.join("\n"));
      expect(check.skipped).toEqual([]);
      expect(check.wallets).toEqual(s.wallets);
    });

    it("has room to lose a wallet and still draft, within one study", () => {
      expect(s.wallets.length).toBeGreaterThanOrEqual(MIN_STOPPED + 1);
      expect(s.wallets.length).toBeLessThanOrEqual(MAX_COHORT);
    });

    it("asks for a quiet period the form accepts", () => {
      expect(Number.isInteger(s.inactivityDays)).toBe(true);
      expect(s.inactivityDays).toBeGreaterThanOrEqual(1);
      expect(s.inactivityDays).toBeLessThanOrEqual(365);
    });
  });
});
