import { createHmac } from "node:crypto";
import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign } from "@/lib/research/contract";
import type { ParticipantRow, SessionRow } from "@/lib/research/store";

vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  fetchStudy: vi.fn(),
}));

vi.mock("@/lib/research/store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/store")>()),
  getCampaign: vi.fn(),
  getSession: vi.fn(),
  getSessionByConversation: vi.fn(),
  getParticipant: vi.fn(),
  getReward: vi.fn(async () => null),
  finishSession: vi.fn(),
  recordWebhookEvent: vi.fn(async () => true),
  forgetWebhookEvent: vi.fn(async () => {}),
  consumeChallenge: vi.fn(),
  upsertParticipant: vi.fn(),
  findParticipant: vi.fn(async () => null),
  rotateParticipantToken: vi.fn(),
  insertChallenge: vi.fn(async () => {}),
  listParticipantSessions: vi.fn(async () => []),
  recordReview: vi.fn(async (_id: string, review: unknown) => review),
  decideReview: vi.fn(),
  listCampaignSessions: vi.fn(async () => []),
  getInsights: vi.fn(async () => null),
  clearInsights: vi.fn(async () => {}),
  saveInsights: vi.fn(async () => {}),
  getSnapshot: vi.fn(),
  updateDraft: vi.fn(),
  reserveSlot: vi.fn(),
}));

vi.mock("@/lib/research/elevenlabs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/elevenlabs")>()),
  getSignedUrl: vi.fn(),
}));

vi.mock("@/lib/research/ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/ai")>()),
  checkRelevance: vi.fn(),
  proposeStudy: vi.fn(),
}));

vi.mock("@/lib/research/routes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/routes")>()),
  requireOwnedCampaign: vi.fn(),
}));

vi.mock("@/lib/research/settlement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/settlement")>()),
  claimReward: vi.fn(),
}));

vi.mock("@/lib/research/service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/research/service")>()),
  checkWalletEligibility: vi.fn(),
}));

const store = await import("@/lib/research/store");
const chain = await import("@/lib/chain");
const settlement = await import("@/lib/research/settlement");
const service = await import("@/lib/research/service");
const ai = await import("@/lib/research/ai");
const routes = await import("@/lib/research/routes");
const elevenlabs = await import("@/lib/research/elevenlabs");
const webhook = await import("@/app/api/webhooks/elevenlabs/route");
const claim = await import("@/app/api/research/rewards/claim/route");
const verify = await import("@/app/api/research/participants/verify/route");
const challenge = await import("@/app/api/research/participants/challenge/route");
const interviews = await import("@/app/api/research/interviews/route");
const reviewRoute = await import("@/app/api/research/campaigns/[id]/sessions/[sessionId]/review/route");
const reportRoute = await import("@/app/api/research/campaigns/[id]/report/route");
const redraftRoute = await import("@/app/api/research/campaigns/[id]/redraft/route");
const { CONSENT_VERSION } = await import("@/lib/research/contract");
const { consentCoversReview } = await import("@/lib/research/review");

const CAMPAIGN_ID = "11111111-2222-4333-8444-555555555555";
const SESSION_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const PARTICIPANT_ID = "99999999-8888-4777-8666-555555555555";
const AGENT = "agent_test";
const SECRET = "whsec_test";
const participantWallet = Keypair.generate();

const campaign = {
  id: CAMPAIGN_ID,
  status: "live",
  completion: { minDurationSecs: 60, minUserTurns: 2 },
  objective: "Why Jupiter users went quiet",
  interviewGuide: { openingQuestion: "o", questions: ["What changed?"], followUpRules: [], avoid: [] },
  eligibility: { programIds: [], programLabel: "Jupiter", network: "mainnet-beta", minInteractions: 1, minInactiveDays: 30, scanLimit: 50 },
  sponsorWallet: Keypair.generate().publicKey.toBase58(),
  rewardUnits: "5000000",
  grossUnitsPerReward: "5102040",
  maxParticipants: 10,
} as unknown as Campaign;

