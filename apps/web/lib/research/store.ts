import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  Campaign,
  CampaignStatus,
  CompletionCheck,
  CompletionCriteria,
  EligibilityRules,
  Insights,
  InterviewGuide,
  RelevanceReview,
  RewardStatus,
  RewardView,
  SessionState,
  Snapshot,
  StudyVisibility,
  WalletActivity,
  CohortMetrics,
} from "@/lib/research/contract";
import type { TranscriptTurn } from "@/lib/research/elevenlabs";
import type { RewardActivity, SessionActivity } from "@/lib/research/studies";

/**
 * Persistence for the research tables (migration 0003). Server only, service
 * key (RLS denies everyone else). Rows are typed here; there are no
 * generated database types.
 */

let cached: SupabaseClient | undefined;

export function setResearchDbForTests(db: SupabaseClient | undefined): void {
  cached = db;
}

function db(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error("Missing required environment variable(s): SUPABASE_URL, SUPABASE_SERVICE_KEY");
  cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  if (res.data === null) throw new Error(`${what}: no data`);
  return res.data;
}

// ---------------------------------------------------------------- snapshots

export async function insertSnapshot(sponsor: string, metrics: CohortMetrics, wallets: WalletActivity[]): Promise<Snapshot> {
  const row = must(
    await db().from("research_snapshots").insert({ sponsor_wallet: sponsor, metrics, wallets }).select("id").single(),
    "save snapshot",
  ) as { id: string };
  return { id: row.id, metrics, wallets };
}

export async function getSnapshot(id: string): Promise<(Snapshot & { sponsorWallet: string }) | null> {
  const { data, error } = await db().from("research_snapshots").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`load snapshot: ${error.message}`);
  if (!data) return null;
  return { id: data.id, metrics: data.metrics, wallets: data.wallets, sponsorWallet: data.sponsor_wallet };
}

// ---------------------------------------------------------------- campaigns

type CampaignRow = {
  id: string;
  sponsor_wallet: string;
  snapshot_id: string | null;
  status: CampaignStatus;
  visibility?: string | null;
  title: string;
  objective: string;
  rationale: string;
  eligibility: EligibilityRules;
  interview_guide: InterviewGuide;
  completion: CompletionCriteria;
  reward_units: number | string;
  max_participants: number;
  fee_bps: number;
  gross_units_per_reward: number | string;
  created_at: string;
  published_at: string | null;
};

export function toCampaign(r: CampaignRow): Campaign {
  const reward = BigInt(r.reward_units);
  const gross = BigInt(r.gross_units_per_reward);
  return {
    id: r.id,
    status: r.status,
    visibility: r.visibility === "public" ? "public" : "invite",
    title: r.title,
    objective: r.objective,
    rationale: r.rationale,
    sponsorWallet: r.sponsor_wallet,
    snapshotId: r.snapshot_id,
    eligibility: r.eligibility,
    interviewGuide: r.interview_guide,
    completion: r.completion,
    rewardUnits: reward.toString(),
    maxParticipants: r.max_participants,
    feeBps: r.fee_bps,
    grossUnitsPerReward: gross.toString(),
    budgetUnits: (reward * BigInt(r.max_participants)).toString(),
    grossBudgetUnits: (gross * BigInt(r.max_participants)).toString(),
    createdAt: r.created_at,
    publishedAt: r.published_at,
  };
}

export type CampaignInsert = {
  sponsor_wallet: string;
  snapshot_id: string | null;
  visibility?: StudyVisibility;
  title: string;
  objective: string;
  rationale: string;
  eligibility: EligibilityRules;
  interview_guide: InterviewGuide;
  completion: CompletionCriteria;
  reward_units: string;
  max_participants: number;
  fee_bps: number;
  gross_units_per_reward: string;
  proposal_raw: unknown;
};

export async function insertCampaign(row: CampaignInsert): Promise<Campaign> {
  return toCampaign(must(await db().from("research_campaigns").insert(row).select("*").single(), "save campaign"));
}

