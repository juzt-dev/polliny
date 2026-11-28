import { KNOWN_PROGRAMS } from "@/lib/research/contract";
import { whyNotSolana } from "@/lib/research/wizard";

/**
 * The target programs of an analysis: the presets, or any program id the sponsor names.
 * Safe for client bundles; the analyze route and the wizard share these checks.
 */

/** Programs a study can target at once. */
export const MAX_TARGET_PROGRAMS = 4;
/** Longest name a sponsor can give a program (it is shown to participants). */
export const MAX_PROGRAM_NAME = 40;

/** Programs nearly every transaction calls: targeting one says nothing about a protocol. */
const SHARED_PROGRAMS: Record<string, string> = {
  "11111111111111111111111111111111": "the System Program",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "the Token Program",
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "the Token-2022 Program",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "the Associated Token Account Program",
  ComputeBudget111111111111111111111111111111: "the Compute Budget Program",
  MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "the Memo Program",
  Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo: "the Memo Program",
  Vote111111111111111111111111111111111111111: "the Vote Program",
};

export function sharedProgramIds(): string[] {
  return Object.keys(SHARED_PROGRAMS);
}

/** Why `id` cannot be a target program, or null when it can. */
export function whyNotProgramId(id: string): string | null {
  const notKey = whyNotSolana(id);
  if (notKey) return notKey === "Not a valid Solana address" ? "Not a valid program id" : notKey;
  const shared = SHARED_PROGRAMS[id];
  return shared ? `Almost every wallet calls ${shared}. Use your protocol's own program.` : null;
}

/** The name as it will be stored: trimmed, inner spaces collapsed. */
export function cleanProgramName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** The ids typed in one field: commas, spaces or new lines between them. */
export function splitProgramIds(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).filter(Boolean))];
}

/**
 * A one-line field's value after pasting lines between `before` and `after`: every line becomes
 * an item of one comma list, and a comma also separates them from the ids already there
 * ("a" + "\nb\nc" → "a, b, c"), since the line breaks that did are dropped.
 */
export function pasteAsList(before: string, pasted: string, after: string): string {
  const lines = pasted
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  return [before.replace(/[\s,;]+$/, ""), ...lines, after.replace(/^[\s,;]+/, "")].filter(Boolean).join(", ");
}

/** Why the typed ids cannot be the target, or null when they can. */
export function whyNotProgramIds(text: string): string | null {
  const ids = splitProgramIds(text);
  if (ids.length === 0) return "Enter a program id";
  if (ids.length > MAX_TARGET_PROGRAMS) return `Up to ${MAX_TARGET_PROGRAMS} programs`;
  for (const id of ids) {
    const why = whyNotProgramId(id);
    if (why) return ids.length === 1 ? why : `${id.length > 12 ? `${id.slice(0, 4)}…${id.slice(-4)}` : id}: ${why}`;
  }
  return null;
}

/**
 * Why the account at `id` cannot be called as a program, read from its metadata on `network`.
 * A pool, mint or wallet address has a valid key too, but no transaction can call it.
 */
export function whyNotDeployed(id: string, account: { executable: boolean } | null, network: string): string | null {
  const short = `${id.slice(0, 4)}…${id.slice(-4)}`;
  if (!account) return `Nothing is deployed at ${short} on ${network}. Check the program id.`;
  if (!account.executable) {
    return `${short} is an account (a pool, token or wallet), not a program. Use the id of the program that owns it.`;
  }
  return null;
}

const NAME_CHARS = /^[\p{L}\p{N}][\p{L}\p{N} .'&()/+-]*$/u;

/** Why `name` (already cleaned) cannot name a program, or null when it can. */
export function whyNotProgramName(name: string): string | null {
  if (!name) return "Name the program";
  if (name.length > MAX_PROGRAM_NAME) return `Up to ${MAX_PROGRAM_NAME} characters`;
  if (!NAME_CHARS.test(name)) return "Letters, numbers, spaces and . ' & ( ) / + - only";
  return null;
}

export type ProgramTarget = { programIds: string[]; programLabel: string };

/**
 * Checks an analyze request's `programIds` and optional `programLabel`. Presets carry their own
 * label; any other program must be named, since the name is what participants read.
 */
export function programTarget(programIds: unknown, programLabel: unknown): ProgramTarget | { error: string } {
  if (!Array.isArray(programIds) || programIds.length === 0 || programIds.length > MAX_TARGET_PROGRAMS) {
    return { error: `pick 1 to ${MAX_TARGET_PROGRAMS} programs` };
  }
  const ids: string[] = [];
  for (const raw of programIds) {
    const id = typeof raw === "string" ? raw.trim() : "";
    const why = whyNotProgramId(id);
    if (why) return { error: `program ${id.slice(0, 44) || "(empty)"}: ${why}` };
    if (!ids.includes(id)) ids.push(id);
  }
  if (programLabel !== undefined && programLabel !== null) {
    if (typeof programLabel !== "string") return { error: "programLabel must be a string" };
    const name = cleanProgramName(programLabel);
    const why = whyNotProgramName(name);
    if (why) return { error: `programLabel: ${why}` };
    return { programIds: ids, programLabel: name };
  }
  const label = presetLabel(ids);
  if (label === null) return { error: "programLabel is required for a program outside the presets" };
  return { programIds: ids, programLabel: label };
}

/** The name presets get when the sponsor gives none ("Raydium AMM v4 + Orca Whirlpools"); null if any id is not a preset. */
export function presetLabel(ids: string[]): string | null {
  const known = ids.map((id) => KNOWN_PROGRAMS.find((p) => p.id === id));
  if (ids.length === 0 || known.some((p) => !p)) return null;
  return known.map((p) => p!.label).join(" + ");
}
