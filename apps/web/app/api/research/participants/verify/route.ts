import { parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { verifyWalletSignature } from "@/lib/walletSignature";
import { CHALLENGE_PURPOSE, formatToken, issueToken } from "@/lib/research/auth";
import { CONSENT_VERSION, type VerifyResult } from "@/lib/research/contract";
import { noStore } from "@/lib/research/routes";
import { checkWalletEligibility } from "@/lib/research/service";
import {
  consumeChallenge,
  findParticipant,
  getCampaign,
  rotateParticipantToken,
  upsertParticipant,
} from "@/lib/research/store";

const OWN_STUDY_REASON = "This wallet funds the study, so it cannot take part. Connect another wallet.";

/**
 * `POST /api/research/participants/verify { campaignId, wallet, nonce, signature, consent }`
 * → VerifyResult. Consumes the challenge (single use), checks the ed25519
 * signature over its exact message, records consent, then runs the study's
 * on-chain eligibility rules against the wallet's public history. On a
 * closed study only a wallet that already took part is let back in.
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
    if (!campaign || campaign.status === "draft") return jsonError(404, "study not found or not open");
    const message = await consumeChallenge({
      nonce,
      campaignId,
      wallet: wallet.toBase58(),
      purpose: CHALLENGE_PURPOSE,
    });
    if (!message) return jsonError(401, "challenge expired or already used; request a new one");
    if (!verifyWalletSignature(wallet, message, body.signature)) return jsonError(401, "invalid signature");

    const token = issueToken();
    if (campaign.status === "closed") {
      // Only a wallet that already took part comes back in, with the
      // eligibility it was checked against; it gets a new token to read its
      // session and claim, never a new interview (that route refuses a closed study).
      const existing = await findParticipant(campaignId, wallet.toBase58());
      if (!existing) return jsonError(403, "this study is closed to new participants");
      const back = await rotateParticipantToken(existing.id, token.hash);
      const out: VerifyResult = {
        token: formatToken(back.id, token.secret),
        participantId: back.id,
        eligible: back.eligible,
        reasons: back.eligibility.reasons,
        activity: back.eligibility.activity,
      };
      return Response.json(out, { headers: noStore });
    }

    const checked = await checkWalletEligibility(wallet, campaign.eligibility);
    const { activity } = checked;
    // The sponsor's own wallet would pay itself: it never takes part in its own study.
    const ownStudy = wallet.toBase58() === campaign.sponsorWallet;
    const eligible = checked.eligible && !ownStudy;
    const reasons = ownStudy ? [OWN_STUDY_REASON, ...checked.reasons] : checked.reasons;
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
