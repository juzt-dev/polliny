import { parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { verifyWalletSignature } from "@/lib/walletSignature";
import { CHALLENGE_PURPOSE, formatToken, issueToken } from "@/lib/research/auth";
import { CONSENT_VERSION, type VerifyResult } from "@/lib/research/contract";
import { noStore } from "@/lib/research/routes";
import { checkWalletEligibility } from "@/lib/research/service";
import { consumeChallenge, getCampaign, upsertParticipant } from "@/lib/research/store";

/**
 * `POST /api/research/participants/verify { campaignId, wallet, nonce, signature, consent }`
 * → VerifyResult. Consumes the challenge (single use), checks the ed25519
 * signature over its exact message, records consent, then runs the study's
 * on-chain eligibility rules against the wallet's public history.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "body must be a JSON object");
  const wallet = parseWallet(body.wallet);
  const campaignId = typeof body.campaignId === "string" ? body.campaignId : "";
  const nonce = typeof body.nonce === "string" ? body.nonce : "";
  if (!wallet) return jsonError(400, "invalid wallet");
  if (body.consent !== true) return jsonError(400, "consent is required to take part");
  if (!/^[0-9a-f]{32}$/.test(nonce)) return jsonError(400, "invalid nonce");

  try {
    const campaign = await getCampaign(campaignId);
    if (!campaign || campaign.status !== "live") return jsonError(404, "study not found or not open");
    const message = await consumeChallenge({
      nonce,
      campaignId,
      wallet: wallet.toBase58(),
      purpose: CHALLENGE_PURPOSE,
    });
    if (!message) return jsonError(401, "challenge expired or already used; request a new one");
    if (!verifyWalletSignature(wallet, message, body.signature)) return jsonError(401, "invalid signature");

    const { activity, eligible, reasons } = await checkWalletEligibility(wallet, campaign.eligibility);
    const token = issueToken();
    const participant = await upsertParticipant({
      campaign_id: campaignId,
      wallet: wallet.toBase58(),
      token_hash: token.hash,
      consent_version: CONSENT_VERSION,
      eligible,
      eligibility: { activity, reasons },
    });
    const out: VerifyResult = {
      token: formatToken(participant.id, token.secret),
      participantId: participant.id,
      eligible,
      reasons,
      activity,
    };
    return Response.json(out, { headers: noStore });
  } catch (err) {
    return internalError("research/verify", err);
  }
}
