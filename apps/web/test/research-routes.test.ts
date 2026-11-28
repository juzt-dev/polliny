import { createHmac } from "node:crypto";
import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { Keypair } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign } from "@/lib/research/contract";
import type { ParticipantRow, SessionRow } from "@/lib/research/store";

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
const settlement = await import("@/lib/research/settlement");
const service = await import("@/lib/research/service");
const webhook = await import("@/app/api/webhooks/elevenlabs/route");
const claim = await import("@/app/api/research/rewards/claim/route");
const verify = await import("@/app/api/research/participants/verify/route");
const challenge = await import("@/app/api/research/participants/challenge/route");
const interviews = await import("@/app/api/research/interviews/route");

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
  expires_at: new Date(Date.now() + 60_000).toISOString(),
  conversation_id: "conv_1",
  completion: null,
  transcript: null,
  completed_at: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ELEVENLABS_API_KEY = "xi";
  process.env.ELEVENLABS_AGENT_ID = AGENT;
  process.env.ELEVENLABS_WEBHOOK_SECRET = SECRET;
  vi.mocked(store.getCampaign).mockResolvedValue(campaign);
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
});

describe("POST /api/research/participants/verify", () => {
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

  describe("on a closed study", () => {
    const closedCampaign = { ...campaign, status: "closed" } as Campaign;
    const stored: ParticipantRow = {
      id: PARTICIPANT_ID,
      campaign_id: CAMPAIGN_ID,
      wallet: participantWallet.publicKey.toBase58(),
      token_hash: "old",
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

    it("issues a challenge only to a wallet that took part", async () => {
      const challengeRequest = () =>
        new Request("http://localhost/api/research/participants/challenge", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ campaignId: CAMPAIGN_ID, wallet: participantWallet.publicKey.toBase58() }),
        });
      expect((await challenge.POST(challengeRequest())).status).toBe(403);
      expect(store.insertChallenge).not.toHaveBeenCalled();
      vi.mocked(store.findParticipant).mockResolvedValue(stored);
      expect((await challenge.POST(challengeRequest())).status).toBe(200);
      expect(store.insertChallenge).toHaveBeenCalledOnce();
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
    expect(await res.json()).toEqual({ sessionId: SESSION_ID });
    expect(store.listParticipantSessions).toHaveBeenCalledWith(PARTICIPANT_ID);
  });

  it("has nothing to restore from a bare reservation", async () => {
    const auth = await participantAuth();
    vi.mocked(store.listParticipantSessions).mockResolvedValue([session({ status: "reserved", conversation_id: null })]);
    expect(await (await interviews.GET(get(auth))).json()).toEqual({ sessionId: null });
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
