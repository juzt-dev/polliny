import { describe, expect, it } from "vitest";
import {
  callProgress,
  flowView,
  type FlowInput,
  formatClock,
  formatDuration,
  historyChips,
  interviewChips,
  resultMode,
  stepStates,
  usdcFixed,
} from "@/app/s/[id]/stageLogic";
import type { EligibilityRules, RewardView, WalletActivity } from "@/lib/research/contract";

const criteria = { minDurationSecs: 180, minUserTurns: 5 };

const reward = (status: RewardView["status"]): RewardView => ({
  status,
  wallet: "5Hc2xxxxQm9F",
  amountUnits: "5000000",
  grossUnits: "5100000",
  lockTx: null,
  releaseTx: null,
  error: null,
});

describe("participant stage formatting", () => {
  it("shows USDC with two decimals", () => {
    expect(usdcFixed("5000000")).toBe("5.00");
    expect(usdcFixed(2_500_000)).toBe("2.50");
  });

  it("formats the call clock as m:ss", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(158.7)).toBe("2:38");
    expect(formatClock(-3)).toBe("0:00");
  });

  it("formats durations in words", () => {
    expect(formatDuration(45)).toBe("45 s");
    expect(formatDuration(180)).toBe("3 min");
    expect(formatDuration(214)).toBe("3 min 34 s");
  });
});

describe("callProgress", () => {
  it("says what is missing until both minimums are reached", () => {
    const p = callProgress(134, 3, criteria);
    expect(p.met).toBe(false);
    expect(p.fraction).toBeCloseTo(134 / 180);
    expect(p.need).toBe("46 s and 2 more answers until it counts for the reward");
  });

  it("uses the singular for one answer and leaves out a reached minimum", () => {
    expect(callProgress(200, 4, criteria).need).toBe("1 more answer until it counts for the reward");
    expect(callProgress(60, 5, criteria).need).toBe("2 min until it counts for the reward");
  });

  it("is met once time and answers are both reached, and caps the dial", () => {
    const p = callProgress(240, 6, criteria);
    expect(p.met).toBe(true);
    expect(p.fraction).toBe(1);
    expect(p.need).toBe("Long enough to count. End whenever you’re done.");
  });
});

describe("stepStates", () => {
  it("marks the current step through the flow", () => {
    expect(stepStates({ kind: "consent" })).toEqual(["current", "todo", "todo", "todo"]);
    expect(stepStates({ kind: "not_eligible" })).toEqual(["done", "bad", "todo", "todo"]);
    expect(stepStates({ kind: "call" })).toEqual(["done", "done", "current", "todo"]);
  });

  it("finishes on a paid reward and ends badly when the interview did not count", () => {
    expect(stepStates({ kind: "result", status: "completed", reward: null })).toEqual(["done", "done", "done", "current"]);
    expect(stepStates({ kind: "result", status: "completed", reward: reward("paid") })).toEqual([
      "done",
      "done",
      "done",
      "done",
    ]);
    expect(stepStates({ kind: "result", status: "rejected", reward: null })).toEqual(["done", "done", "done", "bad"]);
    expect(stepStates({ kind: "result", status: "expired", reward: null })).toEqual(["done", "done", "done", "bad"]);
  });
});

describe("resultMode", () => {
  it("is short for an interview that did not count", () => {
    expect(resultMode("rejected", null, null, false)).toBe("short");
    expect(resultMode("expired", null, null, false)).toBe("short");
  });

  it("follows the claim through the wallet and the payout", () => {
    expect(resultMode("completed", null, null, false)).toBe("ready");
    expect(resultMode("completed", null, { kind: "wallet", text: "" }, false)).toBe("wallet");
    expect(resultMode("completed", null, { kind: "sending", text: "" }, false)).toBe("sending");
    expect(resultMode("completed", reward("allocated"), null, false)).toBe("sending");
    expect(resultMode("completed", reward("failed"), null, false)).toBe("ready");
  });

  it("bursts only for a reward paid during this visit", () => {
    expect(resultMode("completed", reward("paid"), null, true)).toBe("paid");
    expect(resultMode("completed", reward("paid"), null, false)).toBe("settled");
    expect(resultMode("completed", reward("paid"), { kind: "again", text: "" }, false)).toBe("settled");
  });
});

