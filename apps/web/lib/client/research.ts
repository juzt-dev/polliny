"use client";

import { utils } from "@anchor-lang/core";
import { useSyncExternalStore } from "react";
import type { RewardView, VerifyResult } from "@/lib/research/contract";

/**
 * Browser helpers for the research pages. Sponsor calls ride on the
 * `polliny_sponsor` session cookie; participant calls carry the bearer token
 * from `/api/research/participants/verify`, kept per campaign in
 * sessionStorage (never localStorage: it should not outlive the tab).
 */

/** A failed API call with its HTTP status and JSON body. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Reads and edits give up after this long, so a hung request cannot hold up what waits on it
 * (the draft's save queue). POST actions (wallet scans, drafting, findings, chain transactions)
 * can take longer and are not cut off: a client-side timeout there would report a failure for
 * work the server may still finish.
 */
const REQUEST_TIMEOUT_MS = 20_000;

/** The deadline's abort (headers or body), as text the pages can show as is. */
function readable(err: unknown): unknown {
  return err instanceof DOMException && err.name === "TimeoutError"
    ? new Error("The server did not answer in time. Try again.")
    : err;
}

async function request<T>(
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: {
        ...headers,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: method.toUpperCase() === "POST" ? undefined : AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw readable(err);
  }
  const data = (await res.json().catch((err: unknown) => {
    // A body cut off by the deadline is a failed request, not an empty answer.
    if (readable(err) !== err) throw readable(err);
    return {};
  })) as Record<string, unknown>;
  if (!res.ok) {
    const message = typeof data.error === "string" ? data.error : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, data);
  }
  return data as T;
}

/** Sponsor (cookie) or public call. */
export function researchApi<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(method, path, body);
}

const tokenKey = (campaignId: string) => `polliny.research.${campaignId}`;

export type StoredParticipant = { token: string; wallet: string; verify: VerifyResult };

export function loadParticipant(campaignId: string): StoredParticipant | null {
  try {
    const raw = sessionStorage.getItem(tokenKey(campaignId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredParticipant>;
    return typeof parsed.token === "string" &&
      typeof parsed.wallet === "string" &&
      typeof parsed.verify === "object" &&
      parsed.verify !== null
      ? { token: parsed.token, wallet: parsed.wallet, verify: parsed.verify }
      : null;
  } catch {
    return null;
  }
}

export function saveParticipant(campaignId: string, value: StoredParticipant | null): void {
  try {
    if (value) sessionStorage.setItem(tokenKey(campaignId), JSON.stringify(value));
    else sessionStorage.removeItem(tokenKey(campaignId));
  } catch {
    // Storage blocked: the participant signs the challenge again on reload.
  }
}

/** Participant call with the campaign's bearer token. */
export function participantApi<T>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  return request<T>(method, path, body ?? (method === "GET" ? undefined : {}), {
    authorization: `Bearer ${token}`,
  });
}

/** Base58 signature of a UTF-8 message by the connected wallet. */
export async function signText(
  signMessage: (message: Uint8Array) => Promise<Uint8Array>,
  message: string,
): Promise<string> {
  const signature = await signMessage(new TextEncoder().encode(message));
  return utils.bytes.bs58.encode(signature);
}

/** "12.5" style input → base units, or null when malformed. */
export function usdToUnits(value: string): bigint | null {
  const v = value.trim();
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(v)) return null;
  const [whole, frac = ""] = v.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"));
}

/** Base units → "12.5" (no thousands separators, for inputs and deposits). */
export function unitsToUsd(units: string | bigint): string {
  const value = BigInt(units);
  const whole = value / 1_000_000n;
  const frac = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

export function isRewardView(value: unknown): value is RewardView {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as RewardView).status === "string" &&
    typeof (value as RewardView).amountUnits === "string"
  );
}

const noopSubscribe = () => () => {};

/** False during SSR and hydration, true afterwards: gates reads of browser-only storage. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** "3 days ago" style relative age of an ISO date. */
export function daysAgo(iso: string | null): string {
  if (!iso) return "never";
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days <= 0) return "today";
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}