export async function getCampaign(id: string): Promise<Campaign | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db().from("research_campaigns").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`load campaign: ${error.message}`);
  return data ? toCampaign(data) : null;
}

export async function listCampaigns(sponsor: string): Promise<Campaign[]> {
  const res = await db()
    .from("research_campaigns")
    .select("*")
    .eq("sponsor_wallet", sponsor)
    .order("created_at", { ascending: false });
  return (must(res, "list campaigns") as CampaignRow[]).map(toCampaign);
}

/** Updates a draft only (the `status = draft` filter makes a race with publish harmless). */
export async function updateDraft(id: string, patch: Partial<CampaignInsert>): Promise<Campaign | null> {
  const { data, error } = await db()
    .from("research_campaigns")
    .update(patch)
    .eq("id", id)
    .eq("status", "draft")
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`update campaign: ${error.message}`);
  return data ? toCampaign(data) : null;
}

/** Opens a draft; sets `visibility` in the same update only when given. */
export async function publishCampaign(id: string, visibility?: StudyVisibility): Promise<Campaign | null> {
  const { data, error } = await db()
    .from("research_campaigns")
    .update({ status: "live", published_at: new Date().toISOString(), ...(visibility ? { visibility } : {}) })
    .eq("id", id)
    .eq("status", "draft")
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`publish campaign: ${error.message}`);
  return data ? toCampaign(data) : null;
}

/** Changes who can find a study; only drafts and live studies, null otherwise. */
export async function setCampaignVisibility(id: string, visibility: StudyVisibility): Promise<Campaign | null> {
  const { data, error } = await db()
    .from("research_campaigns")
    .update({ visibility })
    .eq("id", id)
    .in("status", ["draft", "live"])
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`update campaign visibility: ${error.message}`);
  return data ? toCampaign(data) : null;
}

/** Live public studies for the market, newest first. */
export async function listMarketCampaigns(limit = 50): Promise<Campaign[]> {
  const res = await db()
    .from("research_campaigns")
    .select("*")
    .eq("status", "live")
    .eq("visibility", "public")
    .order("published_at", { ascending: false })
    .limit(limit);
  return (must(res, "list market campaigns") as CampaignRow[]).map(toCampaign);
}

export async function setCampaignStatus(id: string, status: CampaignStatus): Promise<void> {
  const { error } = await db().from("research_campaigns").update({ status }).eq("id", id);
  if (error) throw new Error(`update campaign status: ${error.message}`);
}

/**
 * The study the public ledger features: the one behind the newest paid reward
 * (if it is still published), else the newest live study, else null.
 */
