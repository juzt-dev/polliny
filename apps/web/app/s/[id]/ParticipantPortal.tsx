"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorNote } from "@/components/research/bits";
import { Button } from "@/components/ui";
import { describeTxError } from "@/lib/client/chain";
import {
  daysAgo,
  loadParticipant,
  researchApi,
  saveParticipant,
  signText,
  type StoredParticipant,
  useHydrated,
} from "@/lib/client/research";
import { loadSessionId, useInterview } from "@/lib/client/researchInterview";
import { useWallet } from "@/lib/client/wallet";
import type { Challenge, PublicCampaign, VerifyResult } from "@/lib/research/contract";
import { shortAddr } from "@/lib/format";
import { CallStage } from "./CallStage";
import { ReadyStage } from "./ReadyStage";
import { CheckingStage, ResultStage } from "./ResultStage";
import { Steps } from "./Stage";
import { formatDuration, stepStates, usdcFixed, type View } from "./stageLogic";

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
      <div className="pl-wrap">
        {loadError ? <ErrorNote text={loadError} /> : <p className="t-body muted">Loading study…</p>}
      </div>
    );
  }

  return (
    <Flow key={participant?.token ?? "visitor"} campaign={campaign} participant={participant} onParticipant={setParticipant} />
  );
}

/** One participant's way through the study; the interview hook lives here so the step strip can follow it. */
function Flow({
  campaign,
  participant,
  onParticipant,
}: {
  campaign: PublicCampaign;
  participant: StoredParticipant | null;
  onParticipant: (p: StoredParticipant | null) => void;
}) {
  const interview = useInterview(participant?.token ?? null);
  const resumed = useRef(false);
  const { verify, phase, session } = interview;

  // A reload after the call: pick the stored session up again.
  useEffect(() => {
    if (resumed.current || !participant) return;
    resumed.current = true;
    const sessionId = loadSessionId(participant.token);
    if (sessionId) void verify(sessionId);
  }, [participant, verify]);

  const finished =
    session && (session.status === "completed" || session.status === "rejected" || session.status === "expired");

  const view: View =
    campaign.status !== "live"
      ? { kind: "closed" }
      : !participant
        ? { kind: "consent" }
        : !participant.verify.eligible
          ? { kind: "not_eligible" }
          : finished
            ? { kind: "result", status: session.status, reward: session.reward }
            : phase === "verifying" || phase === "done"
              ? { kind: "checking" }
              : phase === "starting" || phase === "live" || phase === "ending"
                ? { kind: "call" }
                : { kind: "ready" };
  const reading = view.kind === "closed" || view.kind === "consent" || view.kind === "not_eligible";

  return (
    <div className="pl-wrap">
      <div className="ps-page">
        <div className="ps-head">
          <div className="ps-head__text">
            <h1 className="t-title">{campaign.title}</h1>
            <div className="ps-meta">
              {campaign.status === "live" ? (
                <span className="ps-st ps-st--ok">Open</span>
              ) : (
                <span className="ps-st">Closed</span>
              )}
              <span>Paid voice interview</span>
              <span className="num">
                {campaign.slotsLeft} of {campaign.maxParticipants} places left
              </span>
            </div>
            {reading ? <p className="t-body muted">{campaign.objective}</p> : null}
          </div>
          <Steps states={stepStates(view)} />
        </div>

        {view.kind === "closed" ? (
          <div className="ps-split">
            <div>
              <p className="pl-notice pl-notice--error" role="alert">
                This study is not accepting participants right now.
              </p>
            </div>
            <StudyRail campaign={campaign} />
          </div>
        ) : null}

        {view.kind === "consent" ? (
          <div className="ps-split">
            <div>
              <JoinStep campaign={campaign} onVerified={onParticipant} />
            </div>
            <StudyRail campaign={campaign} />
          </div>
        ) : null}

        {view.kind === "not_eligible" && participant ? (
          <div className="ps-split">
            <div>
              <VerifiedCard participant={participant} onReset={() => onParticipant(null)} />
            </div>
            <StudyRail campaign={campaign} />
          </div>
        ) : null}

        {view.kind === "ready" && participant ? (
          <>
            <ReadyStage
              campaign={campaign}
              participant={participant}
              error={interview.error}
              onStart={() => void interview.begin()}
            />
            <p className="ps-center">
              <button type="button" className="ps-quiet" onClick={() => onParticipant(null)}>
                Use a different wallet
              </button>
            </p>
          </>
        ) : null}

        {view.kind === "call" ? <CallStage campaign={campaign} interview={interview} /> : null}

        {view.kind === "checking" ? <CheckingStage error={interview.error} /> : null}

        {view.kind === "result" && participant && session ? (
          <ResultStage
            campaign={campaign}
            participant={participant}
            session={session}
            lines={interview.lines}
            onSession={interview.setSession}
          />
        ) : null}
      </div>
    </div>
  );
}

