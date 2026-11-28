import { PublicKey } from "@solana/web3.js";
import {
  type Campaign,
  MAX_PARTICIPANTS,
  MAX_REWARD_USD,
  type Snapshot,
  type WalletActivity,
} from "@/lib/research/contract";

/**
 * Pure helpers for the new-study wizard (cohort lines, the signal, the draft form).
 * Safe for client bundles.
 */

/** Fewer stopped wallets than this is too thin a signal to draft a study from. */
export const MIN_STOPPED = 5;

export type SkippedLine = { line: number; text: string; reason: string };

export type CohortCheck = {
  /** Usable wallets, in paste order, without duplicates. */
  wallets: string[];
  /** Non-empty lines pasted. */
  lines: number;
  skipped: SkippedLine[];
};

const BASE58_CHARS = /^[1-9A-HJ-NP-Za-km-z]+$/;

/** The address-like cell of a pasted line: a plain address, or a CSV/TSV row holding one. */
function cellOf(raw: string): string {
  const cells = raw
    .split(/[\s,;]+/)
    .map((c) => c.replace(/^["']+|["']+$/g, ""))
    .filter(Boolean);
  return cells.find((c) => c.length >= 32 && c.length <= 44 && BASE58_CHARS.test(c)) ?? cells[0] ?? "";
}

/** Why `value` is not a Solana address, or null when it is one. */
export function whyNotSolana(value: string): string | null {
  if (/^0x[0-9a-f]{40}$/i.test(value)) return "An Ethereum address, not Solana";
  if (!/^[0-9A-Za-z]+$/.test(value)) return "Not a Solana address";
  if (value.length < 32) return "Too short to be an address";
  if (value.length > 44) return "Too long to be an address";
  if (!BASE58_CHARS.test(value)) return "Has letters Solana addresses never use (0, O, I or l)";
  try {
    if (new PublicKey(value).toBase58() === value) return null;
  } catch {
    // Falls through: decodes to the wrong number of bytes.
  }
  return "Not a valid Solana address";
}

/** Checks a pasted cohort line by line; line numbers match the textarea (blank lines count, are not reported). */
export function checkCohortLines(text: string): CohortCheck {
  const wallets: string[] = [];
  const firstLine = new Map<string, number>();
  const skipped: SkippedLine[] = [];
  let lines = 0;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const value = cellOf(raw.trim());
    if (!value) return;
    lines += 1;
    const reason = whyNotSolana(value);
    if (reason) return skipped.push({ line, text: value, reason });
    const seen = firstLine.get(value);
    if (seen !== undefined) return skipped.push({ line, text: value, reason: `Same wallet as line ${seen}` });
    firstLine.set(value, line);
    wallets.push(value);
  });
  return { wallets, lines, skipped };
}

/** The pasted text without the given lines (1-based). */
export function withoutLines(text: string, drop: number[]): string {
  const gone = new Set(drop);
  return text
    .split(/\r?\n/)
    .filter((_, i) => !gone.has(i + 1))
    .join("\n");
}

/** "Jupiter Aggregator v6" → "Jupiter"; "Raydium AMM v4 + Orca Whirlpools" → "Raydium AMM + Orca Whirlpools". */
export function programName(label: string): string {
  return label
    .split(" + ")
    .map((p) => p.replace(/\s+v\d+$/i, "").replace(/\s+Aggregator$/i, ""))
    .join(" + ");
}

export type WalletGroups = {
  /** Used the program, last use at least `inactivityDays` ago. */
  stopped: WalletActivity[];
  /** Used the program within the window. */
  active: WalletActivity[];
  /** Read fine, no use found among the transactions read. */
  none: WalletActivity[];
  /** Could not be read. */
  unreadable: WalletActivity[];
};

/** Splits a snapshot's wallets the way the cohort metrics count them. */
export function groupWallets(snapshot: Snapshot): WalletGroups {
  const days = snapshot.metrics.inactivityDays;
  const g: WalletGroups = { stopped: [], active: [], none: [], unreadable: [] };
  for (const w of snapshot.wallets) {
    if (w.error) g.unreadable.push(w);
    else if (w.interactionCount === 0 || w.daysSinceLast === null) g.none.push(w);
    else if (w.daysSinceLast >= days) g.stopped.push(w);
    else g.active.push(w);
  }
  g.stopped.sort((a, b) => (b.daysSinceLast ?? 0) - (a.daysSinceLast ?? 0));
  g.active.sort((a, b) => (a.daysSinceLast ?? 0) - (b.daysSinceLast ?? 0));
  return g;
}

/** Median rounded to a whole number; null for no values. */
export function wholeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

/** 180 → "3", 150 → "2.5", 95 → "1.58". Two decimals keep every whole second count exact through minutesToSecs. */
export function secsToMinutes(secs: number): string {
  return String(Math.round((secs / 60) * 100) / 100);
}

/** "3" → 180, "2.5" → 150; null when not a positive number. */
export function minutesToSecs(text: string): number | null {
  if (!/^\d+(\.\d+)?$/.test(text.trim())) return null;
  const secs = Math.round(Number(text) * 60);
  return secs > 0 ? secs : null;
}

/** "5" or "2.50" → USDC base units; null for anything else (more than 6 decimals included). */
export function usdUnits(text: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(text.trim());
  if (!m) return null;
  return BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0"));
}

/** 5000000 → "5.00", 2500000 → "2.50", 1234567 → "1.234567". */
function unitsText(units: string): string {
  const v = BigInt(units);
  const frac = (v % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "").padEnd(2, "0");
  return `${v / 1_000_000n}.${frac}`;
}

/** The draft step's form, as typed. Questions carry a stable id for list keys and reordering. */
export type DraftForm = {
  rewardUsd: string;
  places: string;
  inactiveDays: string;
  minTx: string;
  opening: string;
  questions: { id: number; text: string }[];
  minutes: string;
  answers: string;
  title: string;
  objective: string;
};

export type DraftErrors = Partial<Record<keyof DraftForm, string>>;

export const MAX_QUESTIONS = 8;

export function draftForm(c: Campaign): DraftForm {
  return {
    rewardUsd: unitsText(c.rewardUnits),
    places: String(c.maxParticipants),
    inactiveDays: String(c.eligibility.minInactiveDays),
    minTx: String(c.eligibility.minInteractions),
    opening: c.interviewGuide.openingQuestion,
    questions: c.interviewGuide.questions.map((text, id) => ({ id, text })),
    minutes: secsToMinutes(c.completion.minDurationSecs),
    answers: String(c.completion.minUserTurns),
    title: c.title,
    objective: c.objective,
  };
}

const whole = (text: string, lo: number, hi: number): number | null => {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n >= lo && n <= hi ? n : null;
};

const questionTexts = (f: DraftForm) => f.questions.map((q) => q.text.trim()).filter(Boolean);

/** Field errors, with the same limits the server applies to a draft edit. */
export function checkDraft(f: DraftForm, scanLimit: number): DraftErrors {
  const e: DraftErrors = {};
  const reward = usdUnits(f.rewardUsd);
  if (reward === null || reward <= 0n) e.rewardUsd = "An amount in USDC, like 5 or 2.50";
  else if (reward > BigInt(MAX_REWARD_USD) * 1_000_000n) e.rewardUsd = `At most ${MAX_REWARD_USD} USDC`;
  if (whole(f.places, 1, MAX_PARTICIPANTS) === null) e.places = `A whole number, 1 to ${MAX_PARTICIPANTS}`;
  if (whole(f.inactiveDays, 0, 365) === null) e.inactiveDays = "A whole number of days, 0 to 365";
  if (whole(f.minTx, 0, scanLimit) === null) e.minTx = `A whole number, 0 to ${scanLimit} (the transactions read)`;
  if (!f.opening.trim()) e.opening = "Write what the interviewer says first";
  else if (f.opening.trim().length > 400) e.opening = "Keep it under 400 characters";
  const qs = questionTexts(f);
  if (qs.length === 0) e.questions = "Add at least one question";
  else if (qs.some((q) => q.length > 400)) e.questions = "Keep each question under 400 characters";
  const secs = minutesToSecs(f.minutes);
  if (secs === null || secs < 30 || secs > 900) e.minutes = "Between 0.5 and 15 minutes";
  if (whole(f.answers, 1, 20) === null) e.answers = "A whole number, 1 to 20";
  if (!f.title.trim()) e.title = "Give the study a title";
  else if (f.title.trim().length > 120) e.title = "Keep it under 120 characters";
  if (!f.objective.trim()) e.objective = "Say what you want to learn";
  else if (f.objective.trim().length > 600) e.objective = "Keep it under 600 characters";
  return e;
}

/**
 * The PATCH body for what changed since `saved`, or null when nothing did. Only call it on a
 * form without errors. Reward and places are sent only when they changed: once the budget is
 * reserved on chain the server refuses any request that carries them.
 */
export function draftPatch(f: DraftForm, saved: Campaign): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  const title = f.title.trim();
  const objective = f.objective.trim();
  if (title !== saved.title) patch.title = title;
  if (objective !== saved.objective) patch.objective = objective;

  const g = saved.interviewGuide;
  const opening = f.opening.trim();
  const questions = questionTexts(f);
  if (opening !== g.openingQuestion || questions.join("\n") !== g.questions.join("\n")) {
    patch.interviewGuide = { openingQuestion: opening, questions, followUpRules: g.followUpRules, avoid: g.avoid };
  }

  const secs = minutesToSecs(f.minutes);
  const turns = Number(f.answers);
  if (secs !== saved.completion.minDurationSecs || turns !== saved.completion.minUserTurns) {
    patch.completion = { minDurationSecs: secs, minUserTurns: turns };
  }

  const days = Number(f.inactiveDays);
  const minTx = Number(f.minTx);
  if (days !== saved.eligibility.minInactiveDays || minTx !== saved.eligibility.minInteractions) {
    patch.eligibility = { minInactiveDays: days, minInteractions: minTx };
  }

  if (usdUnits(f.rewardUsd)?.toString() !== saved.rewardUnits) patch.rewardUsd = f.rewardUsd.trim();
  if (Number(f.places) !== saved.maxParticipants) patch.maxParticipants = Number(f.places);

  return Object.keys(patch).length > 0 ? patch : null;
}