export async function featuredCampaign(): Promise<Campaign | null> {
  const paid = await db()
    .from("research_rewards")
    .select("campaign_id")
    .eq("status", "paid")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (paid.error) throw new Error(`featured reward: ${paid.error.message}`);
  if (paid.data) {
    const campaign = await getCampaign((paid.data as { campaign_id: string }).campaign_id);
    if (campaign && campaign.status !== "draft") return campaign;
  }
  const live = await db()
    .from("research_campaigns")
    .select("*")
    .eq("status", "live")
    .order("published_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (live.error) throw new Error(`featured campaign: ${live.error.message}`);
  return live.data ? toCampaign(live.data as CampaignRow) : null;
}

/** Counts across every study: live studies and paid rewards. */
export async function publicTotals(): Promise<{ liveStudies: number; paidCount: number; paidUnits: string }> {
  const [live, paid] = await Promise.all([
    db().from("research_campaigns").select("id", { count: "exact", head: true }).eq("status", "live"),
    db().from("research_rewards").select("amount_units").eq("status", "paid"),
  ]);
  if (live.error) throw new Error(`count live studies: ${live.error.message}`);
  const rows = must(paid, "list paid rewards") as { amount_units: number | string }[];
  return {
    liveStudies: live.count ?? 0,
    paidCount: rows.length,
    paidUnits: rows.reduce((sum, r) => sum + BigInt(r.amount_units), 0n).toString(),
  };
}

// ---------------------------------------------------------------- challenges

export async function insertChallenge(c: {
  nonce: string;
  campaign_id: string;
  wallet: string;
  purpose: string;
  message: string;
  expires_at: string;
}): Promise<void> {
  const { error } = await db().from("research_challenges").insert(c);
  if (error) throw new Error(`save challenge: ${error.message}`);
}

/**
 * Marks the challenge used if it matches campaign, wallet and purpose, is
 * unexpired and unused; returns its message, or null. Single-use: the
 * conditional update wins only once.
 */
export async function consumeChallenge(c: {
  nonce: string;
  campaignId: string;
  wallet: string;
  purpose: string;
}): Promise<string | null> {
  const { data, error } = await db()
    .from("research_challenges")
    .update({ used_at: new Date().toISOString() })
    .eq("nonce", c.nonce)
    .eq("campaign_id", c.campaignId)
    .eq("wallet", c.wallet)
    .eq("purpose", c.purpose)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("message")
    .maybeSingle();
  if (error) throw new Error(`consume challenge: ${error.message}`);
  return data?.message ?? null;
}

// ---------------------------------------------------------------- participants

export type ParticipantRow = {
  id: string;
  campaign_id: string;
  wallet: string;
  token_hash: string;
  /** The consent version accepted at verification (CONSENT_VERSION at that time). */
  consent_version: string;
  eligible: boolean;
  eligibility: { activity: WalletActivity; reasons: string[] };
};

export async function upsertParticipant(p: {
  campaign_id: string;
  wallet: string;
  token_hash: string;
  consent_version: string;
  eligible: boolean;
  eligibility: unknown;
}): Promise<ParticipantRow> {
  const res = await db()
    .from("research_participants")
    .upsert(
      { ...p, consent_at: new Date().toISOString(), verified_at: new Date().toISOString() },
      { onConflict: "campaign_id,wallet" },
    )
    .select("*")
    .single();
  return must(res, "save participant") as ParticipantRow;
}

export async function getParticipant(id: string): Promise<ParticipantRow | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db().from("research_participants").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`load participant: ${error.message}`);
  return data;
}

/** The wallet's participant record in a study, if it ever verified there. */
export async function findParticipant(campaignId: string, wallet: string): Promise<ParticipantRow | null> {
  const { data, error } = await db()
    .from("research_participants")
    .select("*")
    .eq("campaign_id", campaignId)
    .eq("wallet", wallet)
    .maybeSingle();
  if (error) throw new Error(`find participant: ${error.message}`);
  return data;
}

/** Issues a returning participant a new token; consent and eligibility stay as recorded. */
export async function rotateParticipantToken(id: string, tokenHash: string): Promise<ParticipantRow> {
  const res = await db()
    .from("research_participants")
    .update({ token_hash: tokenHash, verified_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();
  return must(res, "rotate participant token") as ParticipantRow;
}

export async function listCampaignParticipants(campaignId: string): Promise<ParticipantRow[]> {
  const res = await db().from("research_participants").select("*").eq("campaign_id", campaignId);
  return must(res, "list participants") as ParticipantRow[];
}

// ---------------------------------------------------------------- sessions

export type SessionRow = {
  id: string;
  campaign_id: string;
  participant_id: string;
  status: SessionState;
  reserved_at: string;
  expires_at: string;
  conversation_id: string | null;
  completion: CompletionCheck | null;
  transcript: TranscriptTurn[] | null;
  completed_at: string | null;
  review: RelevanceReview | null;
};

export class SlotError extends Error {
  constructor(
    message: string,
    readonly code: "not_live" | "full" | "not_found",
  ) {
    super(message);
  }
}

export async function reserveSlot(
  campaignId: string,
  participantId: string,
  ttlSeconds: number,
): Promise<{ sessionId: string; expiresAt: string; reused: boolean }> {
  const { data, error } = await db().rpc("reserve_research_slot", {
    p_campaign_id: campaignId,
    p_participant_id: participantId,
    p_ttl_seconds: ttlSeconds,
  });
  if (error) {
    if (/no interview slots/.test(error.message)) throw new SlotError("No interview slots left", "full");
    if (/not live/.test(error.message)) throw new SlotError("This study is not open", "not_live");
    if (/not found/.test(error.message)) throw new SlotError("Study not found", "not_found");
    throw new Error(`reserve slot: ${error.message}`);
  }
  const row = (Array.isArray(data) ? data[0] : data) as { session_id: string; expires_at: string; reused: boolean };
  return { sessionId: row.session_id, expiresAt: row.expires_at, reused: row.reused };
}

export async function getSession(id: string): Promise<SessionRow | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db().from("research_sessions").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`load session: ${error.message}`);
  return data;
}

