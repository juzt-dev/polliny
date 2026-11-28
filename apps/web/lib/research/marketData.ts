import "server-only";
import type { Campaign, MarketStudy } from "@/lib/research/contract";
import { slotsTaken } from "@/lib/research/ledger";
import { toMarketStudy } from "@/lib/research/market";
import { getCampaign, listCampaignSessions, listMarketCampaigns } from "@/lib/research/store";

/** Places still open on a study right now. */
async function slotsLeft(c: Campaign, now: number): Promise<number> {
  return c.maxParticipants - slotsTaken(await listCampaignSessions(c.id), now);
}

/** The study market: live, public studies with places left, newest first, as cards and as campaigns. */
export async function loadMarket(now: number): Promise<{ studies: MarketStudy[]; campaigns: Campaign[] }> {
  const listed = (await listMarketCampaigns(50)).filter((c) => c.status === "live" && c.visibility === "public");
  const left = await Promise.all(listed.map((c) => slotsLeft(c, now)));
  const studies: MarketStudy[] = [];
  const campaigns: Campaign[] = [];
  listed.forEach((c, i) => {
    if (left[i] <= 0) return;
    studies.push(toMarketStudy(c, left[i]));
    campaigns.push(c);
  });
  return { studies, campaigns };
}

/**
 * The demo study (DEMO_STUDY_ID) to score next to the market, or null when it is
 * unset, unknown, not live, full, already listed or unreadable. A failure here never
 * fails the check: the demo is an extra.
 */
export async function loadDemoForMatch(now: number, listed: Campaign[]): Promise<Campaign | null> {
  const id = process.env.DEMO_STUDY_ID?.trim();
  if (!id || listed.some((c) => c.id === id)) return null;
  try {
    const demo = await getCampaign(id);
    if (!demo || demo.status !== "live") return null;
    return (await slotsLeft(demo, now)) > 0 ? demo : null;
  } catch (err) {
    console.error("[research/market] could not read the demo study", err);
    return null;
  }
}
