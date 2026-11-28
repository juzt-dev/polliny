import { parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { CHALLENGE_PURPOSE, CHALLENGE_TTL_MS, appDomain, challengeMessage, newNonce } from "@/lib/research/auth";
import type { Challenge } from "@/lib/research/contract";
import { noStore } from "@/lib/research/routes";
import { findParticipant, getCampaign, insertChallenge } from "@/lib/research/store";

/**
 * `POST /api/research/participants/challenge { campaignId, wallet }` → a
 * single-use message bound to domain, study, wallet, purpose and a 5-minute
 * expiry, for the wallet to sign (no transaction).
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  const wallet = parseWallet(body?.wallet)?.toBase58();
  const campaignId = typeof body?.campaignId === "string" ? body.campaignId : "";
  if (!wallet) return jsonError(400, "invalid wallet");
  try {
    const campaign = await getCampaign(campaignId);
    if (!campaign || campaign.status === "draft") return jsonError(404, "study not found or not open");
    // A closed study takes no one new, but a wallet that already took part
    // may sign in again to see its result and claim its reward.
    if (campaign.status === "closed" && !(await findParticipant(campaignId, wallet))) {
      return jsonError(403, "this study is closed to new participants");
    }
    const nonce = newNonce();
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS).toISOString();
    const message = challengeMessage({ domain: appDomain(request), campaignId, wallet, nonce, expiresAt });
    await insertChallenge({
      nonce,
      campaign_id: campaignId,
      wallet,
      purpose: CHALLENGE_PURPOSE,
      message,
      expires_at: expiresAt,
    });
    const out: Challenge = { nonce, message, expiresAt };
    return Response.json(out, { headers: noStore });
  } catch (err) {
    return internalError("research/challenge", err);
  }
}