export async function getSessionByConversation(conversationId: string): Promise<SessionRow | null> {
  const { data, error } = await db()
    .from("research_sessions")
    .select("*")
    .eq("conversation_id", conversationId)
    .maybeSingle();
  if (error) throw new Error(`load session: ${error.message}`);
  return data;
}

/**
 * Binds a provider conversation id to a session once. The interview gets a
 * fresh lease so a long call cannot expire under the participant.
 */
export async function bindConversation(sessionId: string, conversationId: string, leaseSeconds: number): Promise<boolean> {
  const { data, error } = await db()
    .from("research_sessions")
    .update({
      conversation_id: conversationId,
      status: "in_progress",
      expires_at: new Date(Date.now() + leaseSeconds * 1000).toISOString(),
    })
    .eq("id", sessionId)
    .is("conversation_id", null)
    .in("status", ["reserved"])
    .select("id")
    .maybeSingle();
  if (error) {
    if (/duplicate key/.test(error.message)) return false;
    throw new Error(`bind conversation: ${error.message}`);
  }
  return data !== null;
}

/**
 * Records the verified outcome. Only open sessions change, so duplicate or
 * out-of-order deliveries are no-ops. A bound session never expires (see
 * `reserve_research_slot`), so it holds its slot until this runs; an expired
 * session gave its slot away and cannot complete.
 */
export async function finishSession(
  sessionId: string,
  outcome: { completion: CompletionCheck; transcript: TranscriptTurn[] },
): Promise<SessionRow | null> {
  const { data, error } = await db()
    .from("research_sessions")
    .update({
      status: outcome.completion.passed ? "completed" : "rejected",
      completion: outcome.completion,
      transcript: outcome.transcript,
      completed_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .in("status", ["reserved", "in_progress"])
    .not("conversation_id", "is", null)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`finish session: ${error.message}`);
  return data;
}

/**
 * Stores the first relevance verdict of a completed session. A concurrent
 * claim may have stored one already; that one wins and is returned.
 */
export async function recordReview(sessionId: string, review: RelevanceReview): Promise<RelevanceReview> {
  const { data, error } = await db()
    .from("research_sessions")
    .update({ review })
    .eq("id", sessionId)
    .eq("status", "completed")
    .is("review", null)
    .select("review")
    .maybeSingle();
  if (error) throw new Error(`record review: ${error.message}`);
  if (data?.review) return data.review as RelevanceReview;
  const current = await getSession(sessionId);
  if (!current?.review) throw new Error("record review: session is not completed");
  return current.review;
}

/**
 * The sponsor's decision on a flagged session. Only a flagged review changes;
 * a rejection also rejects the session, which frees its interview slot.
 */
export async function decideReview(
  sessionId: string,
  review: RelevanceReview,
): Promise<SessionRow | null> {
  const { data, error } = await db()
    .from("research_sessions")
    .update({ review, ...(review.status === "rejected" ? { status: "rejected" } : {}) })
    .eq("id", sessionId)
    .eq("status", "completed")
    .eq("review->>status", "flagged")
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`decide review: ${error.message}`);
  return data;
}

