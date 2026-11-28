/**
 * Script and timeline for the hero's animated "Example session" panel.
 * Pure data plus pure functions, so the client component only maps a clock to a frame.
 */

/** Length of one full walkthrough, in ms, before it loops. */
export const LOOP_MS = 22_000;

/** How long an amount takes to count up from 0.00 once its line appears, in ms. */
export const COUNT_MS = 900;

/** Delay between two words of a spoken caption appearing, in ms. */
export const WORD_MS = 85;

/** Length of the example call, in seconds, shown as the call clock runs and when it ends. */
export const CALL_SECONDS = 6 * 60 + 12;

/** Index of a step in STEPS. */
export type StepIndex = 0 | 1 | 2 | 3;

/**
 * One line of the panel: a check, a spoken turn, Claude's finding, a payment row or a note.
 * `amount` (USDC) counts up when the line appears.
 */
export type SessionLine = {
  who?: "agent" | "wallet" | "claude";
  text: string;
  amount?: number;
};

/** A phase of the session, active from `start` up to (not including) `end`, in ms; one line every `pace` ms. */
export type Step = {
  label: string;
  start: number;
  end: number;
  pace: number;
  lines: SessionLine[];
  key: string;
};

/** The four phases, contiguous and tiling 0..LOOP_MS. */
export const STEPS: readonly Step[] = [
  {
    label: "Verify",
    start: 0,
    end: 3000,
    pace: 750,
    lines: [
      { text: "3TRr…z58G signed the challenge" },
      { text: "Swapped on Jupiter 41 times, none since March" },
      { text: "Eligible for this study" },
    ],
    key: "Wallet signed, eligible",
  },
  {
    label: "Interview",
    start: 3000,
    end: 11_000,
    pace: 2000,
    lines: [
      { who: "agent", text: "You swapped on Jupiter every week until March. What changed?" },
      { who: "wallet", text: "Fees got hard to predict. A few swaps cost me more than I expected." },
      { who: "agent", text: "That makes sense. What would bring you back?" },
      { who: "wallet", text: "Honestly? Seeing the real cost before I sign." },
    ],
    key: "6 min voice interview with Polliny",
  },
  {
    label: "Check",
    start: 11_000,
    end: 16_500,
    pace: 700,
    lines: [
      { text: "Ended normally" },
      { text: "At least 5 minutes" },
      { text: "At least 4 answers" },
      { who: "claude", text: "Unpredictable fees" },
    ],
    key: "Criteria met · finding for the sponsor",
  },
  {
    label: "Paid",
    start: 16_500,
    end: LOOP_MS,
    pace: 800,
    lines: [
      { text: "Lock · 4xQe…9mTd" },
      { text: "Release · 7bVn…2kLs" },
      { text: "USDC to 3TRr…z58G", amount: 5 },
    ],
    key: "+5.00 USDC paid",
  },
];

/** Claude's quote for the Check step, matched word for word to the transcript. */
export const FINDING_QUOTE = "A few swaps cost me more than I expected.";

/**
 * What the panel shows: the active step, how many of its lines are visible,
 * how far into the step it is (`at`, ms) and its progress (`progress`, 0..1).
 */
export type Frame = { step: StepIndex; shown: number; at: number; progress: number; done: boolean };

const wrap = (ms: number) => ((ms % LOOP_MS) + LOOP_MS) % LOOP_MS;

/** Maps elapsed time to a frame; wraps every LOOP_MS so long-running pages never drift. */
export function frameAt(ms: number): Frame {
  const t = wrap(ms);
  const index = STEPS.findIndex((s) => t >= s.start && t < s.end);
  const step = STEPS[index];
  const at = t - step.start;
  const shown = Math.min(step.lines.length, 1 + Math.floor(at / step.pace));
  return { step: index as StepIndex, shown, at, progress: at / (step.end - step.start), done: false };
}

/** When line `i` of `step` appears, in loop ms. */
export function lineStart(step: StepIndex, i: number): number {
  return STEPS[step].start + i * STEPS[step].pace;
}

/**
 * `amount` as shown `ms` into the loop, for a line that appears at `appearedAt` (loop ms):
 * "0.00" until then, easing up over COUNT_MS, then the full amount.
 */
export function countUp(amount: number, ms: number, appearedAt: number): string {
  const linear = Math.min(1, Math.max(0, (wrap(ms) - appearedAt) / COUNT_MS));
  const eased = 1 - (1 - linear) ** 3;
  return (amount * eased).toFixed(2);
}

/** How many words of `text` are visible `ms` after the caption starts: one at once, then one per WORD_MS. */
export function wordsShown(text: string, ms: number): number {
  const total = text.split(" ").length;
  return Math.min(total, 1 + Math.max(0, Math.floor(ms / WORD_MS)));
}

/** The call clock as "mm:ss" for interview progress 0..1, ending on CALL_SECONDS. */
export function callClock(progress: number): string {
  const s = Math.round(CALL_SECONDS * Math.min(1, Math.max(0, progress)));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The interview with sound: one clip per spoken turn, generated with ElevenLabs voices
 * (Polliny: Wren; participant: Eric), played in order. Their text is STEPS[1].lines.
 */
export const VOICE_CLIPS = [
  "/landing/audio/turn-1.mp3",
  "/landing/audio/turn-2.mp3",
  "/landing/audio/turn-3.mp3",
  "/landing/audio/turn-4.mp3",
] as const;

/** Length of all clips together, rounded, for the Listen button. */
export const VOICE_SECONDS = 16;

/**
 * The frame while a clip plays: turn `turn` (0-based) of the Interview, `played` (0..1) of the way
 * through its clip. Words light up in step with the audio; the call clock follows overall progress.
 */
export function audioFrame(turn: number, played: number): Frame {
  const step = STEPS[1];
  const i = Math.min(step.lines.length - 1, Math.max(0, turn));
  const p = Math.min(1, Math.max(0, played));
  const words = step.lines[i].text.split(" ").length;
  const lit = Math.max(1, Math.ceil(p * words));
  return {
    step: 1,
    shown: i + 1,
    at: i * step.pace + (lit - 1) * WORD_MS,
    progress: (i + p) / step.lines.length,
    done: false,
  };
}

/** Static end state (every Paid line shown, every step done), for reduced-motion users. */
export const FINAL_FRAME: Frame = {
  step: 3,
  shown: STEPS[3].lines.length,
  at: STEPS[3].end - STEPS[3].start,
  progress: 1,
  done: true,
};