const session = (over: Partial<SessionRow> = {}): SessionRow => ({
  id: SESSION_ID,
  campaign_id: CAMPAIGN_ID,
  participant_id: PARTICIPANT_ID,
  status: "in_progress",
  reserved_at: new Date(Date.now() - 60_000).toISOString(),
  expires_at: new Date(Date.now() + 60_000).toISOString(),
  conversation_id: "conv_1",
  completion: null,
  transcript: null,
  completed_at: null,
  review: null,
  ...over,
});

const passedCompletion = { passed: true, durationSecs: 90, userTurns: 3, reasons: [] };
const review = (status: "clear" | "flagged" | "approved" | "rejected") => ({
  status,
  reason: "r",
  model: "m",
  checkedAt: "2026-11-28T00:00:00Z",
  reviewedAt: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ELEVENLABS_API_KEY = "xi";
  process.env.ELEVENLABS_AGENT_ID = AGENT;
  process.env.ELEVENLABS_WEBHOOK_SECRET = SECRET;
  vi.mocked(store.getCampaign).mockResolvedValue(campaign);
  vi.mocked(ai.checkRelevance).mockResolvedValue({ onTopic: true, reason: "Talks about swaps." });
});

function webhookRequest(data: Record<string, unknown>, secret = SECRET) {
  const raw = JSON.stringify({ type: "post_call_transcription", event_timestamp: 1, data });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return new Request("http://localhost/api/webhooks/elevenlabs", {
    method: "POST",
    headers: { "elevenlabs-signature": `t=${t},v0=${sig}` },
    body: raw,
  });
}

