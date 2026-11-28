import { fetchRewardVault } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { RESEARCH_MODEL, analyzeTranscripts, type TranscriptInput } from "@/lib/research/ai";
import type { Campaign, Report } from "@/lib/research/contract";
import { ensureReview, evidenceCandidates, reviewAllowsPayout, reviewItems } from "@/lib/research/review";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import {
  type ParticipantRow,
  type SessionRow,
  clearInsights,
  getInsights,
  getParticipant,
  getSnapshot,
  listCampaignSessions,
  listRewards,
  saveInsights,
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
  const pendingParticipantIds = new Set(sessions.filter((s) => s.review?.status === "flagged").map((s) => s.participant_id));
  const consent = await Promise.all(
    [...pendingParticipantIds].map(async (id) => [id, (await getParticipant(id))?.consent_version] as const),
  );
  return {
    campaign,
    // No per-wallet list: its activity numbers would match a participant's interview checks.
    snapshot: snapshot ? { id: snapshot.id, metrics: snapshot.metrics } : null,
    ledger: {
      vaultFreeUnits: vault?.freeUnits ?? null,
      vaultLockedUnits: vault?.lockedUnits ?? null,
      reservedSlots: sessions.filter(
        (s) => (s.status === "reserved" || s.status === "in_progress") && new Date(s.expires_at).getTime() > now,
      ).length,
      completedSessions: sessions.filter((s) => s.status === "completed").length,
      evidenceSessions: evidenceCandidates(sessions).length,
      paidCount: paid.length,
      paidUnits: paid.reduce((sum, r) => sum + BigInt(r.amount_units), 0n).toString(),
      feeUnits: paid.reduce((sum, r) => sum + BigInt(r.gross_units) - BigInt(r.amount_units), 0n).toString(),
    },
    reviews: reviewItems(sessions, new Map(consent)),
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
    if (!process.env.ANTHROPIC_API_KEY) {
      console.warn("[research/report] ANTHROPIC_API_KEY is not set");
      return jsonError(503, "findings are not configured");
    }

    // Only reviewed evidence counts: an interview not checked yet (no claim so far) is reviewed
    // here first, and a flagged one waits for the sponsor's decision.
    const completed: { session: SessionRow; participant: ParticipantRow | null }[] = [];
    for (const s of evidenceCandidates(await listCampaignSessions(campaign.id))) {
      const participant = await getParticipant(s.participant_id);
      const review = s.review ?? (await ensureReview(s, campaign, participant?.consent_version));
      if (reviewAllowsPayout(review)) completed.push({ session: s, participant });
    }
    if (completed.length === 0) {
      // Findings saved earlier rest on interviews that no longer count; do not keep showing them.
      await clearInsights(campaign.id);
      return jsonError(409, "no reviewed interviews yet; flagged ones wait for your decision");
    }

    const transcripts: TranscriptInput[] = [];
    for (const { session: s, participant: p } of completed) {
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
