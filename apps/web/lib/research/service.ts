import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  type ActivityRpc,
  checkEligibility,
  computeCohortMetrics,
  pacedRpc,
  rpcHostOf,
  scanWallet,
} from "@/lib/research/analytics";
import {
  type Campaign,
  type EligibilityRules,
  KNOWN_PROGRAMS,
  type SessionView,
  type WalletActivity,
} from "@/lib/research/contract";
import { whyNotDeployed } from "@/lib/research/programs";
import { type Conversation, checkCompletion, isFinal } from "@/lib/research/elevenlabs";
import {
  type SessionRow,
  finishSession,
  getCampaign,
  getParticipant,
  getReward,
  insertSnapshot,
  toRewardView,
} from "@/lib/research/store";

/** Requests per second a wallet scan starts; a free keyed RPC plan allows about 10. */
const DEFAULT_SCAN_RPS = 8;

function scanRps(): number {
  const n = Number(process.env.ANALYTICS_RPC_RPS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_SCAN_RPS;
}

/**
 * Mainnet (read-only) RPC for behavioral data; rewards stay on devnet. `scanner` is the paced
 * view the wallet scans use, so one request stays under the plan's rate limit.
 */
export function analyticsSource(): { connection: Connection; scanner: ActivityRpc; network: string; rpcHost: string } {
  const url = process.env.ANALYTICS_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
  const connection = new Connection(url, "confirmed");
  // The scanner's own connection leaves 429s to `pacedRpc`, whose retries keep to the pace.
  const scanConnection = new Connection(url, { commitment: "confirmed", disableRetryOnRateLimit: true });
  return {
    connection,
    scanner: pacedRpc(scanConnection, scanRps()),
    network: process.env.ANALYTICS_NETWORK?.trim() || "mainnet-beta",
    rpcHost: rpcHostOf(url),
  };
}

export { MAX_COHORT, MAX_SCAN_LIMIT } from "./contract";

/** Ids outside the presets must be deployed programs on the analytics network; returns why not, or null. */
export async function checkTargetPrograms(programIds: string[]): Promise<string | null> {
  const custom = programIds.filter((id) => !KNOWN_PROGRAMS.some((p) => p.id === id));
  if (custom.length === 0) return null;
  const src = analyticsSource();
  const accounts = await src.connection.getMultipleAccountsInfo(custom.map((id) => new PublicKey(id)));
  for (const [i, id] of custom.entries()) {
    const why = whyNotDeployed(id, accounts[i], src.network);
    if (why) return why;
  }
  return null;
}

export async function analyzeCohort(input: {
  sponsor: string;
  programIds: string[];
  programLabel: string;
  wallets: PublicKey[];
  inactivityDays: number;
  scanLimit: number;
}) {
  const src = analyticsSource();
  const activities: WalletActivity[] = [];
  // Sequential per wallet, and paced within each, to stay under the RPC's rate limit.
  for (const wallet of input.wallets) {
    activities.push(await scanWallet(src.scanner, wallet, { programIds: input.programIds, scanLimit: input.scanLimit }));
  }
  const metrics = computeCohortMetrics(activities, {
    network: src.network,
    rpcHost: src.rpcHost,
    programIds: input.programIds,
    programLabel: input.programLabel,
    inactivityDays: input.inactivityDays,
    scanLimit: input.scanLimit,
    computedAt: new Date().toISOString(),
  });
  return insertSnapshot(input.sponsor, metrics, activities);
}

export async function checkWalletEligibility(wallet: PublicKey, rules: EligibilityRules) {
  const src = analyticsSource();
  const activity = await scanWallet(src.scanner, wallet, { programIds: rules.programIds, scanLimit: rules.scanLimit });
  return { activity, ...checkEligibility(activity, rules) };
}

/** Variables the ElevenLabs agent prompt references as {{name}}. */
export function interviewVariables(
  campaign: Campaign,
  activity: WalletActivity,
  sessionId: string,
): Record<string, string | number> {
  const g = campaign.interviewGuide;
  // ElevenLabs does not expand placeholders inside a variable's value, so fill them here.
  const fill = (s: string) =>
    s
      .replaceAll("{{protocol_name}}", campaign.eligibility.programLabel)
      .replaceAll("{{days_since_last}}", String(activity.daysSinceLast ?? "some"));
  return {
    session_id: sessionId,
    protocol_name: campaign.eligibility.programLabel,
    days_since_last: activity.daysSinceLast ?? "unknown",
    interaction_count: activity.interactionCount,
    study_objective: fill(campaign.objective),
    opening_question: fill(g.openingQuestion),
    questions: g.questions.map((q, i) => `${i + 1}. ${fill(q)}`).join("\n"),
    follow_up_rules: g.followUpRules.join("\n"),
    avoid: g.avoid.join("\n"),
  };
}

export type ApplyResult =
  | { applied: true; session: SessionRow }
  | { applied: false; reason: "not_final" | "agent_mismatch" | "session_mismatch" | "already_final" };

/**
 * Applies an authenticated conversation (webhook or our own API fetch) to the
 * session it was bound to. The agent must be ours, and the conversation must
 * carry this session's id as its session_id dynamic variable (set when the
 * call starts), so a participant cannot bind someone else's conversation.
 */
export async function applyConversation(
  session: SessionRow,
  conv: Conversation,
  expectedAgentId: string,
): Promise<ApplyResult> {
  if (conv.agentId !== expectedAgentId) return { applied: false, reason: "agent_mismatch" };
  if (conv.dynamicVariables.session_id !== session.id) return { applied: false, reason: "session_mismatch" };
  if (!isFinal(conv.status)) return { applied: false, reason: "not_final" };
  const campaign = await getCampaign(session.campaign_id);
  if (!campaign) throw new Error(`campaign ${session.campaign_id} missing`);
  const completion = checkCompletion(conv, campaign.completion);
  const updated = await finishSession(session.id, { completion, transcript: conv.transcript });
  return updated ? { applied: true, session: updated } : { applied: false, reason: "already_final" };
}

export async function sessionView(session: SessionRow): Promise<SessionView> {
  const participant = await getParticipant(session.participant_id);
  const reward = participant ? await getReward(session.campaign_id, participant.wallet) : null;
  const expired = session.status === "reserved" && new Date(session.expires_at).getTime() < Date.now();
  return {
    sessionId: session.id,
    status: expired ? "expired" : session.status,
    conversationId: session.conversation_id,
    completion: session.completion,
    review: session.review ?? null,
    reward: reward ? toRewardView(reward) : null,
  };
}
