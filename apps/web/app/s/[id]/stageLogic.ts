import type { CallPhase } from "@/lib/client/researchInterview";
import type {
  CampaignStatus,
  CompletionCheck,
  CompletionCriteria,
  EligibilityRules,
  RewardView,
  SessionState,
  WalletActivity,
} from "@/lib/research/contract";
import { isAnyWallet } from "@/lib/research/market";

/**
 * Pure helpers behind the participant stage: what the clock, the dial, the step strip and the
 * result stage show. Kept apart from the components so they can be tested without a browser.
 * The server alone decides whether an interview counts; the call progress here is a guide.
 */

const USDC_UNITS = 1_000_000;

/** A USDC amount with two decimals, as the stage shows it ("5.00"). */
export function usdcFixed(units: string | number | bigint): string {
  return (Number(units) / USDC_UNITS).toFixed(2);
}

/** Call time as m:ss. */
export function formatClock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A duration in words: "45 s", "3 min", "3 min 34 s". */
export function formatDuration(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r} s`;
  return r === 0 ? `${m} min` : `${m} min ${r} s`;
}

export type CallProgress = {
  /** Share of the minimum length done, 0 to 1 (drives the dial). */
  fraction: number;
  /** Both the minimum length and the minimum answers are reached. */
  met: boolean;
  /** One line on what is still missing, or that the call can end. */
  need: string;
};

export function callProgress(elapsedSecs: number, userTurns: number, criteria: CompletionCriteria): CallProgress {
  const fraction = criteria.minDurationSecs > 0 ? Math.min(1, Math.max(0, elapsedSecs / criteria.minDurationSecs)) : 1;
  const secsLeft = Math.max(0, Math.ceil(criteria.minDurationSecs - elapsedSecs));
  const answersLeft = Math.max(0, criteria.minUserTurns - userTurns);
  const met = secsLeft === 0 && answersLeft === 0;
  const parts: string[] = [];
  if (secsLeft > 0) parts.push(formatDuration(secsLeft));
  if (answersLeft > 0) parts.push(`${answersLeft} more answer${answersLeft === 1 ? "" : "s"}`);
  const need = met
    ? "Long enough to count. End whenever you’re done."
    : `${parts.join(" and ")} until it counts for the reward`;
  return { fraction, met, need };
}

export type StepState = "done" | "current" | "bad" | "todo";

/** Where the participant is, as the page decides it. */
export type View =
  /** No new interviews. `signedIn` is a wallet that took part but has nothing to restore. */
  | { kind: "closed"; signedIn: boolean }
  | { kind: "consent" }
  | { kind: "not_eligible" }
  | { kind: "ready" }
  | { kind: "call" }
  | { kind: "checking" }
  | { kind: "result"; status: SessionState; reward: RewardView | null };

export type FlowInput = {
  campaignStatus: CampaignStatus;
  participant: { eligible: boolean } | null;
  session: { status: SessionState; reward: RewardView | null } | null;
  phase: CallPhase;
  /** The page is still looking for the participant's earlier interview. */
  restoring: boolean;
};

/**
 * Which view the page shows. A finished interview always shows its result, so a
 * passed one stays claimable after the sponsor closes the study; a closed study
 * only ever refuses a new interview.
 */
export function flowView({ campaignStatus, participant, session, phase, restoring }: FlowInput): View {
  const finished =
    session && (session.status === "completed" || session.status === "rejected" || session.status === "expired");
  if (participant && finished) return { kind: "result", status: session.status, reward: session.reward };
  if (participant && (phase === "verifying" || phase === "done")) return { kind: "checking" };
  // Before offering a call or refusing the wallet, look for its earlier interview: a past
  // participant signing in on a full or closed study comes back to claim, not to start again.
  if (participant && restoring) return { kind: "checking" };
  if (campaignStatus !== "live") return { kind: "closed", signedIn: participant !== null };
  if (!participant) return { kind: "consent" };
  if (!participant.eligible) return { kind: "not_eligible" };
  if (phase === "starting" || phase === "live" || phase === "ending") return { kind: "call" };
  return { kind: "ready" };
}

/** The four steps: agree and connect, wallet check, interview, reward. */
export function stepStates(view: View): [StepState, StepState, StepState, StepState] {
  switch (view.kind) {
    case "closed":
      return ["todo", "todo", "todo", "todo"];
    case "consent":
      return ["current", "todo", "todo", "todo"];
    case "not_eligible":
      return ["done", "bad", "todo", "todo"];
    case "ready":
    case "call":
    case "checking":
      return ["done", "done", "current", "todo"];
    case "result":
      if (view.status === "completed") {
        return ["done", "done", "done", view.reward?.status === "paid" ? "done" : "current"];
      }
      return ["done", "done", "done", "bad"];
  }
}

export type ClaimBusy = { kind: "wallet" | "sending" | "again"; text: string };

export type ResultMode = "ready" | "wallet" | "sending" | "paid" | "settled" | "short";

/**
 * The result stage's mode. A reward that was already paid when the page opened is "settled"
 * (no burst); one paid during this visit is "paid".
 */
export function resultMode(
  status: SessionState,
  reward: RewardView | null,
  busy: ClaimBusy | null,
  paidThisVisit: boolean,
): ResultMode {
  if (status !== "completed") return "short";
  if (reward?.status === "paid") return paidThisVisit ? "paid" : "settled";
  if (busy?.kind === "wallet") return "wallet";
  if (busy?.kind === "sending") return "sending";
  if (reward && (reward.status === "allocating" || reward.status === "allocated")) return "sending";
  return "ready";
}

export type Chip = { label: string; of?: string; state: "pass" | "todo" | "fail" };

/** The wallet-history checks the study ran, as passed chips; none for a study open to any wallet. */
export function historyChips(activity: WalletActivity, eligibility: EligibilityRules): Chip[] {
  if (isAnyWallet(eligibility)) return [];
  const n = activity.interactionCount;
  return [
    { label: `${n} interaction${n === 1 ? "" : "s"} with ${eligibility.programLabel}`, state: "pass" },
    ...(activity.daysSinceLast !== null ? [{ label: `${activity.daysSinceLast} days inactive`, state: "pass" as const }] : []),
  ];
}

/** The interview's two checks as chips, failing ones with what was needed. */
export function interviewChips(check: CompletionCheck | null, criteria: CompletionCriteria): Chip[] {
  if (!check) {
    return [
      { label: `${formatDuration(criteria.minDurationSecs)} or more`, state: "todo" },
      { label: `${criteria.minUserTurns} answers or more`, state: "todo" },
    ];
  }
  const longEnough = check.durationSecs >= criteria.minDurationSecs;
  const enoughAnswers = check.userTurns >= criteria.minUserTurns;
  return [
    {
      label: formatDuration(check.durationSecs),
      of: longEnough ? undefined : `of ${formatDuration(criteria.minDurationSecs)}`,
      state: longEnough ? "pass" : "fail",
    },
    {
      label: `${check.userTurns} answer${check.userTurns === 1 ? "" : "s"}`,
      of: enoughAnswers ? undefined : `of ${criteria.minUserTurns}`,
      state: enoughAnswers ? "pass" : "fail",
    },
  ];
}