describe("POST /api/research/campaigns/:id/redraft", () => {
  it("updates only study content when a reservation can land during proposal generation", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    try {
      const draft: Campaign = { ...campaign, status: "draft", snapshotId: "snapshot", feeBps: 200 };
      const metrics = {
        ...campaign.eligibility,
        rpcHost: "rpc.example",
        inactivityDays: 30,
        scanLimitPerWallet: 50,
        cohortSize: 1,
        walletsWithActivity: 1,
        inactiveWallets: 1,
        activeWallets: 0,
        inactiveRate: 1,
        medianDaysSinceLast: 45,
        walletsWithErrors: 0,
        computedAt: "2026-11-28T00:00:00Z",
        definition: "Inactive for thirty days",
      };
      vi.mocked(routes.requireOwnedCampaign).mockResolvedValue({ sponsor: draft.sponsorWallet, campaign: draft });
      vi.mocked(store.getSnapshot).mockResolvedValue({ id: "snapshot", sponsorWallet: draft.sponsorWallet, metrics, wallets: [] });
      vi.mocked(chain.fetchStudy).mockResolvedValue(null);
      vi.mocked(ai.proposeStudy).mockResolvedValue({
        proposal: {
          ...ai.normalizeProposal({}, metrics),
          title: "Revised interview",
          rewardUsd: 9,
          maxParticipants: 4,
        },
        raw: {},
      });
      vi.mocked(store.updateDraft).mockResolvedValue({ ...draft, title: "Revised interview" });

      const response = await redraftRoute.POST(
        new Request("http://localhost/api/research/campaigns/redraft", { method: "POST" }),
        { params: Promise.resolve({ id: draft.id }) },
      );
      expect(response.status).toBe(200);
      expect(store.updateDraft).toHaveBeenCalledOnce();
      const [id, patch] = vi.mocked(store.updateDraft).mock.calls[0];
      expect(id).toBe(draft.id);
      expect(patch).toMatchObject({ title: "Revised interview" });
      for (const field of ["reward_units", "max_participants", "fee_bps", "gross_units_per_reward"]) {
        expect(patch).not.toHaveProperty(field);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

const doneConversation = {
  conversation_id: "conv_1",
  agent_id: AGENT,
  status: "done",
  metadata: { call_duration_secs: 90 },
  transcript: [
    { role: "agent", message: "Hi" },
    { role: "user", message: "first" },
    { role: "user", message: "second" },
  ],
  conversation_initiation_client_data: { dynamic_variables: { session_id: SESSION_ID } },
};

describe("POST /api/webhooks/elevenlabs", () => {
  it("rejects an unsigned or wrongly signed delivery", async () => {
    const res = await webhook.POST(webhookRequest(doneConversation, "wrong"));
    expect(res.status).toBe(401);
    expect(store.finishSession).not.toHaveBeenCalled();
  });

  it("completes the bound session from an authenticated delivery", async () => {
    vi.mocked(store.getSessionByConversation).mockResolvedValue(session());
    vi.mocked(store.finishSession).mockResolvedValue(session({ status: "completed" }));
    const res = await webhook.POST(webhookRequest(doneConversation));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ applied: true });
    const [, outcome] = vi.mocked(store.finishSession).mock.calls[0];
    expect(outcome.completion).toMatchObject({ passed: true, userTurns: 2, durationSecs: 90 });
  });

  it("treats a redelivery as a duplicate", async () => {
    vi.mocked(store.recordWebhookEvent).mockResolvedValueOnce(false);
    const res = await webhook.POST(webhookRequest(doneConversation));
    expect(await res.json()).toMatchObject({ duplicate: true });
    expect(store.finishSession).not.toHaveBeenCalled();
  });

  it("ignores another agent's conversation and a missing or mismatched session id", async () => {
    vi.mocked(store.getSessionByConversation).mockResolvedValue(session());
    let res = await webhook.POST(webhookRequest({ ...doneConversation, agent_id: "agent_other" }));
    expect(await res.json()).toMatchObject({ applied: false, reason: "agent_mismatch" });
    res = await webhook.POST(
      webhookRequest({
        ...doneConversation,
        conversation_initiation_client_data: { dynamic_variables: { session_id: "someone-else" } },
      }),
    );
    expect(await res.json()).toMatchObject({ applied: false, reason: "session_mismatch" });
    res = await webhook.POST(
      webhookRequest({ ...doneConversation, conversation_initiation_client_data: { dynamic_variables: {} } }),
    );
    expect(await res.json()).toMatchObject({ applied: false, reason: "session_mismatch" });
    expect(store.finishSession).not.toHaveBeenCalled();
  });

  it("answers 200 for an unbound conversation and forgets the event for a later sync", async () => {
    vi.mocked(store.getSessionByConversation).mockResolvedValue(null);
    const res = await webhook.POST(webhookRequest(doneConversation));
    expect(await res.json()).toMatchObject({ unbound: true });
    expect(store.forgetWebhookEvent).toHaveBeenCalled();
  });
});

// A participant token whose hash matches the stored row.
async function participantAuth(over: Partial<ParticipantRow> = {}) {
  const { issueToken, formatToken } = await import("@/lib/research/auth");
  const t = issueToken();
  vi.mocked(store.getParticipant).mockResolvedValue({
    id: PARTICIPANT_ID,
    campaign_id: CAMPAIGN_ID,
    wallet: participantWallet.publicKey.toBase58(),
    token_hash: t.hash,
    consent_version: CONSENT_VERSION,
    eligible: true,
    eligibility: { activity: {} as never, reasons: [] },
    ...over,
  });
  return `Bearer ${formatToken(PARTICIPANT_ID, t.secret)}`;
}

function claimRequest(auth: string | null, sessionId = SESSION_ID) {
  return new Request("http://localhost/api/research/rewards/claim", {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
    body: JSON.stringify({ sessionId }),
  });
}

describe("POST /api/research/rewards/claim", () => {
  it("requires a participant token", async () => {
    expect((await claim.POST(claimRequest(null))).status).toBe(401);
    expect((await claim.POST(claimRequest("Bearer forged.token-value-that-is-long"))).status).toBe(401);
  });

  it("refuses a session that did not pass the completion criteria", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(
      session({ status: "rejected", completion: { passed: false, durationSecs: 10, userTurns: 0, reasons: [] } }),
    );
    expect((await claim.POST(claimRequest(auth))).status).toBe(403);
    expect(settlement.claimReward).not.toHaveBeenCalled();
  });

  it("refuses someone else's session", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(session({ participant_id: "other" }));
    expect((await claim.POST(claimRequest(auth))).status).toBe(404);
  });

  it("pays the verified wallet the campaign amount", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(
      session({ status: "completed", completion: { passed: true, durationSecs: 90, userTurns: 3, reasons: [] } }),
    );
    vi.mocked(settlement.claimReward).mockResolvedValue({
      status: "paid",
      wallet: participantWallet.publicKey.toBase58(),
      amountUnits: "5000000",
      grossUnits: "5102040",
      lockTx: "L",
      releaseTx: "R",
      error: null,
    });
    const res = await claim.POST(claimRequest(auth));
    expect(res.status).toBe(200);
    expect(settlement.claimReward).toHaveBeenCalledWith(campaign, participantWallet.publicKey.toBase58(), SESSION_ID);
  });

  it("surfaces a duplicate claim as 409 already_claimed", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(
      session({ status: "completed", completion: { passed: true, durationSecs: 90, userTurns: 3, reasons: [] } }),
    );
    vi.mocked(settlement.claimReward).mockRejectedValue(
      new settlement.ClaimError("Duplicate claim rejected", 409, "already_claimed"),
    );
    const res = await claim.POST(claimRequest(auth));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "already_claimed" });
  });

  it("records a clear relevance review before paying", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", completion: passedCompletion }));
    vi.mocked(settlement.claimReward).mockResolvedValue({} as never);
    expect((await claim.POST(claimRequest(auth))).status).toBe(200);
    expect(vi.mocked(store.recordReview).mock.calls[0][1]).toMatchObject({ status: "clear" });
  });

  it("holds an off-topic interview for the sponsor instead of paying or refusing", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", completion: passedCompletion }));
    vi.mocked(ai.checkRelevance).mockResolvedValue({ onTopic: false, reason: "Talks about the weather." });
    const res = await claim.POST(claimRequest(auth));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "under_review", review: { status: "flagged" } });
    expect(settlement.claimReward).not.toHaveBeenCalled();
  });

  it("flags, never refuses, when the relevance check cannot run", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", completion: passedCompletion }));
    vi.mocked(ai.checkRelevance).mockRejectedValue(new Error("ANTHROPIC_API_KEY is not set"));
    const res = await claim.POST(claimRequest(auth));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "under_review", review: { status: "flagged", model: null } });
    expect(settlement.claimReward).not.toHaveBeenCalled();
  });

  it("pays an approved interview without checking again", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(
      session({ status: "completed", completion: passedCompletion, review: review("approved") }),
    );
    vi.mocked(settlement.claimReward).mockResolvedValue({} as never);
    expect((await claim.POST(claimRequest(auth))).status).toBe(200);
    expect(ai.checkRelevance).not.toHaveBeenCalled();
  });

  it("skips the review when the wallet already has a reward, so a paid claim stays a duplicate", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", completion: passedCompletion }));
    vi.mocked(store.getReward).mockResolvedValueOnce({ status: "paid" } as never);
    vi.mocked(settlement.claimReward).mockRejectedValue(
      new settlement.ClaimError("Duplicate claim rejected", 409, "already_claimed"),
    );
    const res = await claim.POST(claimRequest(auth));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "already_claimed" });
    expect(ai.checkRelevance).not.toHaveBeenCalled();
    expect(store.recordReview).not.toHaveBeenCalled();
  });

  it("never flags a participant whose consent predates the review", async () => {
    const auth = await participantAuth({ consent_version: "2026-11-28" });
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", completion: passedCompletion }));
    vi.mocked(ai.checkRelevance).mockResolvedValue({ onTopic: false, reason: "Talks about the weather." });
    vi.mocked(settlement.claimReward).mockResolvedValue({} as never);
    expect((await claim.POST(claimRequest(auth))).status).toBe(200);
    expect(ai.checkRelevance).not.toHaveBeenCalled();
    expect(vi.mocked(store.recordReview).mock.calls[0][1]).toMatchObject({ status: "clear", model: null });
  });

  it("answers a rejected review with 403 review_rejected", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getSession).mockResolvedValue(
      session({ status: "rejected", completion: passedCompletion, review: review("rejected") }),
    );
    const res = await claim.POST(claimRequest(auth));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "review_rejected" });
    expect(settlement.claimReward).not.toHaveBeenCalled();
  });
});

