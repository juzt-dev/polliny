import { createHmac, timingSafeEqual } from "node:crypto";
import type { CompletionCheck, CompletionCriteria } from "@/lib/research/contract";

/**
 * ElevenLabs Agents integration (server side): signed session URLs, post-call
 * webhook authentication, the authoritative conversation fetch, and the
 * objective completion check.
 *
 * Trust boundary: a "finished" event from the browser is never trusted. A
 * session completes only from (a) a post-call webhook whose HMAC verifies with
 * ELEVENLABS_WEBHOOK_SECRET, or (b) a conversation fetched from the
 * ElevenLabs API with our own key. Either way the conversation id must have
 * been bound to the participant's session beforehand and its agent id must be
 * ours.
 */

const API = "https://api.elevenlabs.io";
/** Same tolerance as the official SDK's constructEvent. */
export const WEBHOOK_TOLERANCE_SECONDS = 30 * 60;

export type TranscriptTurn = { role: "user" | "agent"; message: string; timeInCallSecs: number | null };

/** The conversation fields we use, from either the webhook or the GET API. */
export type Conversation = {
  conversationId: string;
  agentId: string;
  status: string;
  durationSecs: number;
  transcript: TranscriptTurn[];
  dynamicVariables: Record<string, unknown>;
};

export function elevenLabsConfig(): { apiKey: string; agentId: string } | null {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const agentId = process.env.ELEVENLABS_AGENT_ID?.trim();
  return apiKey && agentId ? { apiKey, agentId } : null;
}

/** A short-lived signed WebSocket URL for a private agent. */
export async function getSignedUrl(
  cfg: { apiKey: string; agentId: string },
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const url = `${API}/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(cfg.agentId)}`;
  const res = await fetchImpl(url, { headers: { "xi-api-key": cfg.apiKey }, cache: "no-store" });
  if (!res.ok) throw new Error(`ElevenLabs signed URL failed (${res.status})`);
  const body = (await res.json()) as { signed_url?: unknown };
  if (typeof body.signed_url !== "string") throw new Error("ElevenLabs signed URL missing");
  return body.signed_url;
}

/** GET /v1/convai/conversations/{id} with our key; null on 404. */
export async function fetchConversation(
  cfg: { apiKey: string },
  conversationId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Conversation | null> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(conversationId)) return null;
  const res = await fetchImpl(`${API}/v1/convai/conversations/${conversationId}`, {
    headers: { "xi-api-key": cfg.apiKey },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`ElevenLabs conversation fetch failed (${res.status})`);
  return parseConversation(await res.json());
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Normalizes a conversation object (webhook `data` or GET response). */
export function parseConversation(raw: unknown): Conversation | null {
  const data = asRecord(raw);
  if (typeof data.conversation_id !== "string" || typeof data.agent_id !== "string") return null;
  const metadata = asRecord(data.metadata);
  const transcript: TranscriptTurn[] = [];
  if (Array.isArray(data.transcript)) {
    for (const item of data.transcript) {
      const turn = asRecord(item);
      if ((turn.role === "user" || turn.role === "agent") && typeof turn.message === "string") {
        transcript.push({
          role: turn.role,
          message: turn.message,
          timeInCallSecs: typeof turn.time_in_call_secs === "number" ? turn.time_in_call_secs : null,
        });
      }
    }
  }
  const init = asRecord(data.conversation_initiation_client_data);
  return {
    conversationId: data.conversation_id,
    agentId: data.agent_id,
    status: typeof data.status === "string" ? data.status : "unknown",
    durationSecs: typeof metadata.call_duration_secs === "number" ? metadata.call_duration_secs : 0,
    transcript,
    dynamicVariables: asRecord(init.dynamic_variables),
  };
}

export type WebhookCheck =
  | { ok: true; event: { type: string; eventTimestamp: number | null; data: unknown } }
  | { ok: false; status: number; error: string };

/**
 * Verifies `ElevenLabs-Signature: t={unix},v0={hex hmac_sha256(secret, "{t}.{rawBody}")}`
 * (the scheme of the official SDK's webhooks.constructEvent) with a
 * constant-time compare, rejects stale or far-future timestamps, then parses.
 */
export function verifyWebhook(
  rawBody: string,
  header: string | null,
  secret: string,
  nowUnix = Math.floor(Date.now() / 1000),
): WebhookCheck {
  if (!header) return { ok: false, status: 401, error: "missing signature" };
  const parts = header.split(",").map((p) => p.trim());
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const v0 = parts.find((p) => p.startsWith("v0="))?.slice(3);
  if (!t || !/^\d{1,12}$/.test(t) || !v0 || !/^[0-9a-f]{64}$/.test(v0)) {
    return { ok: false, status: 401, error: "malformed signature" };
  }
  const ts = Number(t);
  if (nowUnix - ts > WEBHOOK_TOLERANCE_SECONDS || ts - nowUnix > 300) {
    return { ok: false, status: 401, error: "stale signature" };
  }
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest();
  const given = Buffer.from(v0, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, status: 401, error: "invalid signature" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { ok: false, status: 400, error: "invalid JSON" };
  }
  const body = asRecord(parsed);
  if (typeof body.type !== "string") return { ok: false, status: 400, error: "missing type" };
  return {
    ok: true,
    event: {
      type: body.type,
      eventTimestamp: typeof body.event_timestamp === "number" ? body.event_timestamp : null,
      data: body.data,
    },
  };
}

/**
 * Objective completion: the call ended normally ("done"), lasted at least
 * the published minimum, and the participant spoke at least the published
 * number of non-empty turns. Content and sentiment are never evaluated.
 */
export function checkCompletion(conv: Conversation, criteria: CompletionCriteria): CompletionCheck {
  const userTurns = conv.transcript.filter((t) => t.role === "user" && t.message.trim().length > 0).length;
  const reasons: string[] = [];
  if (conv.status !== "done") reasons.push(`conversation status is "${conv.status}", not "done"`);
  if (conv.durationSecs < criteria.minDurationSecs) {
    reasons.push(`call lasted ${conv.durationSecs}s; the minimum is ${criteria.minDurationSecs}s`);
  }
  if (userTurns < criteria.minUserTurns) {
    reasons.push(`participant spoke ${userTurns} time(s); the minimum is ${criteria.minUserTurns}`);
  }
  return { passed: reasons.length === 0, durationSecs: conv.durationSecs, userTurns, reasons };
}

/** Terminal ElevenLabs statuses: anything else may still change. */
export function isFinal(status: string): boolean {
  return status === "done" || status === "failed";
}
