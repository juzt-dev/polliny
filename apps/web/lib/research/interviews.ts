/**
 * Interviews of a study as the sponsor sees them. Pure and safe for client
 * bundles: the store row types are imported as types only.
 */
import type { Campaign, InterviewRecord } from "./contract";
import type { ParticipantRow, RewardRow, SessionRow } from "./store";
import { programName } from "./wizard";

/** What the sponsor reads in the status pill. */
export type InterviewStatus = "running" | "unclaimed" | "sending" | "paid" | "payout_failed" | "not_paid" | "ended";

/**
 * "P-1", "P-2"… per participant, by their first reservation among all of the
 * study's sessions (lapsed ones included, so a label never shifts on reload).
 */
function participantLabels(sessions: SessionRow[]): Map<string, string> {
  const first = new Map<string, string>();
  for (const s of sessions) {
    const at = first.get(s.participant_id);
    if (at === undefined || s.reserved_at < at) first.set(s.participant_id, s.reserved_at);
  }
  const order = [...first].sort(([pa, a], [pb, b]) => a.localeCompare(b) || pa.localeCompare(pb));
  return new Map(order.map(([id], n) => [id, `P-${n + 1}`]));
}

/**
 * Joins sessions, participants and rewards into the Interviews list, newest
 * first. Reservations that lapsed before a call started are left out: nobody
 * was interviewed and the place went back to the study. Records carry a
 * participant label, never a wallet.
 */
export function toInterviewRecords(
  sessions: SessionRow[],
  participants: ParticipantRow[],
  rewards: RewardRow[],
  now: number,
): InterviewRecord[] {
  const byParticipant = new Map(participants.map((p) => [p.id, p]));
  const bySession = new Map(rewards.filter((r) => r.session_id).map((r) => [r.session_id, r]));
  const labels = participantLabels(sessions);
  return sessions
    .filter((s) => {
      if (s.conversation_id) return true;
      if (s.status === "reserved") return new Date(s.expires_at).getTime() > now;
      return s.status !== "expired";
    })
    .sort((a, b) => b.reserved_at.localeCompare(a.reserved_at))
    .map((s): InterviewRecord => {
      const p = byParticipant.get(s.participant_id);
      const r = bySession.get(s.id);
      const a = p?.eligibility?.activity;
      return {
        id: s.id,
        label: labels.get(s.participant_id)!,
        state: s.status,
        callStarted: s.conversation_id !== null,
        startedAt: s.reserved_at,
        completedAt: s.completed_at,
        expiresAt: s.expires_at,
        completion: s.completion,
        activity: a ? { daysSinceLast: a.daysSinceLast, interactionCount: a.interactionCount } : null,
        transcript: s.transcript,
        reward: r
          ? {
              status: r.status,
              amountUnits: BigInt(r.amount_units).toString(),
              grossUnits: BigInt(r.gross_units).toString(),
              locked: r.lock_tx !== null,
              error: r.error,
            }
          : null,
      };
    });
}

export function interviewStatus(i: InterviewRecord): InterviewStatus {
  if (i.state === "reserved" || i.state === "in_progress") return "running";
  if (i.state === "rejected") return "not_paid";
  if (i.state === "expired") return "ended";
  if (!i.reward) return "unclaimed";
  if (i.reward.status === "paid") return "paid";
  if (i.reward.status === "failed") return "payout_failed";
  return "sending";
}

/** Findings are offered once this many interviews completed (any number once the study is closed). */
export const FINDINGS_AFTER = 3;

/**
 * Where a study stands. Money in USDC base units; the parts add up to the
 * gross budget reserved at publish: paid + sending + fee + held + left.
 */
export type StudyProgress = {
  max: number;
  completed: number;
  running: number;
  open: number;
  /** Rewards that reached participants. */
  paid: bigint;
  paidCount: number;
  /** Rewards on their way. */
  sending: bigint;
  /** Platform fee on the rewards paid or on their way. */
  fee: bigint;
  /** Places taken by running interviews, unclaimed or failed payouts. */
  held: bigint;
  /** Places still open; returned to the vault when the study closes. */
  left: bigint;
  budget: bigint;
};

export function studyProgress(c: Campaign, interviews: InterviewRecord[]): StudyProgress {
  const per = BigInt(c.grossUnitsPerReward);
  const p = { paid: 0n, paidCount: 0, sending: 0n, fee: 0n, held: 0n, completed: 0, running: 0 };
  for (const i of interviews) {
    const status = interviewStatus(i);
    if (status === "running") {
      p.running += 1;
      p.held += per;
    }
    if (i.state !== "completed") continue;
    p.completed += 1;
    const r = i.reward;
    if (!r || r.status === "failed") {
      p.held += per;
      continue;
    }
    const amount = BigInt(r.amountUnits);
    p.fee += BigInt(r.grossUnits) - amount;
    if (r.status === "paid") {
      p.paid += amount;
      p.paidCount += 1;
    } else p.sending += amount;
  }
  const open = Math.max(0, c.maxParticipants - p.completed - p.running);
  return { ...p, max: c.maxParticipants, open, left: per * BigInt(open), budget: BigInt(c.grossBudgetUnits) };
}