describe("POST /api/research/campaigns/:id/sessions/:sessionId/review", () => {
  const reviewRequest = (decision: unknown) =>
    new Request(`http://localhost/api/research/campaigns/${CAMPAIGN_ID}/sessions/${SESSION_ID}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision }),
    });
  const ctx = { params: Promise.resolve({ id: CAMPAIGN_ID, sessionId: SESSION_ID }) };

  beforeEach(() => {
    vi.mocked(routes.requireOwnedCampaign).mockResolvedValue({ sponsor: campaign.sponsorWallet, campaign });
  });

  it("is for the study's sponsor only", async () => {
    vi.mocked(routes.requireOwnedCampaign).mockResolvedValue(new Response(null, { status: 401 }));
    expect((await reviewRoute.POST(reviewRequest("approve"), ctx)).status).toBe(401);
    expect(store.decideReview).not.toHaveBeenCalled();
  });

  it("approves a flagged interview", async () => {
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", review: review("flagged") }));
    vi.mocked(store.decideReview).mockImplementation(async (_id, r) => session({ status: "completed", review: r }));
    const res = await reviewRoute.POST(reviewRequest("approve"), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "approved", reason: "" });
    expect(vi.mocked(store.decideReview).mock.calls[0][1].reviewedAt).toBeTruthy();
  });

  it("keeps findings generated before a rejected interview had even completed", async () => {
    vi.mocked(store.getSession).mockResolvedValue(
      session({ status: "completed", completed_at: "2026-11-27T12:00:00+00:00", review: review("flagged") }),
    );
    vi.mocked(store.decideReview).mockImplementation(async (_id, r) => session({ status: "rejected", review: r }));
    vi.mocked(store.getInsights).mockResolvedValueOnce({ generatedAt: "2026-11-27T06:00:00Z" } as never);
    expect((await reviewRoute.POST(reviewRequest("reject"), ctx)).status).toBe(200);
    expect(store.clearInsights).not.toHaveBeenCalled();
  });

  it("drops findings generated before a rejected interview was checked, keeps later ones", async () => {
    vi.mocked(store.getSession).mockResolvedValue(
      session({ status: "completed", completed_at: "2026-11-26T12:00:00+00:00", review: review("flagged") }),
    );
    vi.mocked(store.decideReview).mockImplementation(async (_id, r) => session({ status: "rejected", review: r }));
    vi.mocked(store.getInsights).mockResolvedValueOnce({ generatedAt: "2026-11-27T00:00:00Z" } as never);
    expect((await reviewRoute.POST(reviewRequest("reject"), ctx)).status).toBe(200);
    expect(store.clearInsights).toHaveBeenCalledWith(CAMPAIGN_ID);

    vi.mocked(store.clearInsights).mockClear();
    vi.mocked(store.getInsights).mockResolvedValueOnce({ generatedAt: "2026-11-29T00:00:00Z" } as never);
    expect((await reviewRoute.POST(reviewRequest("reject"), ctx)).status).toBe(200);
    expect(store.clearInsights).not.toHaveBeenCalled();
  });

  it("refuses to reject an interview whose reward is already allocated", async () => {
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", review: review("flagged") }));
    vi.mocked(store.getParticipant).mockResolvedValue({ wallet: participantWallet.publicKey.toBase58() } as never);
    vi.mocked(store.getReward).mockResolvedValueOnce({ status: "allocated" } as never);
    expect((await reviewRoute.POST(reviewRequest("reject"), ctx)).status).toBe(409);
    expect(store.decideReview).not.toHaveBeenCalled();
  });

  it("refuses a bad decision, another study's interview and one that is not flagged", async () => {
    vi.mocked(store.getSession).mockResolvedValue(session({ status: "completed", review: review("clear") }));
    expect((await reviewRoute.POST(reviewRequest("maybe"), ctx)).status).toBe(400);
    expect((await reviewRoute.POST(reviewRequest("reject"), ctx)).status).toBe(409);
    vi.mocked(store.getSession).mockResolvedValue(session({ campaign_id: "other", review: review("flagged") }));
    expect((await reviewRoute.POST(reviewRequest("reject"), ctx)).status).toBe(404);
    expect(store.decideReview).not.toHaveBeenCalled();
  });
});

describe("POST /api/research/campaigns/:id/report", () => {
  const reportRequest = () =>
    new Request(`http://localhost/api/research/campaigns/${CAMPAIGN_ID}/report`, { method: "POST" });
  const ctx = { params: Promise.resolve({ id: CAMPAIGN_ID }) };
  const transcript = [{ role: "user" as const, message: "I stopped swapping", timeInCallSecs: 5 }];

  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test";
    vi.mocked(routes.requireOwnedCampaign).mockResolvedValue({ sponsor: campaign.sponsorWallet, campaign });
    vi.mocked(store.getParticipant).mockResolvedValue({ consent_version: CONSENT_VERSION } as never);
  });

  it("reviews an unchecked interview before using it, and leaves flagged ones out", async () => {
    vi.mocked(store.listCampaignSessions).mockResolvedValue([
      session({ id: "s-unchecked", status: "completed", transcript }),
      session({ id: "s-flagged", status: "completed", transcript, review: review("flagged") }),
    ]);
    vi.mocked(ai.checkRelevance).mockResolvedValue({ onTopic: false, reason: "Off-topic." });
    const res = await reportRoute.POST(reportRequest(), ctx);
    expect(res.status).toBe(409);
    expect(ai.checkRelevance).toHaveBeenCalledTimes(1);
    expect(vi.mocked(store.recordReview).mock.calls[0][0]).toBe("s-unchecked");
    expect(store.clearInsights).toHaveBeenCalledWith(CAMPAIGN_ID);
    expect(store.saveInsights).not.toHaveBeenCalled();
  });
});

