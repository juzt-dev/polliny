import { fetchRewardVault } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { RESEARCH_MODEL, analyzeTranscripts, type TranscriptInput } from "@/lib/research/ai";
import type { Campaign, Report } from "@/lib/research/contract";
import { reviewItems } from "@/lib/research/review";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import {
  getInsights,
  getParticipant,
  getSnapshot,
  listCampaignSessions,
  listRewards,
  saveInsights,
  toRewardView,
} from "@/lib/research/store";

type Params = { params: Promise<{ id: string }> };

async function buildReport(campaign: Campaign): Promise<Report> {
  const [sessions, rewards, insights, snapshot, vault] = await Promise.all([
    listCampaignSessions(campaign.id),
    listRewards(campaign.id),
    getInsights(campaign.id),
    campaign.snapshotId ? getSnapshot(campaign.snapshotId) : Promise.resolve(null),
    fetchRewardVault(campaign.sponsorWallet).catch(() => null),
  ]);
  const now = Date.now();
  const paid = rewards.filter((r) => r.status === "paid");
  return {
    campaign,
    snapshot: snapshot ? { id: snapshot.id, metrics: snapshot.metrics, wallets: snapshot.wallets } : null,
    ledger: {
      vaultFreeUnits: vault?.freeUnits ?? null,
      vaultLockedUnits: vault?.lockedUnits ?? null,
      reservedSlots: sessions.filter(
        (s) => (s.status === "reserved" || s.status === "in_progress") && new Date(s.expires_at).getTime() > now,
      ).length,
      completedSessions: sessions.filter((s) => s.status === "completed").length,
      paidCount: paid.length,
      paidUnits: paid.reduce((sum, r) => sum + BigInt(r.amount_units), 0n).toString(),
      feeUnits: paid.reduce((sum, r) => sum + BigInt(r.gross_units) - BigInt(r.amount_units), 0n).toString(),
      rows: rewards.map((r) => ({ ...toRewardView(r), sessionId: r.session_id, createdAt: r.created_at })),
    },
    reviews: reviewItems(sessions),
    insights,
  };
}

/** `GET /api/research/campaigns/:id/report` → Report (sponsor only). */
export async function GET(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    return Response.json(await buildReport(owned.campaign), { headers: noStore });
  } catch (err) {
    return internalError("research/report", err);
  }
}

/** `POST /api/research/campaigns/:id/report` regenerates the Claude insights from completed transcripts. */
export async function POST(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    const { campaign } = owned;
    if (!process.env.ANTHROPIC_API_KEY) return jsonError(503, "Claude is not configured (ANTHROPIC_API_KEY)");

    // A flagged interview waits for the sponsor's decision before it counts as evidence.
    const completed = (await listCampaignSessions(campaign.id)).filter(
      (s) => s.status === "completed" && s.review?.status !== "flagged" && s.transcript && s.transcript.length > 0,
    );
    if (completed.length === 0) return jsonError(409, "no completed interviews yet");

    const transcripts: TranscriptInput[] = [];
    for (const s of completed) {
      const p = await getParticipant(s.participant_id);
      const a = p?.eligibility.activity;
      transcripts.push({
        sessionId: s.id,
        turns: s.transcript ?? [],
        // Verified on-chain context only; the wallet address itself is not sent.
        context: a
          ? {
              protocol: campaign.eligibility.programLabel,
              network: campaign.eligibility.network,
              days_since_last_interaction: a.daysSinceLast,
              interactions_in_scanned_window: a.interactionCount,
            }
          : {},
      });
    }
    const result = await analyzeTranscripts(campaign.objective, transcripts);
    await saveInsights(campaign.id, {
      ...result,
      generatedAt: new Date().toISOString(),
      model: RESEARCH_MODEL,
      transcriptCount: transcripts.length,
    });
    return Response.json(await buildReport(campaign), { headers: noStore });
  } catch (err) {
    return internalError("research/report-generate", err);
  }
}
