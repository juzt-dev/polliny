import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { requireParticipant } from "@/lib/research/auth";
import { noStore } from "@/lib/research/routes";
import { getSession, bindConversation } from "@/lib/research/store";

/** A started interview keeps its slot this long (covers a long call and the webhook delay). */
const INTERVIEW_LEASE_SECONDS = 60 * 60;

/**
 * `POST /api/research/interviews/:sessionId/bind { conversationId }` (Bearer)
 * ties the ElevenLabs conversation to the participant's reserved session,
 * once. Completion is later accepted only for this conversation id.
 */
export async function POST(request: Request, { params }: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    const session = await getSession((await params).sessionId);
    if (!session || session.participant_id !== participant.id) return jsonError(404, "session not found");
    const body = await readJsonObject(request);
    const conversationId = typeof body?.conversationId === "string" ? body.conversationId : "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(conversationId)) return jsonError(400, "invalid conversationId");
    if (session.conversation_id === conversationId) return Response.json({ ok: true }, { headers: noStore });
    if (session.conversation_id) return jsonError(409, "this session is already bound to another conversation");
    if (new Date(session.expires_at).getTime() < Date.now()) return jsonError(409, "the reservation expired; start again");
    const bound = await bindConversation(session.id, conversationId, INTERVIEW_LEASE_SECONDS);
    if (!bound) return jsonError(409, "could not bind this conversation");
    return Response.json({ ok: true }, { headers: noStore });
  } catch (err) {
    return internalError("research/bind", err);
  }
}
