import { internalError, jsonError } from "@/lib/http";
import { requireParticipant } from "@/lib/research/auth";
import { noStore } from "@/lib/research/routes";
import { ClaimError, prepareRegistration } from "@/lib/research/settlement";
import { listCampaignSessions } from "@/lib/research/store";

/**
 * `POST /api/research/rewards/prepare-registration` (Bearer) → `{ registered, dripTx }`.
 * Devnet only: a participant with a passed interview and too little SOL to
 * sign `register_agent` gets a small, capped SOL top-up from the verifier,
 * once per wallet (409 after that).
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    const passed = (await listCampaignSessions(participant.campaign_id)).some(
      (s) => s.participant_id === participant.id && s.status === "completed" && s.completion?.passed,
    );
    if (!passed) return jsonError(403, "complete the interview first");
    return Response.json(await prepareRegistration(participant.wallet), { headers: noStore });
  } catch (err) {
    if (err instanceof ClaimError) return jsonError(err.status, err.message);
    return internalError("research/prepare-registration", err);
  }
}
