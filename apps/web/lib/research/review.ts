import "server-only";
import { RESEARCH_MODEL, checkRelevance } from "@/lib/research/ai";
import type { Campaign, RelevanceReview, ReviewItem } from "@/lib/research/contract";
import { type SessionRow, recordReview } from "@/lib/research/store";

/**
 * Relevance review before a reward is paid (migration 0007).
 *
 * The objective completion check (call status, duration, answers) still
 * decides whether a session completed. On the first claim, Claude also checks
 * whether the answers address the study, never their sentiment. An off-topic
 * verdict, or a check that could not run, flags the session: the reward waits
 * until a person at the sponsor approves or rejects it. Claude never refuses a
 * reward on its own.
 */

/** The first consent version that tells participants about the relevance review. */
export const REVIEW_CONSENT_VERSION = "2026-11-28.2";

/** "YYYY-MM-DD" or "YYYY-MM-DD.N" → comparable [date, N]; null when the format is unknown. */
function parseConsentVersion(v: string): [string, number] | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:\.(\d+))?$/.exec(v);
  return m ? [m[1], m[2] ? Number(m[2]) : 1] : null;
}

/**
 * Whether the participant accepted a consent that names the relevance review. Older consents
 * promised payment on the completion criteria alone and findings only, not that a person at the
 * sponsor might read their answers.
 */
export function consentCoversReview(consentVersion: string | null | undefined): boolean {
  const given = consentVersion ? parseConsentVersion(consentVersion) : null;
  const floor = parseConsentVersion(REVIEW_CONSENT_VERSION);
  if (!given || !floor) return false;
  return given[0] > floor[0] || (given[0] === floor[0] && given[1] >= floor[1]);
}

export const canShareReviewAnswers = (session: SessionRow, consentVersion: string | null | undefined): boolean =>
  session.review?.status === "flagged" && consentCoversReview(consentVersion);

/**
 * The session's review, running the check once when it has none yet. A participant whose consent
 * predates the review is never flagged (that would show their answers to the sponsor); the
 * session is recorded as clear and paid on the published completion criteria.
 */
export async function ensureReview(
  session: SessionRow,
  campaign: Campaign,
  consentVersion: string | null | undefined,
): Promise<RelevanceReview> {
  if (session.review) return session.review;
  const checkedAt = new Date().toISOString();
  if (!consentCoversReview(consentVersion)) {
    return recordReview(session.id, {
      status: "clear",
      reason: "Consented before the relevance review existed; paid on the published completion criteria only.",
      model: null,
      checkedAt,
      reviewedAt: null,
    });
  }
  let review: RelevanceReview;
  try {
    const verdict = await checkRelevance(
      { objective: campaign.objective, questions: campaign.interviewGuide.questions },
      session.transcript ?? [],
    );
    review = {
      status: verdict.onTopic ? "clear" : "flagged",
      reason: verdict.reason,
      model: RESEARCH_MODEL,
      checkedAt,
      reviewedAt: null,
    };
  } catch (err) {
    console.error("[research/review] relevance check failed", err);
    review = {
      status: "flagged",
      reason: "The automatic relevance check could not run, so a person at the sponsor reviews this interview.",
      model: null,
      checkedAt,
      reviewedAt: null,
    };
  }
  return recordReview(session.id, review);
}

/** Whether a review lets the reward be paid. */
export const reviewAllowsPayout = (review: RelevanceReview) => review.status === "clear" || review.status === "approved";

/**
 * Completed sessions that can become evidence for findings once reviewed: a transcript, and a
 * review that is clear, approved or not run yet (the report runs it first). Flagged ones wait.
 */
export const evidenceCandidates = (sessions: SessionRow[]) =>
  sessions.filter(
    (s) =>
      s.status === "completed" &&
      (s.transcript?.length ?? 0) > 0 &&
      (s.review === null || reviewAllowsPayout(s.review)),
  );

/** Flagged interviews for the sponsor, pending ones first. */
export function reviewItems(sessions: SessionRow[], consentByParticipant: ReadonlyMap<string, string | undefined>): ReviewItem[] {
  return sessions
    .filter((s): s is SessionRow & { review: RelevanceReview } => Boolean(s.review && s.review.status !== "clear"))
    .map((s) => {
      const share = canShareReviewAnswers(s, consentByParticipant.get(s.participant_id));
      return {
        sessionId: s.id,
        review: share ? s.review : { ...s.review, reason: "" },
        completedAt: s.completed_at,
        answers: share ? (s.transcript ?? []).filter((t) => t.role === "user").map((t) => t.message) : [],
      };
    })
    .sort((a, b) => Number(b.review.status === "flagged") - Number(a.review.status === "flagged"));
}