describe("historyChips", () => {
  const rules = (minInteractions: number, minInactiveDays: number) =>
    ({ programIds: [], programLabel: "Jupiter", network: "mainnet-beta", minInteractions, minInactiveDays, scanLimit: 50 }) as EligibilityRules;
  const activity = { interactionCount: 4, daysSinceLast: 40 } as WalletActivity;

  it("lists the history checks a study ran", () => {
    expect(historyChips(activity, rules(1, 30))).toEqual([
      { label: "4 interactions with Jupiter", state: "pass" },
      { label: "40 days inactive", state: "pass" },
    ]);
  });

  it("shows none for a study open to any wallet", () => {
    expect(historyChips({ interactionCount: 0, daysSinceLast: null } as WalletActivity, rules(0, 0))).toEqual([]);
  });
});

describe("interviewChips", () => {
  it("lists the minimums as to-do before the call", () => {
    expect(interviewChips(null, criteria)).toEqual([
      { label: "3 min or more", state: "todo" },
      { label: "5 answers or more", state: "todo" },
    ]);
  });

  it("shows what was needed next to a failed check", () => {
    const chips = interviewChips({ passed: false, durationSecs: 94, userTurns: 3, reasons: [] }, criteria);
    expect(chips).toEqual([
      { label: "1 min 34 s", of: "of 3 min", state: "fail" },
      { label: "3 answers", of: "of 5", state: "fail" },
    ]);
  });

  it("passes both checks for a counted interview", () => {
    const chips = interviewChips({ passed: true, durationSecs: 214, userTurns: 5, reasons: [] }, criteria);
    expect(chips.map((c) => c.state)).toEqual(["pass", "pass"]);
    expect(chips[0].of).toBeUndefined();
  });
});

describe("flowView", () => {
  const base: FlowInput = {
    campaignStatus: "live",
    participant: { eligible: true },
    session: null,
    phase: "idle",
    restoring: false,
  };
  const passed = { status: "completed" as const, reward: reward("allocated") };

  it("walks a live study from consent to the call", () => {
    expect(flowView({ ...base, participant: null })).toEqual({ kind: "consent" });
    expect(flowView({ ...base, participant: { eligible: false } })).toEqual({ kind: "not_eligible" });
    expect(flowView(base)).toEqual({ kind: "ready" });
    expect(flowView({ ...base, phase: "live" })).toEqual({ kind: "call" });
    expect(flowView({ ...base, phase: "verifying" })).toEqual({ kind: "checking" });
  });

  it("keeps a passed interview claimable after the study closes", () => {
    expect(flowView({ ...base, campaignStatus: "closed", session: passed })).toEqual({
      kind: "result",
      status: "completed",
      reward: passed.reward,
    });
  });

  it("restores a returning participant on a closed study before deciding", () => {
    const closed = { ...base, campaignStatus: "closed" as const };
    expect(flowView({ ...closed, restoring: true })).toEqual({ kind: "checking" });
    expect(flowView({ ...closed, phase: "verifying" })).toEqual({ kind: "checking" });
    expect(flowView(closed)).toEqual({ kind: "closed", signedIn: true });
    expect(flowView({ ...closed, participant: null, restoring: true })).toEqual({ kind: "closed", signedIn: false });
  });

  it("looks for an earlier interview on a live study before offering a call or refusing", () => {
    expect(flowView({ ...base, restoring: true })).toEqual({ kind: "checking" });
    expect(flowView({ ...base, participant: { eligible: false }, restoring: true })).toEqual({ kind: "checking" });
    expect(flowView({ ...base, session: passed, restoring: true }).kind).toBe("result");
    expect(flowView({ ...base, participant: null, restoring: true })).toEqual({ kind: "consent" });
  });

  it("never offers a new interview on a closed study", () => {
    for (const phase of ["idle", "error", "starting"] as const) {
      const view = flowView({ ...base, campaignStatus: "closed", phase });
      expect(view.kind).toBe("closed");
    }
  });
});
