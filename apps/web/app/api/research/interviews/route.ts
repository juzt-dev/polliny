import { fetchStudy } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { requireParticipant } from "@/lib/research/auth";
import type { InterviewStart } from "@/lib/research/contract";
import { elevenLabsConfig, getSignedUrl } from "@/lib/research/elevenlabs";
import { noStore } from "@/lib/research/routes";
import { interviewVariables } from "@/lib/research/service";
import {
  SlotError,
  type SessionRow,
  getCampaign,
  getSession,
  listParticipantSessions,
  pickRestorableSession,
  reserveSlot,
} from "@/lib/research/store";

/** A reservation not started within this window frees its slot. */
const RESERVATION_TTL_SECONDS = 15 * 60;

const STUDY_CLOSED = "this study is closed to new interviews";

/** The session reserve_research_slot would reuse: the latest one that holds a place. */
function currentSession(sessions: SessionRow[]): SessionRow | null {
  const holding = sessions.filter((s) => s.status === "reserved" || s.status === "in_progress" || s.status === "completed");
  return holding.sort((a, b) => b.reserved_at.localeCompare(a.reserved_at))[0] ?? null;
}

function alreadyStarted(session: SessionRow): Response {
  return Response.json(
    { error: `your interview is already ${session.status.replace("_", " ")}`, sessionId: session.id },
    { status: 409, headers: noStore },
  );
}

/**
 * `GET /api/research/interviews` (Bearer) → `{ sessionId, status }`: the
 * participant's own interview to restore after signing in again (nulls when
 * there is none). Works on a closed study, so a passed interview can still be
 * claimed. The status lets a live study skip an interview that holds no place
 * (rejected or expired), since the wallet may start another one.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    const session = pickRestorableSession(await listParticipantSessions(participant.id));
    return Response.json({ sessionId: session?.id ?? null, status: session?.status ?? null }, { headers: noStore });
  } catch (err) {
    return internalError("research/interviews", err);
  }
}

/**
 * `POST /api/research/interviews` (Bearer) → InterviewStart. Reserves a
 * reward slot atomically before the interview starts (or returns the
 * participant's open one), then issues a signed ElevenLabs session URL.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const participant = await requireParticipant(request);
    if (participant instanceof Response) return participant;
    if (!participant.eligible) return jsonError(403, "this wallet is not eligible for the study");
    const cfg = elevenLabsConfig();
    if (!cfg) {
      console.warn("[research/interviews] ELEVENLABS_API_KEY or ELEVENLABS_AGENT_ID is not set");
      return jsonError(503, "voice interviews are not configured");
    }
    const campaign = await getCampaign(participant.campaign_id);
    if (!campaign) return jsonError(404, "study not found");
    // Checked here too, since a participant verified before the sponsor rule keeps its stored eligibility.
    if (participant.wallet === campaign.sponsorWallet) {
      return jsonError(403, "this wallet funds the study, so it cannot take part");
    }
    // A started or finished interview needs no voice session: point the client to it to sync
    // or claim, even while the voice service is down.
    const current = currentSession(await listParticipantSessions(participant.id));
    if (current && current.status !== "reserved") return alreadyStarted(current);
    // The on-chain study is the budget: once it is closed (for example by
    // scripts/close-study.ts) no new reward can be allocated, so take no interviews.
    const studyOpen = async () => {
      const study = await fetchStudy(campaign.sponsorWallet, campaign.id);
      return study !== null && !study.closed;
    };
    if (!(await studyOpen())) return jsonError(409, STUDY_CLOSED);

    // Ask for the voice session before taking a place: if the voice service fails, no place
    // stays held for the reservation window.
    const signedUrl = await getSignedUrl(cfg);
    // The sponsor closes on-chain first and saves the closure after, so the study may have
    // closed while the voice URL was issued; a place taken now could never be paid.
    if (!(await studyOpen())) return jsonError(409, STUDY_CLOSED);
    let slot: Awaited<ReturnType<typeof reserveSlot>>;
    try {
      slot = await reserveSlot(campaign.id, participant.id, RESERVATION_TTL_SECONDS);
    } catch (err) {
      if (err instanceof SlotError) return jsonError(err.code === "full" ? 409 : 404, err.message);
      throw err;
    }
    if (slot.reused) {
      const existing = await getSession(slot.sessionId);
      // Started meanwhile by another request: the client syncs or claims this session instead.
      if (existing && existing.status !== "reserved") return alreadyStarted(existing);
    }

    const out: InterviewStart = {
      sessionId: slot.sessionId,
      signedUrl,
      dynamicVariables: interviewVariables(campaign, participant.eligibility.activity, slot.sessionId),
      reservationExpiresAt: slot.expiresAt,
    };
    return Response.json(out, { headers: noStore });
  } catch (err) {
    return internalError("research/interviews", err);
  }
}
