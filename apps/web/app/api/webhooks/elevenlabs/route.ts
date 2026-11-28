import { createHash } from "node:crypto";
import { internalError, jsonError } from "@/lib/http";
import { elevenLabsConfig, parseConversation, verifyWebhook } from "@/lib/research/elevenlabs";
import { applyConversation } from "@/lib/research/service";
import { forgetWebhookEvent, getSessionByConversation, recordWebhookEvent } from "@/lib/research/store";

/**
 * `POST /api/webhooks/elevenlabs`: post-call transcription webhook.
 * 1. HMAC (ElevenLabs-Signature) over the raw body, else 401.
 * 2. Dedupe on a hash of the signed body (retries resend it unchanged).
 * 3. Apply only to the session the conversation id was bound to, for our agent.
 * Unknown conversations and other event types answer 200 so they are not retried.
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.ELEVENLABS_WEBHOOK_SECRET?.trim();
  const cfg = elevenLabsConfig();
  if (!secret || !cfg) return jsonError(503, "webhook not configured");

  const raw = await request.text();
  const check = verifyWebhook(raw, request.headers.get("elevenlabs-signature"), secret);
  if (!check.ok) return jsonError(check.status, check.error);
  if (check.event.type !== "post_call_transcription") return Response.json({ ok: true, ignored: check.event.type });

  const conv = parseConversation(check.event.data);
  if (!conv) return jsonError(400, "missing conversation fields");

  const eventId = createHash("sha256").update(raw).digest("hex");
  try {
    if (!(await recordWebhookEvent(eventId, conv.conversationId))) {
      return Response.json({ ok: true, duplicate: true });
    }
    try {
      const session = await getSessionByConversation(conv.conversationId);
      if (!session) {
        // Not bound (yet): the participant's sync will fetch it from the API later.
        console.warn(`[webhooks/elevenlabs] no session bound to ${conv.conversationId}`);
        await forgetWebhookEvent(eventId);
        return Response.json({ ok: true, unbound: true });
      }
      const result = await applyConversation(session, conv, cfg.agentId);
      return Response.json({ ok: true, applied: result.applied, ...(result.applied ? {} : { reason: result.reason }) });
    } catch (err) {
      // Let ElevenLabs retry: forget the event so the retry is not a duplicate.
      await forgetWebhookEvent(eventId).catch(() => {});
      throw err;
    }
  } catch (err) {
    return internalError("webhooks/elevenlabs", err);
  }
}