/**
 * What closing a study now does to its money. A reward is allocated on chain
 * once its lock went through; allocated rewards still pay out after the close.
 * Everything else the study holds goes back to the vault: open places, running
 * interviews and passed interviews whose reward was never allocated.
 */
export type ClosePreview = {
  returned: bigint;
  open: number;
  running: InterviewRecord[];
  /** Passed, but the reward was never allocated (not claimed, or the lock failed). */
  unpaid: InterviewRecord[];
  per: bigint;
  paid: bigint;
  paidCount: number;
  sending: bigint;
  sendingCount: number;
};

export function closePreview(c: Campaign, interviews: InterviewRecord[]): ClosePreview {
  const per = BigInt(c.grossUnitsPerReward);
  const running: InterviewRecord[] = [];
  const unpaid: InterviewRecord[] = [];
  let allocated = 0n;
  let paid = 0n;
  let paidCount = 0;
  let sending = 0n;
  let sendingCount = 0;
  for (const i of interviews) {
    if (interviewStatus(i) === "running") running.push(i);
    if (i.state !== "completed") continue;
    const r = i.reward;
    const onChain = r !== null && (r.status === "paid" || r.status === "allocated" || r.locked);
    if (!onChain) {
      unpaid.push(i);
      continue;
    }
    allocated += BigInt(r.grossUnits);
    if (r.status === "paid") {
      paid += BigInt(r.amountUnits);
      paidCount += 1;
    } else {
      sending += BigInt(r.amountUnits);
      sendingCount += 1;
    }
  }
  const taken = interviews.filter((i) => i.state === "completed").length + running.length;
  const left = BigInt(c.grossBudgetUnits) - allocated;
  return {
    returned: left > 0n ? left : 0n,
    open: Math.max(0, c.maxParticipants - taken),
    running,
    unpaid,
    per,
    paid,
    paidCount,
    sending,
    sendingCount,
  };
}

/** The transcript line a findings quote came from, and where in it, or null. */
export function quoteSpot(
  transcript: InterviewRecord["transcript"],
  quote: string,
): { line: number; start: number; end: number } | null {
  const needle = quote.trim().replace(/^["“”']+|["“”'.]+$/g, "").toLowerCase();
  if (!transcript || !needle) return null;
  let fallback: { line: number; start: number; end: number } | null = null;
  for (const [line, turn] of transcript.entries()) {
    const start = turn.message.toLowerCase().indexOf(needle);
    if (start < 0) continue;
    const spot = { line, start, end: start + needle.length };
    if (turn.role === "user") return spot;
    fallback ??= spot;
  }
  return fallback;
}

/** One published completion rule and how this interview did against it. */
export type InterviewCheck = { rule: string; value: string; result: "pass" | "fail" | "pending" };

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Minutes and seconds, e.g. "6 min 14 s". */
export function callLength(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const m = Math.floor(s / 60);
  if (m === 0) return `${s} s`;
  return s % 60 === 0 ? `${m} min` : `${m} min ${s % 60} s`;
}

/**
 * The four published checks: two from eligibility, two from completion. They match `checkEligibility`:
 * a wallet with no use of the program in the scanned window counts as inactive.
 */
export function interviewChecks(i: InterviewRecord, c: Campaign): InterviewCheck[] {
  const e = c.eligibility;
  const done = i.completion;
  const a = i.activity;
  const days = a?.daysSinceLast ?? null;
  return [
    {
      rule: `Inactive on ${programName(e.programLabel)} ${e.minInactiveDays}+ days`,
      value: !a ? "Not read" : days === null ? "No use found" : plural(days, "day"),
      result: !a ? "fail" : days === null || days >= e.minInactiveDays ? "pass" : "fail",
    },
    {
      rule: `At least ${plural(e.minInteractions, "past transaction")}`,
      value: a ? plural(a.interactionCount, "transaction") : "Not read",
      result: a ? (a.interactionCount >= e.minInteractions ? "pass" : "fail") : "fail",
    },
    {
      rule: `Interview at least ${callLength(c.completion.minDurationSecs)}`,
      value: done ? callLength(done.durationSecs) : "Not yet",
      result: done ? (done.durationSecs >= c.completion.minDurationSecs ? "pass" : "fail") : "pending",
    },
    {
      rule: `At least ${plural(c.completion.minUserTurns, "answer")}`,
      value: done ? plural(done.userTurns, "answer") : "Not yet",
      result: done ? (done.userTurns >= c.completion.minUserTurns ? "pass" : "fail") : "pending",
    },
  ];
}