/** The session and reward columns the studies table rolls up, for many campaigns at once. */
export async function listStudyActivity(
  campaignIds: string[],
): Promise<{ sessions: SessionActivity[]; rewards: RewardActivity[] }> {
  if (campaignIds.length === 0) return { sessions: [], rewards: [] };
  const [sessions, rewards] = await Promise.all([
    db()
      .from("research_sessions")
      .select("campaign_id, status, reserved_at, expires_at, completed_at")
      .in("campaign_id", campaignIds),
    db()
      .from("research_rewards")
      .select("campaign_id, status, amount_units, gross_units, created_at")
      .in("campaign_id", campaignIds),
  ]);
  return {
    sessions: must(sessions, "list study sessions") as SessionActivity[],
    rewards: must(rewards, "list study rewards") as RewardActivity[],
  };
}

export async function listCampaignSessions(campaignId: string): Promise<SessionRow[]> {
  const res = await db().from("research_sessions").select("*").eq("campaign_id", campaignId);
  return must(res, "list sessions") as SessionRow[];
}

/**
 * The session a returning participant should see: a passed interview first,
 * then any other finished one, then one still in progress. A bare reservation
 * (never started) is nothing to restore.
 */
export function pickRestorableSession(sessions: SessionRow[]): SessionRow | null {
  const rank = (s: SessionRow) =>
    s.status === "completed" && s.completion?.passed
      ? 0
      : s.status === "completed" || s.status === "rejected" || s.status === "expired"
        ? 1
        : s.status === "in_progress"
          ? 2
          : 3;
  const best = [...sessions].sort((a, b) => rank(a) - rank(b))[0];
  return best && rank(best) < 3 ? best : null;
}

export async function listParticipantSessions(participantId: string): Promise<SessionRow[]> {
  const res = await db().from("research_sessions").select("*").eq("participant_id", participantId);
  return must(res, "list participant sessions") as SessionRow[];
}

// ---------------------------------------------------------------- registration top-ups

export type DripRow = {
  wallet: string;
  lamports: number;
  tx: string | null;
  last_valid_block_height: number | null;
  created_at: string;
};

export async function getRegistrationDrip(wallet: string): Promise<DripRow | null> {
  const { data, error } = await db().from("research_registration_drips").select("*").eq("wallet", wallet).maybeSingle();
  if (error) throw new Error(`load drip: ${error.message}`);
  return data;
}

/**
 * Takes the wallet's top-up claim: a first claim, or a retry that replaces
 * `previous` exactly as it was read, so two concurrent retries cannot both win.
 */
export async function claimRegistrationDrip(wallet: string, lamports: number, previous: DripRow | null): Promise<boolean> {
  if (!previous) {
    const { error } = await db().from("research_registration_drips").insert({ wallet, lamports });
    if (!error) return true;
    if (/duplicate key/.test(error.message)) return false;
    throw new Error(`claim drip: ${error.message}`);
  }
  let retake = db()
    .from("research_registration_drips")
    .update({ lamports, tx: null, last_valid_block_height: null, created_at: new Date().toISOString() })
    .eq("wallet", wallet)
    .eq("created_at", previous.created_at);
  retake = previous.tx === null ? retake.is("tx", null) : retake.eq("tx", previous.tx);
  const { data, error } = await retake.select("wallet").maybeSingle();
  if (error) throw new Error(`claim drip: ${error.message}`);
  return data !== null;
}

/** Records the signed transfer before it is sent. */
export async function recordRegistrationDripTx(wallet: string, tx: string, lastValidBlockHeight: number): Promise<void> {
  const { error } = await db()
    .from("research_registration_drips")
    .update({ tx, last_valid_block_height: lastValidBlockHeight })
    .eq("wallet", wallet)
    .is("tx", null);
  if (error) throw new Error(`record drip: ${error.message}`);
}

// ---------------------------------------------------------------- webhooks

/** True the first time an event id is seen. */
export async function recordWebhookEvent(id: string, conversationId: string | null): Promise<boolean> {
  const { error } = await db().from("research_webhook_events").insert({ id, conversation_id: conversationId });
  if (!error) return true;
  if (/duplicate key/.test(error.message)) return false;
  throw new Error(`record webhook: ${error.message}`);
}

