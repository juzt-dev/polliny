"use client";

import { PublicKey } from "@solana/web3.js";
import { ixRegisterAgent } from "@polliny/chain";
import { useEffect, useRef, useState } from "react";
import { TxLink } from "@/components/Addr";
import { ErrorNote, RewardLine, SourceChip, StatusPill } from "@/components/research/bits";
import { describeTxError, sendInstructions } from "@/lib/client/chain";
import {
  ApiError,
  daysAgo,
  isRewardView,
  loadParticipant,
  participantApi,
  researchApi,
  saveParticipant,
  signText,
  type StoredParticipant,
  useHydrated,
} from "@/lib/client/research";
import { loadSessionId, useInterview } from "@/lib/client/researchInterview";
import { useWallet } from "@/lib/client/wallet";
import type {
  Challenge,
  ClaimConflict,
  PublicCampaign,
  RewardView,
  SessionView,
  VerifyResult,
} from "@/lib/research/contract";
import { shortAddr, usdc } from "@/lib/format";

export function ParticipantPortal({ id }: { id: string }) {
  const [campaign, setCampaign] = useState<PublicCampaign | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const hydrated = useHydrated();
  /** undefined = not overridden this visit; falls back to sessionStorage. */
  const [override, setOverride] = useState<StoredParticipant | null | undefined>(undefined);
  const participant = override !== undefined ? override : hydrated ? loadParticipant(id) : null;

  useEffect(() => {
    researchApi<PublicCampaign>("GET", `/api/research/public/${id}`)
      .then(setCampaign)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Study not found"));
  }, [id]);

  const setParticipant = (p: StoredParticipant | null) => {
    saveParticipant(id, p);
    setOverride(p);
  };

  if (!campaign) {
    return (
      <div className="wrap rs-page rs-narrow">
        {loadError ? <ErrorNote text={loadError} /> : <p className="muted">Loading study…</p>}
      </div>
    );
  }

  return (
    <div className="wrap rs-page rs-narrow">
      <StudyCard campaign={campaign} />
      {campaign.status !== "live" ? (
        <p className="notice notice-error">This study is not accepting participants right now.</p>
      ) : !participant ? (
        <JoinStep campaign={campaign} onVerified={setParticipant} />
      ) : (
        <>
          <VerifiedCard participant={participant} onReset={() => setParticipant(null)} />
          {participant.verify.eligible ? (
            <InterviewStep key={participant.token} campaign={campaign} participant={participant} />
          ) : null}
        </>
      )}
    </div>
  );
}

function StudyCard({ campaign }: { campaign: PublicCampaign }) {
  const e = campaign.eligibility;
  return (
    <section className="rs-card rs-study">
      <div className="rs-card-head">
        <div>
          <p className="rs-eyebrow">Research study · paid interview</p>
          <h1>{campaign.title}</h1>
        </div>
        <StatusPill status={campaign.status} />
      </div>
      <p className="lede">{campaign.objective}</p>
      <dl className="rs-study-facts">
        <div>
          <dt>Reward</dt>
          <dd>
            <strong>{usdc(campaign.rewardUnits)} USDC</strong> <SourceChip kind="rewards" network="devnet" />
            <span className="small muted"> Devnet test token, no real value.</span>
          </dd>
        </div>
        <div>
          <dt>Who can join</dt>
          <dd>
            Wallets with at least {e.minInteractions} interaction{e.minInteractions === 1 ? "" : "s"} with{" "}
            {e.programLabel} on {e.network}, the last one {e.minInactiveDays}+ days ago (checked from the
            wallet&apos;s {e.scanLimit} most recent transactions).
          </dd>
        </div>
        <div>
          <dt>What counts as complete</dt>
          <dd>
            A voice conversation of at least {campaign.completion.minDurationSecs} seconds in which you answer
            at least {campaign.completion.minUserTurns} questions. Your opinions never affect the reward.
          </dd>
        </div>
        <div>
          <dt>Places left</dt>
          <dd>
            {campaign.slotsLeft} of {campaign.maxParticipants} · one reward per wallet
          </dd>
        </div>
      </dl>
    </section>
  );
}

