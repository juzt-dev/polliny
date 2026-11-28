import "server-only";
import { RESEARCH_MODEL, checkRelevance } from "@/lib/research/ai";
import type { Campaign, RelevanceReview, ReviewItem } from "@/lib/research/contract";
import { type SessionRow, recordReview } from "@/lib/research/store";

/**
 * Relevance review before a reward is paid (migration 0006).
 *
 * The objective completion check (call status, duration, answers) still
 * decides whether a session completed. On the first claim, Claude also checks
 * whether the answers address the study, never their sentiment. An off-topic
 * verdict, or a check that could not run, flags the session: the reward waits
 * until a person at the sponsor approves or rejects it. Claude never refuses a
 * reward on its own.
 */

/** The session's review, running the check once when it has none yet. */
export async function ensureReview(session: SessionRow, campaign: Campaign): Promise<RelevanceReview> {
  if (session.review) return session.review;
  const checkedAt = new Date().toISOString();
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

/** Flagged interviews for the sponsor, pending ones first. */
export function reviewItems(sessions: SessionRow[]): ReviewItem[] {
  return sessions
    .filter((s): s is SessionRow & { review: RelevanceReview } => Boolean(s.review && s.review.status !== "clear"))
    .map((s) => ({
      sessionId: s.id,
      review: s.review,
      completedAt: s.completed_at,
      answers: (s.transcript ?? []).filter((t) => t.role === "user").map((t) => t.message),
    }))
    .sort((a, b) => Number(b.review.status === "flagged") - Number(a.review.status === "flagged"));
}