/** The study at a glance, beside the reading pages (consent, not eligible, closed). */
function StudyRail({ campaign }: { campaign: PublicCampaign }) {
  const e = campaign.eligibility;
  return (
    <aside className="ps-rail" aria-label="About this study">
      <section className="ps-card ps-pad" aria-labelledby="ps-rail-reward">
        <div>
          <h2 id="ps-rail-reward" className="ps-p muted">
            Reward
          </h2>
          <p className="ps-big">
            {usdcFixed(campaign.rewardUnits)}
            <small>USDC</small>
          </p>
          <p className="ps-p muted">Test USDC on Solana devnet. No real value.</p>
        </div>
        <dl className="ps-rows">
          <div>
            <dt>Places left</dt>
            <dd>
              {campaign.slotsLeft} of {campaign.maxParticipants}
            </dd>
          </div>
          <div>
            <dt>Interview length</dt>
            <dd>{formatDuration(campaign.completion.minDurationSecs)} or more</dd>
          </div>
          <div>
            <dt>Answers</dt>
            <dd>{campaign.completion.minUserTurns} or more</dd>
          </div>
          <div>
            <dt>Rewards per wallet</dt>
            <dd>One</dd>
          </div>
        </dl>
      </section>
      <section className="ps-card ps-pad" aria-labelledby="ps-rail-who">
        <h2 id="ps-rail-who" className="ps-p muted">
          Who can join
        </h2>
        <p className="ps-p">
          Wallets with at least {e.minInteractions} interaction{e.minInteractions === 1 ? "" : "s"} with{" "}
          {e.programLabel} on {e.network}, the last one {e.minInactiveDays} or more days ago. Polliny checks the
          wallet’s {e.scanLimit} most recent transactions.
        </p>
        <p className="ps-p muted">The reward depends only on these rules and the interview checks, never on what you say.</p>
      </section>
    </aside>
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
    <section className="pl-card rs-card" aria-labelledby="rs-join">
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Step 1 · Consent and verify</p>
          <h2 id="rs-join" className="t-heading">
            Before you start
          </h2>
        </div>
      </div>
      <ul className="rs-consent">
        {campaign.consentText.map((text, i) => (
          <li key={i}>
            <label className="rs-check t-small">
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
      <p className="t-caption muted">Consent version {campaign.consentVersion}.</p>

      <p className="t-small muted">
        Signing proves you own the wallet. It is a free message signature, not a transaction, and Polliny
        never sees your private key.
      </p>
      {!wallet.walletName ? (
        <p className="pl-notice pl-notice--error" role="alert">
          Install Phantom (or another Solana wallet) to take part.
        </p>
      ) : (
        <div className="pl-btns">
          {!wallet.address ? (
            <Button onClick={() => void wallet.connect()} disabled={!allAgreed || wallet.connecting}>
              {wallet.connecting ? "Connecting…" : `Connect ${wallet.walletName}`}
            </Button>
          ) : (
            <Button onClick={verify} disabled={!allAgreed || busy}>
              {busy ? "Checking your wallet on-chain…" : `Sign and check eligibility (${shortAddr(wallet.address)})`}
            </Button>
          )}
        </div>
      )}
      {!allAgreed ? <p className="t-caption muted">Tick every item to continue.</p> : null}
      <ErrorNote text={error} />
    </section>
  );
}

function VerifiedCard({ participant, onReset }: { participant: StoredParticipant; onReset: () => void }) {
  const v = participant.verify;
  const a = v.activity;
  return (
    <section className={`pl-card rs-card ${v.eligible ? "rs-card--ok" : "rs-card--off"}`} aria-labelledby="rs-verified">
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Step 2 · Wallet check</p>
          <h2 id="rs-verified" className="t-heading">
            {v.eligible ? "You are eligible" : "This wallet is not eligible"}
          </h2>
        </div>
      </div>
      <p className="t-body">
        Wallet <span className="mono">{shortAddr(participant.wallet)}</span>:{" "}
        {a.error
          ? `could not read its history (${a.error}).`
          : a.lastInteractionAt
            ? `${a.interactionCount} interaction${a.interactionCount === 1 ? "" : "s"} found, last one ${daysAgo(a.lastInteractionAt)}.`
            : `no interaction found in the ${a.scannedTxs} most recent transactions.`}
      </p>
      {v.reasons.length ? (
        <ul className="rs-list t-small muted">
          {v.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      ) : null}
      <div className="pl-btns">
        <Button variant="secondary" size="sm" onClick={onReset}>
          Use a different wallet
        </Button>
      </div>
    </section>
  );
}
