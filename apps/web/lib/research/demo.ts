/**
 * The demo study: one ordinary, sponsor-created study that the landing page opens to anyone
 * (judges, visitors without an invite). Chosen with DEMO_STUDY_ID; it opens even when invite-only.
 * Other studies reach visitors only through the market, and only when live and public.
 * Its rules are whatever the sponsor set, so the landing shows them as they are.
 */
import "server-only";
import type { Campaign } from "@/lib/research/contract";
import { slotsTaken } from "@/lib/research/ledger";
import { getCampaign, listCampaignSessions } from "@/lib/research/store";

/** What the landing needs to show and link the demo study. */
export type DemoStudy = {
  id: string;
  title: string;
  rewardUnits: string;
  slotsLeft: number;
  maxParticipants: number;
  minDurationSecs: number;
  minUserTurns: number;
  /** True when the rules ask for no past activity, so a brand-new wallet qualifies. */
  anyWallet: boolean;
};

/** The demo view of a study, or null when it is not live (draft, closed). */
export function toDemoStudy(campaign: Campaign, slotsLeft: number): DemoStudy | null {
  if (campaign.status !== "live") return null;
  return {
    id: campaign.id,
    title: campaign.title,
    rewardUnits: campaign.rewardUnits,
    slotsLeft: Math.max(0, slotsLeft),
    maxParticipants: campaign.maxParticipants,
    minDurationSecs: campaign.completion.minDurationSecs,
    minUserTurns: campaign.completion.minUserTurns,
    anyWallet: campaign.eligibility.minInteractions === 0 && campaign.eligibility.minInactiveDays === 0,
  };
}

/**
 * The study named by DEMO_STUDY_ID, if it is live. Null when unset, unknown, not live or unreadable:
 * the landing then shows only the invite field, never a broken demo button.
 */
export async function readDemoStudy(id = process.env.DEMO_STUDY_ID?.trim()): Promise<DemoStudy | null> {
  if (!id) return null;
  try {
    const campaign = await getCampaign(id);
    if (!campaign) return null;
    const taken = slotsTaken(await listCampaignSessions(campaign.id), Date.now());
    return toDemoStudy(campaign, campaign.maxParticipants - taken);
  } catch (err) {
    console.error("[landing] could not read the demo study", err);
    return null;
  }
}