describe("consentCoversReview", () => {
  it("is true from the consent that names the review", () => {
    expect(consentCoversReview(CONSENT_VERSION)).toBe(true);
    expect(consentCoversReview("2026-11-28.10")).toBe(true);
    expect(consentCoversReview("2026-12-01")).toBe(true);
    expect(consentCoversReview("2026-11-28")).toBe(false);
    expect(consentCoversReview("garbage")).toBe(false);
    expect(consentCoversReview(null)).toBe(false);
  });
});

describe("POST /api/research/participants/verify", () => {
  type VerifyBody = { token: string; eligible: boolean; reasons: string[] };
  const nonce = "0123456789abcdef0123456789abcdef";
  const message = "polliny.xyz wants you to prove you own this Solana wallet.";
  const sign = (kp: Keypair) =>
    utils.bytes.bs58.encode(ed25519.sign(new TextEncoder().encode(message), kp.secretKey.slice(0, 32)));
  const request = (signature: string, consent: unknown = true) =>
    new Request("http://localhost/api/research/participants/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        campaignId: CAMPAIGN_ID,
        wallet: participantWallet.publicKey.toBase58(),
        nonce,
        signature,
        consent,
      }),
    });

  it("requires consent", async () => {
    expect((await verify.POST(request(sign(participantWallet), false))).status).toBe(400);
  });

  it("rejects a replayed (already consumed) challenge", async () => {
    vi.mocked(store.consumeChallenge).mockResolvedValue(null);
    const res = await verify.POST(request(sign(participantWallet)));
    expect(res.status).toBe(401);
    expect(service.checkWalletEligibility).not.toHaveBeenCalled();
  });

  it("rejects a signature from another key", async () => {
    vi.mocked(store.consumeChallenge).mockResolvedValue(message);
    const res = await verify.POST(request(sign(Keypair.generate())));
    expect(res.status).toBe(401);
  });

  it("verifies ownership, checks eligibility and returns a token", async () => {
    vi.mocked(store.consumeChallenge).mockResolvedValue(message);
    vi.mocked(service.checkWalletEligibility).mockResolvedValue({
      activity: { daysSinceLast: 43 } as never,
      eligible: true,
      reasons: [],
    });
    vi.mocked(store.upsertParticipant).mockImplementation(async (p) => ({ id: PARTICIPANT_ID, ...p }) as never);
    const res = await verify.POST(request(sign(participantWallet)));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string; eligible: boolean };
    expect(body.eligible).toBe(true);
    expect(body.token.startsWith(`${PARTICIPANT_ID}.`)).toBe(true);
  });

  it("never lets the sponsor's own wallet take part", async () => {
    vi.mocked(store.getCampaign).mockResolvedValue({
      ...campaign,
      sponsorWallet: participantWallet.publicKey.toBase58(),
    } as Campaign);
    vi.mocked(store.consumeChallenge).mockResolvedValue(message);
    vi.mocked(service.checkWalletEligibility).mockResolvedValue({
      activity: { daysSinceLast: 43 } as never,
      eligible: true,
      reasons: [],
    });
    vi.mocked(store.upsertParticipant).mockImplementation(async (p) => ({ id: PARTICIPANT_ID, ...p }) as never);
    const body = (await (await verify.POST(request(sign(participantWallet)))).json()) as VerifyBody;
    expect(body.eligible).toBe(false);
    expect(body.reasons[0]).toMatch(/funds the study/);
    expect(vi.mocked(store.upsertParticipant).mock.calls[0][0].eligible).toBe(false);
  });

  describe("on a closed study", () => {
    const closedCampaign = { ...campaign, status: "closed" } as Campaign;
    const stored: ParticipantRow = {
      id: PARTICIPANT_ID,
      campaign_id: CAMPAIGN_ID,
      wallet: participantWallet.publicKey.toBase58(),
      token_hash: "old",
      consent_version: CONSENT_VERSION,
      eligible: true,
      eligibility: { activity: { daysSinceLast: 43 } as never, reasons: [] },
    };

    beforeEach(() => {
      vi.mocked(store.getCampaign).mockResolvedValue(closedCampaign);
      vi.mocked(store.consumeChallenge).mockResolvedValue(message);
      vi.mocked(store.findParticipant).mockResolvedValue(null);
    });

    it("refuses a wallet that never took part", async () => {
      const res = await verify.POST(request(sign(participantWallet)));
      expect(res.status).toBe(403);
      expect(store.upsertParticipant).not.toHaveBeenCalled();
      expect(store.rotateParticipantToken).not.toHaveBeenCalled();
    });

    it("lets a wallet that took part back in with a new token and its recorded eligibility", async () => {
      vi.mocked(store.findParticipant).mockResolvedValue(stored);
      vi.mocked(store.rotateParticipantToken).mockImplementation(async (id, hash) => ({ ...stored, id, token_hash: hash }));
      const res = await verify.POST(request(sign(participantWallet)));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { token: string; eligible: boolean };
      expect(body.eligible).toBe(true);
      expect(body.token.startsWith(`${PARTICIPANT_ID}.`)).toBe(true);
      expect(service.checkWalletEligibility).not.toHaveBeenCalled();
      expect(store.upsertParticipant).not.toHaveBeenCalled();
    });

    it("still checks the signature", async () => {
      vi.mocked(store.findParticipant).mockResolvedValue(stored);
      const res = await verify.POST(request(sign(Keypair.generate())));
      expect(res.status).toBe(401);
      expect(store.rotateParticipantToken).not.toHaveBeenCalled();
    });

    it("issues closed-study challenges without looking up wallet participation", async () => {
      const challengeRequest = () =>
        new Request("http://localhost/api/research/participants/challenge", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ campaignId: CAMPAIGN_ID, wallet: participantWallet.publicKey.toBase58() }),
        });
      expect((await challenge.POST(challengeRequest())).status).toBe(200);
      vi.mocked(store.findParticipant).mockResolvedValue(stored);
      expect((await challenge.POST(challengeRequest())).status).toBe(200);
      expect(store.findParticipant).not.toHaveBeenCalled();
      expect(store.insertChallenge).toHaveBeenCalledTimes(2);
    });
  });
});

