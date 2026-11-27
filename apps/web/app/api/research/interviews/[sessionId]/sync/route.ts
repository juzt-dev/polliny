import { internalError, jsonError } from "@/lib/http";
import { requireParticipant } from "@/lib/research/auth";
import { elevenLabsConfig, fetchConversation } from "@/lib/research/elevenlabs";
import { noStore } from "@/lib/research/routes";
import { applyConversation, sessionView } from "@/lib/research/service";
import { getSession } from "@/lib/research/store";

/**
 * `POST /api/research/interviews/:sessionId/sync` (Bearer) → SessionView.
 * Pulls the bound conversation from the ElevenLabs API with the server's key
 * (authoritative, same rules as the webhook). Lets local and webhook-less
 * deployments complete sessions; the browser's own "ended" signal is never used.
 */
export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    let session = await getSession((await params).sessionId);
    if (!session || session.participant_id !== participant.id) return jsonError(404, "session not found");
    const cfg = elevenLabsConfig();
    if (!cfg) return jsonError(503, "voice interviews are not configured");

    if (session.conversation_id && (session.status === "in_progress" || session.status === "expired" || session.status === "reserved")) {
      const conv = await fetchConversation(cfg, session.conversation_id);
      if (conv) {
        const result = await applyConversation(session, conv, cfg.agentId);
        if (result.applied) session = result.session;
        else if (result.reason !== "not_final") {
          console.warn(`[research/sync] session ${session.id} not applied: ${result.reason}`);
          session = (await getSession(session.id)) ?? session;
        }
      }
    }
    return Response.json(await sessionView(session), { headers: noStore });
  } catch (err) {
    return internalError("research/sync", err);
  }
}
