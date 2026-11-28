/**
 * End-to-end check of the research loop against a running app (next dev),
 * the local Supabase stack and Solana devnet. Real: wallet signatures,
 * mainnet behavioral reads, Supabase state, devnet funding, the on-chain
 * study budget, the verifier's allocation and payout, the duplicate-claim
 * rejection and the 402 guard on a study whose budget is not reserved.
 *
 * Simulated, and labeled as such in the output:
 * - the ElevenLabs call: the slot is reserved through the DB function the
 *   interview route uses, and the post-call webhook is signed locally with
 *   ELEVENLABS_WEBHOOK_SECRET (exactly what ElevenLabs sends);
 * - the study proposal when ANTHROPIC_API_KEY is not set (a fixture draft).
 *
 * Run from apps/web:
 *   node --env-file=.env.local --import tsx scripts/research-e2e.ts
 * Env (besides the app's .env.local):
 *   BASE_URL              app origin (default http://localhost:3000)
 *   SPONSOR_KEYPAIR       sponsor wallet keypair file (needs devnet SOL and USDC)
 *   PARTICIPANT_KEYPAIR   participant keypair file (may be empty; the app drips SOL)
 *   COHORT_WALLETS        optional comma-separated mainnet wallets for the signal
 *   E2E_REWARD_USD        reward per participant (default 1; the sponsor needs about 1.02x in USDC)
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { createHmac } from "node:crypto";
import { utils } from "@anchor-lang/core";
import { ed25519 } from "@noble/curves/ed25519";
import { createClient } from "@supabase/supabase-js";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { USDC_MINT, assertDevnet, explorerTx, fromUnits } from "@polliny/chain";
import { depositIx, openVaultIx, registerParticipantIx, reserveStudyIx } from "../lib/escrow";

const BASE = process.env.BASE_URL?.trim() || "http://localhost:3000";
const REWARD_USD = process.env.E2E_REWARD_USD?.trim() || "1";
const REWARD_UNITS = BigInt(Math.round(Number(REWARD_USD) * 1_000_000));
const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const usdcAta = (owner: PublicKey) =>
  PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), USDC_MINT.toBuffer()], ATA_PROGRAM)[0];
const JUPITER = "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4";

function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}
function keypair(name: string): Keypair {
  const p = env(name).replace(/^~\//, `${homedir()}/`);
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p, "utf8")) as number[]));
}
const sign = (kp: Keypair, message: string) =>
  utils.bytes.bs58.encode(ed25519.sign(new TextEncoder().encode(message), kp.secretKey.slice(0, 32)));
const step = (s: string) => console.log(`\n== ${s}`);
const makeDb = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_KEY"), { auth: { persistSession: false } });
type Db = ReturnType<typeof makeDb>;

let cookie = "";
async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { status: res.status, json };
}
function expectStatus(r: { status: number; json: unknown }, status: number, label: string) {
  if (r.status !== status) throw new Error(`${label}: expected ${status}, got ${r.status} ${JSON.stringify(r.json)}`);
}

async function main() {
  const connection = new Connection(env("SOLANA_RPC_URL"), "confirmed");
  await assertDevnet(connection);
  const sponsor = keypair("SPONSOR_KEYPAIR");
  const participant = keypair("PARTICIPANT_KEYPAIR");
  const db = makeDb();
  const sendTx = async (label: string, kp: Keypair, ixs: Parameters<Transaction["add"]>) => {
    const sig = await sendAndConfirmTransaction(connection, new Transaction().add(...ixs), [kp], { commitment: "confirmed" });
    console.log(`${label}: ${explorerTx(sig)}`);
    return sig;
  };

  step("Sponsor signs in with the wallet");
  const issuedAt = Math.floor(Date.now() / 1000);
  const loginMessage = `Polliny sponsor sign-in: ${sponsor.publicKey.toBase58()}:${issuedAt}`;
  expectStatus(
    await call("POST", "/api/research/session", {
      sponsor: sponsor.publicKey.toBase58(),
      message: loginMessage,
      signature: sign(sponsor, loginMessage),
    }),
    200,
    "sign in",
  );

  step("Analyze a wallet cohort (mainnet, read-only)");
  const cohort = (process.env.COHORT_WALLETS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const analyze = await call<{ id: string; metrics: Record<string, unknown> }>("POST", "/api/research/analyze", {
    programIds: [JUPITER],
    wallets: cohort.length ? cohort : [participant.publicKey.toBase58(), sponsor.publicKey.toBase58()],
    inactivityDays: 30,
    scanLimit: 20,
  });
  expectStatus(analyze, 200, "analyze");
  console.log(JSON.stringify(analyze.json.metrics, null, 2));

  step("Generate the study (Claude)");
  const gen = await call<{ id: string }>("POST", "/api/research/campaigns/generate", { snapshotId: analyze.json.id });
  let campaignId: string;
  if (gen.status === 200) {
    campaignId = gen.json.id;
    console.log("Claude proposal stored as draft", campaignId);
  } else if (gen.status === 503) {
    console.log("SIMULATED: ANTHROPIC_API_KEY not set; inserting a fixture draft (not Claude-generated).");
    campaignId = await insertFixtureDraft(db, sponsor.publicKey.toBase58(), analyze.json.id, analyze.json.metrics);
  } else {
    throw new Error(`generate: ${gen.status} ${JSON.stringify(gen.json)}`);
  }

  step(`Sponsor edits the draft: $${REWARD_USD} reward, 1 participant, open eligibility for the test wallet`);
  expectStatus(
    await call("PATCH", `/api/research/campaigns/${campaignId}`, {
      rewardUsd: REWARD_USD,
      maxParticipants: 1,
      eligibility: { minInactiveDays: 0, minInteractions: 0 },
      completion: { minDurationSecs: 60, minUserTurns: 2 },
    }),
    200,
    "patch",
  );

  step("Fund the devnet vault (sponsor signs)");
  type Funding = { vaultExists: boolean; depositUnits: string; study: object | null; ready: boolean; problems: string[] };
  let funding = (await call<Funding>("GET", `/api/research/campaigns/${campaignId}/funding`)).json;
  console.log(funding);
  if (!funding.vaultExists) await sendTx("open reward vault", sponsor, [await openVaultIx(sponsor.publicKey)]);
  const short = BigInt(funding.depositUnits);
  if (short > 0n) await sendTx(`deposit ${fromUnits(short)} USDC`, sponsor, [await depositIx(sponsor.publicKey, short)]);
  if (!funding.study) {
    await sendTx("reserve the study budget", sponsor, [await reserveStudyIx(sponsor.publicKey, campaignId, REWARD_UNITS, 1)]);
  }
  funding = (await call<Funding>("GET", `/api/research/campaigns/${campaignId}/funding`)).json;
  console.log(funding);
  const locked = await call("PATCH", `/api/research/campaigns/${campaignId}`, { rewardUsd: 2 });
  console.log(`edit the reward after reserving -> ${locked.status} ${JSON.stringify(locked.json)}`);
  if (locked.status !== 409) throw new Error("reward edit after reserving was not refused");

  step("Publish");
  expectStatus(await call("POST", `/api/research/campaigns/${campaignId}/publish`), 200, "publish");
  console.log(`share URL: ${BASE}/s/${campaignId}`);

  step("Participant proves wallet ownership and passes eligibility");
  cookie = "";
  const challenge = await call<{ nonce: string; message: string }>("POST", "/api/research/participants/challenge", {
    campaignId,
    wallet: participant.publicKey.toBase58(),
  });
  expectStatus(challenge, 200, "challenge");
  const verifyBody = {
    campaignId,
    wallet: participant.publicKey.toBase58(),
    nonce: challenge.json.nonce,
    signature: sign(participant, challenge.json.message),
    consent: true,
  };
  const verified = await call<{ token: string; eligible: boolean; reasons: string[]; activity: unknown }>(
    "POST",
    "/api/research/participants/verify",
    verifyBody,
  );
  expectStatus(verified, 200, "verify");
  console.log({ eligible: verified.json.eligible, reasons: verified.json.reasons, activity: verified.json.activity });
  const replay = await call("POST", "/api/research/participants/verify", verifyBody);
  console.log(`replayed signature -> ${replay.status} ${JSON.stringify(replay.json)}`);
  const auth = { authorization: `Bearer ${verified.json.token}` };

  step("SIMULATED interview: reserve slot (DB function), bind, signed post-call webhook");
  const participantId = verified.json.token.split(".")[0];
  const slot = await db.rpc("reserve_research_slot", { p_campaign_id: campaignId, p_participant_id: participantId, p_ttl_seconds: 900 });
  if (slot.error) throw new Error(slot.error.message);
  const sessionId = (slot.data as { session_id: string }[])[0].session_id;
  const conversationId = `conv_e2e_${randomUUID().slice(0, 8)}`;
  expectStatus(await call("POST", `/api/research/interviews/${sessionId}/bind`, { conversationId }, auth), 200, "bind");

  const early = await call("POST", "/api/research/rewards/claim", { sessionId }, auth);
  console.log(`claim before completion -> ${early.status} ${JSON.stringify(early.json)}`);

  const raw = JSON.stringify({
    type: "post_call_transcription",
    event_timestamp: Math.floor(Date.now() / 1000),
    data: {
      agent_id: env("ELEVENLABS_AGENT_ID"),
      conversation_id: conversationId,
      status: "done",
      metadata: { call_duration_secs: 75 },
      transcript: [
        { role: "agent", message: "I see this wallet last used Jupiter a while ago. Can you tell me about your last experience?", time_in_call_secs: 0 },
        { role: "user", message: "I moved my swaps to a wallet with built-in swaps because it was one less step.", time_in_call_secs: 8 },
        { role: "agent", message: "What made that extra step matter to you?", time_in_call_secs: 20 },
        { role: "user", message: "Honestly the price impact warnings confused me on small swaps.", time_in_call_secs: 26 },
        { role: "user", message: "I would come back if routes were explained more simply.", time_in_call_secs: 50 },
      ],
      conversation_initiation_client_data: { dynamic_variables: { session_id: sessionId } },
    },
  });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", env("ELEVENLABS_WEBHOOK_SECRET")).update(`${t}.${raw}`).digest("hex");
  const hook = await call("POST", "/api/webhooks/elevenlabs", raw, { "elevenlabs-signature": `t=${t},v0=${sig}` });
  console.log(`webhook -> ${hook.status} ${JSON.stringify(hook.json)}`);
  const forged = await call("POST", "/api/webhooks/elevenlabs", raw, { "elevenlabs-signature": `t=${t},v0=${"0".repeat(64)}` });
  console.log(`forged webhook -> ${forged.status} ${JSON.stringify(forged.json)}`);
  console.log((await call("GET", `/api/research/interviews/${sessionId}`, undefined, auth)).json);

  step("Claim the reward (devnet)");
  type ClaimBody = { code?: string; releaseTx?: string; lockTx?: string; review?: { status: string; reason: string } };
  const ata = usdcAta(participant.publicKey);
  const before = BigInt((await connection.getTokenAccountBalance(ata).catch(() => null))?.value.amount ?? "0");
  let claim = await call<ClaimBody>("POST", "/api/research/rewards/claim", { sessionId }, auth);
  if (claim.status === 409 && claim.json.code === "under_review") {
    // Claude flagged the transcript, or could not check it (no ANTHROPIC_API_KEY): the sponsor decides.
    console.log(`claim held for review -> ${JSON.stringify(claim.json.review)}`);
    expectStatus(
      await call("POST", "/api/research/session", {
        sponsor: sponsor.publicKey.toBase58(),
        message: loginMessage,
        signature: sign(sponsor, loginMessage),
      }),
      200,
      "sponsor sign in for review",
    );
    const decided = await call("POST", `/api/research/campaigns/${campaignId}/sessions/${sessionId}/review`, { decision: "approve" });
    expectStatus(decided, 200, "approve review");
    console.log(`sponsor approved -> ${JSON.stringify(decided.json)}`);
    claim = await call<ClaimBody>("POST", "/api/research/rewards/claim", { sessionId }, auth);
  } else {
    // The review runs before registration and payout, so either answer means it passed.
    const passed = claim.status === 200 || claim.json.code === "needs_registration";
    console.log(`relevance check -> ${passed ? "clear" : JSON.stringify(claim.json)}`);
  }
  if (claim.status === 409 && claim.json.code === "needs_registration") {
    const prep = await call<{ dripTx: string | null }>("POST", "/api/research/rewards/prepare-registration", {}, auth);
    console.log(`prepare-registration -> ${prep.status} ${JSON.stringify(prep.json)}`);
    if (prep.json.dripTx) {
      await connection.confirmTransaction(prep.json.dripTx, "confirmed");
    }
    await sendTx("register participant (participant signs)", participant, [await registerParticipantIx(participant.publicKey)]);
    claim = await call("POST", "/api/research/rewards/claim", { sessionId }, auth);
  }
  expectStatus(claim, 200, "claim");
  console.log(claim.json);
  if (claim.json.lockTx) console.log(`lock: ${explorerTx(claim.json.lockTx)}`);
  if (claim.json.releaseTx) console.log(`release: ${explorerTx(claim.json.releaseTx)}`);
  const after = BigInt((await connection.getTokenAccountBalance(ata)).value.amount);
  console.log(`participant USDC delta: ${fromUnits(after - before)} (expected ${REWARD_USD})`);
  if (after - before !== REWARD_UNITS) throw new Error("participant did not receive the exact reward");

  step("Second claim must be rejected");
  const again = await call("POST", "/api/research/rewards/claim", { sessionId }, auth);
  console.log(`second claim -> ${again.status} ${JSON.stringify(again.json)}`);
  if (again.status !== 409) throw new Error("duplicate claim was not rejected");

  step("No reserved budget: a second, larger study cannot go live");
  cookie = "";
  await call("POST", "/api/research/session", {
    sponsor: sponsor.publicKey.toBase58(),
    message: loginMessage,
    signature: sign(sponsor, loginMessage),
  });
  const big = await insertFixtureDraft(db, sponsor.publicKey.toBase58(), analyze.json.id, analyze.json.metrics, 50_000_000n, 10);
  const pub = await call("POST", `/api/research/campaigns/${big}/publish`);
  console.log(`publish underfunded study -> ${pub.status} ${JSON.stringify(pub.json)}`);
  if (pub.status !== 402) throw new Error("underfunded publish was not refused");

  step("Report");
  const report = await call<{ ledger: unknown }>("GET", `/api/research/campaigns/${campaignId}/report`);
  console.log(JSON.stringify(report.json.ledger, null, 2));
  console.log("\nE2E finished.");
}

async function insertFixtureDraft(
  db: Db,
  sponsor: string,
  snapshotId: string,
  metrics: Record<string, unknown>,
  rewardUnits = 1_000_000n,
  maxParticipants = 1,
): Promise<string> {
  const feeBps = 200;
  let gross = (rewardUnits * 10_000n) / BigInt(10_000 - feeBps);
  while (gross - (gross * BigInt(feeBps)) / 10_000n < rewardUnits) gross++;
  const { data, error } = await db
    .from("research_campaigns")
    .insert({
      sponsor_wallet: sponsor,
      snapshot_id: snapshotId,
      title: "E2E fixture study (not Claude-generated)",
      objective: "Understand why previously active Jupiter wallets stopped swapping.",
      rationale: "Fixture used by scripts/research-e2e.ts when Claude is not configured.",
      eligibility: {
        programIds: metrics.programIds,
        programLabel: metrics.programLabel,
        network: metrics.network,
        minInteractions: 1,
        minInactiveDays: 30,
        scanLimit: metrics.scanLimitPerWallet,
      },
      interview_guide: {
        openingQuestion: "I see this wallet last used {{protocol_name}} about {{days_since_last}} days ago. Can you tell me about your last experience?",
        questions: ["What were you trying to do the last time?", "What do you use instead now?"],
        followUpRules: ["Ask for a concrete example."],
        avoid: ["Suggesting reasons."],
      },
      completion: { minDurationSecs: 60, minUserTurns: 2 },
      reward_units: rewardUnits.toString(),
      max_participants: maxParticipants,
      fee_bps: feeBps,
      gross_units_per_reward: gross.toString(),
      proposal_raw: { fixture: true },
    } as never)
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return (data as { id: string }).id;
}

main().then(
  // Open RPC/websocket handles would otherwise keep the process alive.
  () => process.exit(0),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