export async function forgetWebhookEvent(id: string): Promise<void> {
  await db().from("research_webhook_events").delete().eq("id", id);
}

// ---------------------------------------------------------------- rewards

export type RewardRow = {
  id: string;
  campaign_id: string;
  session_id: string | null;
  wallet: string;
  reward_ref: string;
  amount_units: number | string;
  gross_units: number | string;
  status: RewardStatus;
  lock_tx: string | null;
  release_tx: string | null;
  error: string | null;
  created_at: string;
};

export function toRewardView(r: RewardRow): RewardView {
  return {
    status: r.status,
    wallet: r.wallet,
    amountUnits: BigInt(r.amount_units).toString(),
    grossUnits: BigInt(r.gross_units).toString(),
    lockTx: r.lock_tx,
    releaseTx: r.release_tx,
    error: r.error,
  };
}

export async function getReward(campaignId: string, wallet: string): Promise<RewardRow | null> {
  const { data, error } = await db()
    .from("research_rewards")
    .select("*")
    .eq("campaign_id", campaignId)
    .eq("wallet", wallet)
    .maybeSingle();
  if (error) throw new Error(`load reward: ${error.message}`);
  return data;
}

/** Inserts the reward row; null when one already exists for (campaign, wallet). */
export async function insertReward(r: {
  campaign_id: string;
  session_id: string;
  wallet: string;
  reward_ref: string;
  amount_units: string;
  gross_units: string;
}): Promise<RewardRow | null> {
  const { data, error } = await db().from("research_rewards").insert(r).select("*").single();
  if (error) {
    if (/duplicate key/.test(error.message)) return null;
    throw new Error(`save reward: ${error.message}`);
  }
  return data;
}

export async function updateReward(id: string, patch: Partial<RewardRow>): Promise<RewardRow> {
  return must(await db().from("research_rewards").update(patch).eq("id", id).select("*").single(), "update reward") as RewardRow;
}

/** Paid rewards of many campaigns, with the payout transaction, for the Funds page. */
export async function listPaidRewards(
  campaignIds: string[],
): Promise<Pick<RewardRow, "campaign_id" | "amount_units" | "gross_units" | "release_tx">[]> {
  if (campaignIds.length === 0) return [];
  const res = await db()
    .from("research_rewards")
    .select("campaign_id, amount_units, gross_units, release_tx")
    .in("campaign_id", campaignIds)
    .eq("status", "paid");
  return must(res, "list paid rewards") as Pick<RewardRow, "campaign_id" | "amount_units" | "gross_units" | "release_tx">[];
}

export async function listRewards(campaignId: string): Promise<RewardRow[]> {
  const res = await db()
    .from("research_rewards")
    .select("*")
    .eq("campaign_id", campaignId)
    .order("created_at", { ascending: true });
  return must(res, "list rewards") as RewardRow[];
}

// ---------------------------------------------------------------- insights

export async function saveInsights(campaignId: string, report: Insights): Promise<void> {
  const { error } = await db()
    .from("research_insights")
    .upsert({ campaign_id: campaignId, report, generated_at: report.generatedAt }, { onConflict: "campaign_id" });
  if (error) throw new Error(`save insights: ${error.message}`);
}

/** Drops a study's saved findings (they relied on evidence that no longer counts). */
export async function clearInsights(campaignId: string): Promise<void> {
  const { error } = await db().from("research_insights").delete().eq("campaign_id", campaignId);
  if (error) throw new Error(`clear insights: ${error.message}`);
}

export async function getInsights(campaignId: string): Promise<Insights | null> {
  const { data, error } = await db().from("research_insights").select("report").eq("campaign_id", campaignId).maybeSingle();
  if (error) throw new Error(`load insights: ${error.message}`);
  return (data?.report as Insights | undefined) ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string): boolean {
  return UUID.test(value);
}