describe("GET /api/research/interviews", () => {
  const get = (auth: string | null) =>
    new Request("http://localhost/api/research/interviews", { headers: auth ? { authorization: auth } : {} });

  it("requires a participant token", async () => {
    expect((await interviews.GET(get(null))).status).toBe(401);
  });

  it("returns the participant's passed interview so it can be claimed", async () => {
    const auth = await participantAuth();
    vi.mocked(store.listParticipantSessions).mockResolvedValue([
      session({ id: "a1", status: "expired" }),
      session({ status: "completed", completion: { passed: true, durationSecs: 90, userTurns: 3, reasons: [] } }),
    ]);
    const res = await interviews.GET(get(auth));
    expect(await res.json()).toEqual({ sessionId: SESSION_ID, status: "completed" });
    expect(store.listParticipantSessions).toHaveBeenCalledWith(PARTICIPANT_ID);
  });

  it("says when the interview is rejected, so a live study can offer another", async () => {
    const auth = await participantAuth();
    vi.mocked(store.listParticipantSessions).mockResolvedValue([session({ status: "rejected" })]);
    expect(await (await interviews.GET(get(auth))).json()).toEqual({ sessionId: SESSION_ID, status: "rejected" });
  });

  it("has nothing to restore from a bare reservation", async () => {
    const auth = await participantAuth();
    vi.mocked(store.listParticipantSessions).mockResolvedValue([session({ status: "reserved", conversation_id: null })]);
    expect(await (await interviews.GET(get(auth))).json()).toEqual({ sessionId: null, status: null });
  });
});

