import { internalError, jsonError } from "@/lib/http";
import { requireParticipant } from "@/lib/research/auth";
import { noStore } from "@/lib/research/routes";
import { sessionView } from "@/lib/research/service";
import { getSession } from "@/lib/research/store";

/** `GET /api/research/interviews/:sessionId` (Bearer, own session) → SessionView. */
export async function GET(request: Request, { params }: { params: Promise<{ sessionId: string }> }): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    const session = await getSession((await params).sessionId);
    if (!session || session.participant_id !== participant.id) return jsonError(404, "session not found");
    return Response.json(await sessionView(session), { headers: noStore });
  } catch (err) {
    return internalError("research/session", err);
  }
}
