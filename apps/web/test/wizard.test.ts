import { describe, expect, it } from "vitest";
import type { Campaign, Snapshot, WalletActivity } from "@/lib/research/contract";
import {
  checkCohortLines,
  checkDraft,
  draftForm,
  draftPatch,
  groupWallets,
  minutesToSecs,
  programName,
  secsToMinutes,
  usdUnits,
  wholeMedian,
  withoutLines,
} from "@/lib/research/wizard";

const A = "DxPekP24U1Tu2zdu92RVDygsvbJJUuXHY6R3dvsWvNjf";
const B = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";
const C = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";

describe("checkCohortLines", () => {
  it("keeps valid wallets in order and names every skipped line by its textarea line", () => {
    const text = [A, "", B, "0x8f3a1b2c3d4e5f60718293a4b5c6d7e8f9a0c21e", A, "tH6fJ2rB8vQ", C].join("\n");
    const check = checkCohortLines(text);
    expect(check.wallets).toEqual([A, B, C]);
    expect(check.lines).toBe(6);
    expect(check.skipped).toEqual([
      { line: 4, text: "0x8f3a1b2c3d4e5f60718293a4b5c6d7e8f9a0c21e", reason: "An Ethereum address, not Solana" },
      { line: 5, text: A, reason: "Same wallet as line 1" },
      { line: 6, text: "tH6fJ2rB8vQ", reason: "Too short to be an address" },
    ]);
  });

  it("reads the address out of a CSV row and explains letters base58 never uses", () => {
    const check = checkCohortLines(`wallet,swaps\n"${B}",14\nO${B.slice(1)}`);
    expect(check.wallets).toEqual([B]);
    expect(check.skipped.map((s) => [s.line, s.reason])).toEqual([
      [1, "Too short to be an address"],
      [3, "Has letters Solana addresses never use (0, O, I or l)"],
    ]);
  });

  it("rejects base58 of the right length that is not 32 bytes", () => {
    expect(checkCohortLines("1".repeat(40)).skipped[0].reason).toBe("Not a valid Solana address");
  });

  it("drops the given lines from the pasted text", () => {
    expect(withoutLines("a\nb\nc\nd", [2, 4])).toBe("a\nc");
  });
});

describe("programName", () => {
  it("drops the version and the word Aggregator", () => {
    expect(programName("Jupiter Aggregator v6")).toBe("Jupiter");
    expect(programName("Raydium AMM v4 + Orca Whirlpools")).toBe("Raydium AMM + Orca Whirlpools");
  });
});

const wallet = (o: Partial<WalletActivity>): WalletActivity => ({
  wallet: A,
  scannedTxs: 50,
  lastInteractionAt: null,
  daysSinceLast: null,
  interactionCount: 0,
  oldestScannedAt: null,
  historyComplete: false,
  ...o,
});

describe("groupWallets", () => {
  it("counts stopped, active, no use and unreadable the way the cohort metrics do", () => {
    const snapshot = {
      id: "s",
      metrics: { inactivityDays: 30 },
      wallets: [
        wallet({ interactionCount: 9, daysSinceLast: 30 }),
        wallet({ interactionCount: 4, daysSinceLast: 52 }),
        wallet({ interactionCount: 2, daysSinceLast: 3 }),
        wallet({}),
        wallet({ error: "rate limited" }),
      ],
    } as unknown as Snapshot;
    const g = groupWallets(snapshot);
    expect(g.stopped.map((w) => w.daysSinceLast)).toEqual([52, 30]);
    expect(g.active).toHaveLength(1);
    expect(g.none).toHaveLength(1);
    expect(g.unreadable).toHaveLength(1);
  });
});

describe("numbers", () => {
  it("rounds the median to a whole number", () => {
    expect(wholeMedian([])).toBeNull();
    expect(wholeMedian([9, 1, 5])).toBe(5);
    expect(wholeMedian([1, 2, 4, 9])).toBe(3);
  });

  it("converts interview minutes both ways", () => {
    expect(secsToMinutes(180)).toBe("3");
    expect(secsToMinutes(150)).toBe("2.5");
    expect(minutesToSecs("2.5")).toBe(150);
    expect(minutesToSecs("0")).toBeNull();
    expect(minutesToSecs("three")).toBeNull();
  });

  it("round-trips every whole second count through the minutes field", () => {
    for (let secs = 1; secs <= 3600; secs++) expect(minutesToSecs(secsToMinutes(secs))).toBe(secs);
    expect(secsToMinutes(95)).toBe("1.58");
    expect(secsToMinutes(180)).toBe("3");
  });

  it("parses USDC amounts to base units", () => {
    expect(usdUnits("5")).toBe(5_000_000n);
    expect(usdUnits(" 2.50 ")).toBe(2_500_000n);
    expect(usdUnits("1.0000001")).toBeNull();
    expect(usdUnits("-1")).toBeNull();
  });
});

const saved = {
  title: "Why Jupiter swappers stopped",
  objective: "Learn what changed.",
  rewardUnits: "5000000",
  maxParticipants: 20,
  eligibility: { minInactiveDays: 30, minInteractions: 3, scanLimit: 50 },
  interviewGuide: { openingQuestion: "Hi.", questions: ["One?", "Two?"], followUpRules: ["Ask why"], avoid: ["Prices"] },
  completion: { minDurationSecs: 180, minUserTurns: 5 },
} as unknown as Campaign;

describe("draft form", () => {
  it("round-trips a saved study without changes", () => {
    const f = draftForm(saved);
    expect(f.rewardUsd).toBe("5.00");
    expect(f.minutes).toBe("3");
    expect(checkDraft(f, 50)).toEqual({});
    expect(draftPatch(f, saved)).toBeNull();
  });

  it("opens a draft with an odd duration without changing it", () => {
    const odd = { ...saved, completion: { minDurationSecs: 95, minUserTurns: 5 } } as Campaign;
    expect(draftPatch(draftForm(odd), odd)?.completion).toBeUndefined();
  });

  it("flags values the server would refuse", () => {
    const f = {
      ...draftForm(saved),
      rewardUsd: "60",
      places: "0",
      minTx: "51",
      minutes: "20",
      questions: [{ id: 0, text: "  " }],
      title: "",
    };
    expect(Object.keys(checkDraft(f, 50)).sort()).toEqual(["minTx", "minutes", "places", "questions", "rewardUsd", "title"]);
  });

  it("sends only what changed, keeps the hidden guide rules, and drops blank questions", () => {
    const f = { ...draftForm(saved), minutes: "4", questions: [{ id: 1, text: "Two?" }, { id: 0, text: "One?" }, { id: 2, text: "" }] };
    expect(draftPatch(f, saved)).toEqual({
      interviewGuide: { openingQuestion: "Hi.", questions: ["Two?", "One?"], followUpRules: ["Ask why"], avoid: ["Prices"] },
      completion: { minDurationSecs: 240, minUserTurns: 5 },
    });
  });

  it("leaves reward and places out unless they changed", () => {
    expect(draftPatch({ ...draftForm(saved), rewardUsd: "5" }, saved)).toBeNull();
    expect(draftPatch({ ...draftForm(saved), rewardUsd: "7.5", places: "10" }, saved)).toEqual({
      rewardUsd: "7.5",
      maxParticipants: 10,
    });
  });
});