function JoinStep({
  campaign,
  onVerified,
}: {
  campaign: PublicCampaign;
  onVerified: (p: StoredParticipant) => void;
}) {
  const wallet = useWallet();
  const [agreed, setAgreed] = useState<boolean[]>(() => campaign.consentText.map(() => false));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allAgreed = agreed.every(Boolean);

  async function verify() {
    setError(null);
    const address = wallet.address;
    if (!address) return setError("Connect your wallet first");
    setBusy(true);
    try {
      const challenge = await researchApi<Challenge>("POST", "/api/research/participants/challenge", {
        campaignId: campaign.id,
        wallet: address,
      });
      const signature = await signText(wallet.signMessage, challenge.message);
      const result = await researchApi<VerifyResult>("POST", "/api/research/participants/verify", {
        campaignId: campaign.id,
        wallet: address,
        nonce: challenge.nonce,
        signature,
        consent: true,
      });
      onVerified({ token: result.token, wallet: address, verify: result });
    } catch (err) {
      setError(err instanceof Error ? describeTxError(err) : "Verification failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rs-card" aria-labelledby="rs-join">
      <p className="rs-eyebrow">Step 1 · Consent and verify</p>
      <h2 id="rs-join">Before you start</h2>
      <ul className="rs-consent">
        {campaign.consentText.map((text, i) => (
          <li key={i}>
            <label className="rs-check">
              <input
                type="checkbox"
                checked={agreed[i]}
                onChange={(e) => setAgreed((cur) => cur.map((v, j) => (j === i ? e.target.checked : v)))}
              />
              <span>{text}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="small muted">Consent version {campaign.consentVersion}.</p>

      <p className="small muted">
        Signing proves you own the wallet. It is a free message signature, not a transaction, and Polliny
        never sees your private key.
      </p>
      {!wallet.walletName ? (
        <p className="notice notice-error">Install Phantom (or another Solana wallet) to take part.</p>
      ) : !wallet.address ? (
        <button
          type="button"
          className="btn"
          onClick={() => void wallet.connect()}
          disabled={!allAgreed || wallet.connecting}
        >
          {wallet.connecting ? "Connecting…" : `Connect ${wallet.walletName}`}
        </button>
      ) : (
        <button type="button" className="btn" onClick={verify} disabled={!allAgreed || busy}>
          {busy ? "Checking your wallet on-chain…" : `Sign and check eligibility (${shortAddr(wallet.address)})`}
        </button>
      )}
      {!allAgreed ? <p className="small muted">Tick every item to continue.</p> : null}
      <ErrorNote text={error} />
    </section>
  );
}

function VerifiedCard({ participant, onReset }: { participant: StoredParticipant; onReset: () => void }) {
  const v = participant.verify;
  const a = v.activity;
  return (
    <section className={`rs-card ${v.eligible ? "rs-ok" : "rs-bad"}`}>
      <p className="rs-eyebrow">Step 1 · Wallet verified</p>
      <h2>{v.eligible ? "You are eligible" : "This wallet is not eligible"}</h2>
      <p>
        Wallet <span className="mono">{shortAddr(participant.wallet)}</span>:{" "}
        {a.error
          ? `could not read its history (${a.error}).`
          : a.lastInteractionAt
            ? `${a.interactionCount} interaction${a.interactionCount === 1 ? "" : "s"} found, last one ${daysAgo(a.lastInteractionAt)}.`
            : `no interaction found in the ${a.scannedTxs} most recent transactions.`}
      </p>
      {v.reasons.length ? (
        <ul className="rs-bullets small">
          {v.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}
      <button type="button" className="btn btn-quiet btn-small" onClick={onReset}>
        Use a different wallet
      </button>
    </section>
  );
}

function InterviewStep({ campaign, participant }: { campaign: PublicCampaign; participant: StoredParticipant }) {
  const interview = useInterview(participant.token);
  const resumed = useRef(false);
  const { verify, phase } = interview;

  // A reload after the call: pick the stored session up again.
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const sessionId = loadSessionId(participant.token);
    if (sessionId) void verify(sessionId);
  }, [participant.token, verify]);

  const session = interview.session;
  const finished = session && (session.status === "completed" || session.status === "rejected" || session.status === "expired");

  return (
    <>
      <section className="rs-card rs-call" aria-labelledby="rs-call-title">
        <p className="rs-eyebrow">Step 2 · Voice interview</p>
        <h2 id="rs-call-title">A short conversation about your experience</h2>
        <p className="small muted">
          The interviewer knows only your verified on-chain context. Speak freely; there are no right
          answers. Aim for at least {campaign.completion.minDurationSecs} seconds.
        </p>

        {phase === "idle" || phase === "error" ? (
          finished ? null : (
            <button type="button" className="btn" onClick={() => void interview.begin()}>
              Start interview (uses your microphone)
            </button>
          )
        ) : null}

        {phase === "starting" ? <p className="muted">Reserving your place and connecting…</p> : null}

        {phase === "live" || phase === "ending" ? (
          <div className="rs-live">
            <div className={`rs-orb ${interview.mode === "speaking" ? "rs-orb-speaking" : "rs-orb-listening"}`} aria-hidden />
            <p role="status" className="rs-live-status">
              {interview.mode === "speaking" ? "Interviewer is speaking…" : "Listening — your turn"}
            </p>
            <button type="button" className="btn" onClick={() => void interview.end()} disabled={phase === "ending"}>
              {phase === "ending" ? "Ending…" : "End interview"}
            </button>
          </div>
        ) : null}

        {interview.start && (phase === "live" || phase === "starting") ? (
          <p className="small muted">
            Your reward slot is reserved until {new Date(interview.start.reservationExpiresAt).toLocaleTimeString()}.
          </p>
        ) : null}

        {interview.lines.length > 0 ? (
          <ol className="rs-transcript" aria-label="Live transcript">
            {interview.lines.map((l) => (
              <li key={`${l.role}-${l.id}`} className={`rs-line rs-line-${l.role}`}>
                <span className="rs-line-role">{l.role === "agent" ? "Interviewer" : "You"}</span>
                <span>{l.text}</span>
              </li>
            ))}
          </ol>
        ) : null}

        {phase === "verifying" ? (
          <p className="muted" role="status">
            Verifying the completed conversation with ElevenLabs…
          </p>
        ) : null}
        <ErrorNote text={interview.error} />
      </section>

      {session && finished ? (
        <ResultCard
          campaign={campaign}
          participant={participant}
          session={session}
          onSession={interview.setSession}
        />
      ) : null}
    </>
  );
}

function ResultCard({
  campaign,
  participant,
  session,
  onSession,
}: {
  campaign: PublicCampaign;
  participant: StoredParticipant;
  session: SessionView;
  onSession: (s: SessionView) => void;
}) {
  const wallet = useWallet();
  const [reward, setReward] = useState<RewardView | null>(session.reward);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const [registerTx, setRegisterTx] = useState<string | null>(null);
  const check = session.completion;

  async function claimOnce(): Promise<"ok" | "needs_registration"> {
    try {
      const r = await participantApi<RewardView>(participant.token, "POST", "/api/research/rewards/claim", {
        sessionId: session.sessionId,
      });
      setReward(r);
      onSession({ ...session, reward: r });
      return "ok";
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const body = err.body as ClaimConflict;
        if (body.code === "needs_registration") return "needs_registration";
        if (body.code === "already_claimed" && isRewardView(body.reward)) {
          setReward(body.reward);
          setDuplicate(body.error);
          return "ok";
        }
      }
      throw err;
    }
  }

  async function claim() {
    setError(null);
    setDuplicate(null);
    setBusy("Allocating and paying your reward on devnet…");
    try {
      if ((await claimOnce()) === "needs_registration") {
        if (!wallet.address || wallet.address !== participant.wallet) {
          throw new Error(`Connect the verified wallet ${shortAddr(participant.wallet)} to finish the claim`);
        }
        setBusy("Preparing your wallet (a small devnet SOL top-up if needed)…");
        await participantApi<{ dripTx: string | null }>(
          participant.token,
          "POST",
          "/api/research/rewards/prepare-registration",
        );
        setBusy("Approve the one-time registration in your wallet…");
        const sig = await sendInstructions(wallet, [await ixRegisterAgent(new PublicKey(participant.wallet))]);
        setRegisterTx(sig);
        setBusy("Allocating and paying your reward on devnet…");
        if ((await claimOnce()) === "needs_registration") {
          throw new Error("Registration is not visible on chain yet. Try again in a few seconds.");
        }
      }
    } catch (err) {
      setError(describeTxError(err));
    } finally {
      setBusy(null);
    }
  }

  async function claimAgain() {
    setError(null);
    setDuplicate(null);
    setBusy("Submitting a second claim…");
    try {
      const r = await participantApi<RewardView>(participant.token, "POST", "/api/research/rewards/claim", {
        sessionId: session.sessionId,
      });
      // Should not happen: the server must refuse a second claim.
      setReward(r);
      setError("Unexpected: the second claim was accepted.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && (err.body as ClaimConflict).code === "already_claimed") {
        setDuplicate((err.body as ClaimConflict).error);
      } else {
        setError(describeTxError(err));
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={`rs-card ${session.status === "completed" ? "rs-ok" : "rs-bad"}`} aria-labelledby="rs-result">
      <p className="rs-eyebrow">Step 3 · Verified completion and reward</p>
      <h2 id="rs-result">
        {session.status === "completed"
          ? "Interview complete"
          : session.status === "expired"
            ? "Reservation expired"
            : "The interview did not meet the published criteria"}
      </h2>
      {check ? (
        <ul className="rs-criteria">
          <li className={check.durationSecs >= campaign.completion.minDurationSecs ? "rs-pass" : "rs-fail"}>
            Call length {check.durationSecs}s (needs {campaign.completion.minDurationSecs}s)
          </li>
          <li className={check.userTurns >= campaign.completion.minUserTurns ? "rs-pass" : "rs-fail"}>
            {check.userTurns} answers (needs {campaign.completion.minUserTurns})
          </li>
          {check.reasons.map((r) => (
            <li key={r} className="rs-fail">
              {r}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="small muted">
        Verified server-side from ElevenLabs; the browser&apos;s own &ldquo;finished&rdquo; signal is not trusted.
      </p>

      {session.status === "completed" ? (
        <>
          {reward ? <RewardLine reward={reward} /> : null}
          {registerTx ? (
            <p className="small">
              Registration: <TxLink signature={registerTx}>devnet tx ↗</TxLink>
            </p>
          ) : null}
          {busy ? (
            <p className="notice notice-pending" role="status">
              {busy}
            </p>
          ) : null}
          {duplicate ? (
            <p className="notice rs-duplicate" role="status">
              Duplicate claim rejected: {duplicate}
            </p>
          ) : null}
          <ErrorNote text={error} />
          <div className="rs-actions">
            {!reward || reward.status === "failed" ? (
              <button type="button" className="btn" onClick={claim} disabled={Boolean(busy)}>
                Claim {usdc(campaign.rewardUnits)} USDC
              </button>
            ) : null}
            {reward && reward.status !== "failed" ? (
              <button type="button" className="btn btn-quiet" onClick={claimAgain} disabled={Boolean(busy)}>
                Try claiming again
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  );
}
