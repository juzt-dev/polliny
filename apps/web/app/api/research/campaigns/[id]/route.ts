import { toUnits } from "@polliny/chain";
import { fetchStudy } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { MAX_PARTICIPANTS, MAX_REWARD_USD, type InterviewGuide } from "@/lib/research/contract";
import { grossForPayout } from "@/lib/research/rewards";
import { noStore, requireOwnedCampaign } from "@/lib/research/routes";
import { type CampaignInsert, updateDraft } from "@/lib/research/store";

type Params = { params: Promise<{ id: string }> };

/** `GET /api/research/campaigns/:id` → Campaign (sponsor only). */
export async function GET(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    return Response.json(owned.campaign, { headers: noStore });
  } catch (err) {
    return internalError("research/campaign", err);
  }
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const list = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, 400)).slice(0, 8) : null;
const int = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null;

/**
 * `PATCH /api/research/campaigns/:id` edits a draft: title, objective,
 * interviewGuide, completion, rewardUsd, maxParticipants, eligibility
 * thresholds. Invalid fields are rejected, not clamped.
 */
export async function PATCH(request: Request, { params }: Params): Promise<Response> {
  try {
    const owned = await requireOwnedCampaign(request, (await params).id);
    if (owned instanceof Response) return owned;
    const { campaign } = owned;
    if (campaign.status !== "draft") return jsonError(409, "only drafts can be edited");
    const body = await readJsonObject(request);
    if (!body) return jsonError(400, "body must be a JSON object");
    if (
      (body.rewardUsd !== undefined || body.maxParticipants !== undefined) &&
      (await fetchStudy(campaign.sponsorWallet, campaign.id))
    ) {
      return jsonError(409, "the study budget is already reserved on chain; reward and participants are fixed");
    }

    const patch: Partial<CampaignInsert> = {};
    if (body.title !== undefined) {
      const v = text(body.title, 120);
      if (!v) return jsonError(400, "invalid title");
      patch.title = v;
    }
    if (body.objective !== undefined) {
      const v = text(body.objective, 600);
      if (!v) return jsonError(400, "invalid objective");
      patch.objective = v;
    }
    if (body.interviewGuide !== undefined) {
      const g = (body.interviewGuide ?? {}) as Record<string, unknown>;
      const guide: InterviewGuide = {
        openingQuestion: text(g.openingQuestion, 400) ?? "",
        questions: list(g.questions) ?? [],
        followUpRules: list(g.followUpRules) ?? [],
        avoid: list(g.avoid) ?? [],
      };
      if (!guide.openingQuestion || guide.questions.length === 0) {
        return jsonError(400, "the guide needs an opening question and at least one question");
      }
      patch.interview_guide = guide;
    }
    if (body.completion !== undefined) {
      const c = (body.completion ?? {}) as Record<string, unknown>;
      const minDurationSecs = int(c.minDurationSecs, 30, 900);
      const minUserTurns = int(c.minUserTurns, 1, 20);
      if (minDurationSecs === null || minUserTurns === null) {
        return jsonError(400, "completion: minDurationSecs 30..900, minUserTurns 1..20");
      }
      patch.completion = { minDurationSecs, minUserTurns };
    }
    if (body.eligibility !== undefined) {
      const e = (body.eligibility ?? {}) as Record<string, unknown>;
      const minInactiveDays = e.minInactiveDays === undefined ? campaign.eligibility.minInactiveDays : int(e.minInactiveDays, 0, 365);
      // A scan counts at most one interaction per transaction, so a minimum
      // above the scan window would reject every wallet.
      const maxInteractions = campaign.eligibility.scanLimit;
      const minInteractions =
        e.minInteractions === undefined ? campaign.eligibility.minInteractions : int(e.minInteractions, 0, maxInteractions);
      if (minInactiveDays === null || minInteractions === null || minInteractions > maxInteractions) {
        return jsonError(400, `eligibility: minInactiveDays 0..365, minInteractions 0..${maxInteractions} (the scan window)`);
      }
      patch.eligibility = { ...campaign.eligibility, minInactiveDays, minInteractions };
    }
    if (body.rewardUsd !== undefined) {
      let reward: bigint;
      try {
        reward = toUnits(String(body.rewardUsd));
      } catch {
        return jsonError(400, "invalid rewardUsd");
      }
      if (reward <= 0n || reward > toUnits(String(MAX_REWARD_USD))) {
        return jsonError(400, `rewardUsd must be in (0, ${MAX_REWARD_USD}]`);
      }
      patch.reward_units = reward.toString();
      patch.gross_units_per_reward = grossForPayout(reward, campaign.feeBps).toString();
    }
    if (body.maxParticipants !== undefined) {
      const v = int(body.maxParticipants, 1, MAX_PARTICIPANTS);
      if (v === null) return jsonError(400, `maxParticipants must be 1..${MAX_PARTICIPANTS}`);
      patch.max_participants = v;
    }

    const updated = await updateDraft(campaign.id, patch);
    if (!updated) return jsonError(409, "only drafts can be edited");
    return Response.json(updated, { headers: noStore });
  } catch (err) {
    return internalError("research/campaign-patch", err);
  }
}