describe("POST /api/research/interviews", () => {
  const post = (auth: string) =>
    new Request("http://localhost/api/research/interviews", { method: "POST", headers: { authorization: auth } });

  beforeEach(() => {
    vi.mocked(chain.fetchStudy).mockResolvedValue({ closed: false } as never);
    vi.mocked(store.listParticipantSessions).mockResolvedValue([]);
  });

  it("refuses the sponsor's own wallet even when it was stored as eligible", async () => {
    const auth = await participantAuth();
    vi.mocked(store.getCampaign).mockResolvedValue({ ...campaign, sponsorWallet: participantWallet.publicKey.toBase58() } as Campaign);
    const res = await interviews.POST(post(auth));
    expect(res.status).toBe(403);
    expect(elevenlabs.getSignedUrl).not.toHaveBeenCalled();
    expect(store.reserveSlot).not.toHaveBeenCalled();
  });

  it("points to a started interview without asking the voice service", async () => {
    const auth = await participantAuth();
    vi.mocked(store.listParticipantSessions).mockResolvedValue([
      session({ id: "old", status: "expired", reserved_at: "2026-11-29T02:00:00Z" }),
      session({ id: "live", status: "in_progress", reserved_at: "2026-11-29T01:00:00Z" }),
    ]);
    const res = await interviews.POST(post(auth));
    expect(res.status).toBe(409);
    expect((await res.json()).sessionId).toBe("live");
    expect(elevenlabs.getSignedUrl).not.toHaveBeenCalled();
    expect(store.reserveSlot).not.toHaveBeenCalled();
  });

  it("takes no place when the voice service refuses the session", async () => {
    const auth = await participantAuth();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(elevenlabs.getSignedUrl).mockRejectedValue(new Error("signed URL failed (401)"));
    const res = await interviews.POST(post(auth));
    expect(res.status).toBe(500);
    expect(store.reserveSlot).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it("reserves a place once the voice session is ready", async () => {
    const auth = await participantAuth({ eligibility: { activity: { daysSinceLast: null } as never, reasons: [] } });
    vi.mocked(elevenlabs.getSignedUrl).mockResolvedValue("wss://voice.test/session");
    vi.mocked(store.reserveSlot).mockResolvedValue({ sessionId: SESSION_ID, reused: false, expiresAt: "2026-11-29T01:00:00Z" });
    const res = await interviews.POST(post(auth));
    expect(res.status).toBe(200);
    expect((await res.json()).signedUrl).toBe("wss://voice.test/session");
    expect(store.reserveSlot).toHaveBeenCalledOnce();
  });

  it("takes no place when the study closed on-chain while the voice session was issued", async () => {
    const auth = await participantAuth();
    vi.mocked(chain.fetchStudy)
      .mockResolvedValueOnce({ closed: false } as never)
      .mockResolvedValueOnce({ closed: true } as never);
    vi.mocked(elevenlabs.getSignedUrl).mockResolvedValue("wss://voice.test/session");
    const res = await interviews.POST(post(auth));
    expect(res.status).toBe(409);
    expect(store.reserveSlot).not.toHaveBeenCalled();
  });
});

describe("pickRestorableSession", () => {
  it("prefers a passed interview, then a finished one, then one in progress", () => {
    const passed = session({ id: "p", status: "completed", completion: { passed: true, durationSecs: 90, userTurns: 3, reasons: [] } });
    const rejected = session({ id: "r", status: "rejected" });
    const live = session({ id: "l", status: "in_progress" });
    expect(store.pickRestorableSession([live, rejected, passed])?.id).toBe("p");
    expect(store.pickRestorableSession([live, rejected])?.id).toBe("r");
    expect(store.pickRestorableSession([live])?.id).toBe("l");
    expect(store.pickRestorableSession([])).toBeNull();
  });
});
