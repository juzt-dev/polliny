-- Relevance review of a completed interview, set before its reward is paid.
-- Claude checks whether the participant's answers address the study at all
-- (never whether they are positive). An off-topic interview is flagged and a
-- person at the sponsor approves or rejects it; Claude never refuses a reward
-- on its own. Shape: { status: clear | flagged | approved | rejected, reason,
-- model, checkedAt, reviewedAt }.
-- First written as 0006_research_review.sql, which collided with
-- 0006_research_reward_reference.sql; idempotent, so re-running it is safe.
alter table public.research_sessions
  add column if not exists review jsonb;
