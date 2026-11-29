"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ErrorNote } from "@/components/research/bits";
import { Button } from "@/components/ui";
import { describeTxError } from "@/lib/client/chain";
import {
  ApiError,
  daysAgo,
  loadParticipant,
  participantApi,
  researchApi,
  saveParticipant,
  signText,
  type StoredParticipant,
  useHydrated,
} from "@/lib/client/research";
import { loadSessionId, saveSessionId, useInterview } from "@/lib/client/researchInterview";
import { useWallet } from "@/lib/client/wallet";
import type { Challenge, PublicCampaign, VerifyResult } from "@/lib/research/contract";
import { isAnyWallet } from "@/lib/research/market";
import { shortAddr } from "@/lib/format";
import { CallStage } from "./CallStage";
import { ReadyStage } from "./ReadyStage";
import { CheckingStage, ResultStage } from "./ResultStage";
import { Steps } from "./Stage";
import { flowView, formatDuration, stepStates, usdcFixed } from "./stageLogic";

export function ParticipantPortal({ id }: { id: string }) {
  const [campaign, setCampaign] = useState<PublicCampaign | null>(null);
  const [loadError, setLoadError] = useState<{ notFound: boolean; message: string } | null>(null);
  const hydrated = useHydrated();
  /** undefined = not overridden this visit; falls back to sessionStorage. */
  const [override, setOverride] = useState<StoredParticipant | null | undefined>(undefined);
  const participant = override !== undefined ? override : hydrated ? loadParticipant(id) : null;

  useEffect(() => {
    researchApi<PublicCampaign>("GET", `/api/research/public/${id}`)
      .then(setCampaign)
      .catch((err: unknown) =>
        setLoadError({
          notFound: err instanceof ApiError && err.status === 404,
          message: err instanceof Error ? err.message : "The study could not be loaded.",
        }),
      );
  }, [id]);

  const setParticipant = (p: StoredParticipant | null) => {
    saveParticipant(id, p);
    setOverride(p);
  };

  if (!campaign) {
    if (loadError?.notFound) {
      return (
        <div className="pl-wrap">
          <div className="ps-page">
            <div className="ps-head__text">
              <h1 className="t-title">This study link does not work</h1>
              <p className="t-body muted">Check the link with whoever shared it, or pick another study.</p>
            </div>
            <p>
              <Link href="/join" className="pl-btn pl-btn--primary pl-btn--sm">
                See open studies
              </Link>
            </p>
          </div>
        </div>
      );
    }
    return (
      <div className="pl-wrap">
        {loadError ? <ErrorNote text={loadError.message} /> : <p className="t-body muted">Loading study…</p>}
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
  const [restored, setRestored] = useState(false);
  const { verify, phase, session } = interview;
  const closed = campaign.status === "closed";
  // Every place is taken or held by a call in progress. Sign-in stays open: a wallet that already
  // did the interview signs in to claim, and a held place comes back if its call does not finish.
  const full = campaign.slotsLeft === 0;

  // A reload after the call picks the stored session up again. A participant
  // who signed in again (no stored session in this tab) asks the server for
  // their interview, so a passed one can still be claimed on a full or closed
  // study, without a microphone or a fresh wallet check. On a live study a
  // rejected or expired interview holds no place, so it is not restored: the
  // wallet may start another one while places remain. With no place left the
  // result is shown, since a new call could not start. Such a result is not
  // kept in the tab, so a reload asks again once a place may have opened.
  useEffect(() => {
    if (resumed.current || !participant) return;
    resumed.current = true;
    const token = participant.token;
    const stored = loadSessionId(token);
    const restore = async () => {
      let sessionId = stored;
      if (!sessionId) {
        const found = await participantApi<{ sessionId: string | null; status: string | null }>(
          token,
          "GET",
          "/api/research/interviews",
        ).catch(() => null);
        const placeless = found?.status === "rejected" || found?.status === "expired";
        sessionId = placeless && !closed && !full ? null : (found?.sessionId ?? null);
        if (sessionId && !placeless) saveSessionId(token, sessionId);
      }
      if (sessionId) await verify(sessionId);
    };
    void restore().finally(() => setRestored(true));
  }, [participant, verify, closed, full]);

  const view = flowView({
    campaignStatus: campaign.status,
    participant: participant ? { eligible: participant.verify.eligible } : null,
    session,
    phase,
    restoring: !restored,
  });
  const reading = view.kind === "closed" || view.kind === "consent" || view.kind === "not_eligible";

  return (
    <div className="pl-wrap">
      <div className="ps-page">
        <div className="ps-head">
          <div className="ps-head__text">
            <h1 className="t-title">{campaign.title}</h1>
            <div className="ps-meta">
              {campaign.status === "live" && full ? (
                <span className="ps-st ps-st--wait">Full</span>
              ) : campaign.status === "live" ? (
                <span className="ps-st ps-st--ok">Open</span>
              ) : (
                <span className="ps-st">Closed</span>
              )}
              <span>Paid voice interview</span>
              <span className="num">
                {campaign.slotsLeft} of {campaign.maxParticipants} {campaign.maxParticipants === 1 ? "place" : "places"} left
              </span>
            </div>
            {reading ? <p className="t-body muted">{campaign.objective}</p> : null}
          </div>
          <Steps states={stepStates(view)} />
        </div>

        {view.kind === "closed" ? (
          <div className="ps-split">
            <div className="ps-rail">
              {view.signedIn ? (
                <>
                  <p className="pl-notice pl-notice--error" role="alert">
                    This study closed before an interview from this wallet was recorded, so there is no reward to
                    claim.
                  </p>
                  <p>
                    <button type="button" className="ps-quiet" onClick={() => onParticipant(null)}>
                      Use a different wallet
                    </button>
                  </p>
                </>
              ) : (
                <>
                  <p className="pl-notice pl-notice--error" role="alert">
                    This study is not accepting new participants.
                  </p>
                  {closed ? <JoinStep campaign={campaign} onVerified={onParticipant} returning /> : null}
                </>
              )}
            </div>
            <StudyRail campaign={campaign} />
          </div>
        ) : null}

        {view.kind === "consent" ? (
          <div className="ps-split">
            <div>
              {full ? (
                <p className="pl-notice" role="status">
                  All places are taken right now. Already did the interview? Connect the same wallet to claim your
                  reward.
                </p>
              ) : null}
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
        {isAnyWallet(e) ? (
          <p className="ps-p">Any wallet can join. Polliny does not check its history for this study.</p>
        ) : (
          <p className="ps-p">
            Wallets with at least {e.minInteractions} interaction{e.minInteractions === 1 ? "" : "s"} with{" "}
            {e.programLabel} on {e.network}, the last one {e.minInactiveDays} or more days ago. Polliny checks the
            wallet’s {e.scanLimit} most recent transactions.
          </p>
        )}
        <p className="ps-p muted">
          Your opinions never affect the reward. Answers that appear off-topic are reviewed by the sponsor before payment.
        </p>
      </section>
    </aside>
  );
}

/**
 * Consent and wallet signature. `returning` is the closed-study version: no new
 * consent, just a signature so a wallet that already took part can read its
 * result and claim (the server lets only such a wallet in).
 */
function JoinStep({
  campaign,
  onVerified,
  returning = false,
}: {
  campaign: PublicCampaign;
  onVerified: (p: StoredParticipant) => void;
  returning?: boolean;
}) {
  const wallet = useWallet();
  const [agreed, setAgreed] = useState<boolean[]>(() => campaign.consentText.map(() => false));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allAgreed = returning || agreed.every(Boolean);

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

  if (returning) {
    return (
      <section className="pl-card rs-card" aria-labelledby="rs-join">
        <div className="rs-card__head">
          <div>
            <h2 id="rs-join" className="t-heading">
              Took part already?
            </h2>
          </div>
        </div>
        <p className="t-small muted">
          Sign with the wallet you used to see your result and claim a reward you earned. It is a free message
          signature, not a transaction.
        </p>
        {!wallet.walletName ? (
          <p className="pl-notice pl-notice--error" role="alert">
            Install Phantom (or another Solana wallet) to sign in.
          </p>
        ) : (
          <div className="pl-btns">
            {!wallet.address ? (
              <Button onClick={() => void wallet.connect()} disabled={wallet.connecting}>
                {wallet.connecting ? "Connecting…" : `Connect ${wallet.walletName}`}
              </Button>
            ) : (
              <Button onClick={verify} disabled={busy}>
                {busy ? "Signing in…" : `Sign in with ${shortAddr(wallet.address)}`}
              </Button>
            )}
          </div>
        )}
        <ErrorNote text={error} />
      </section>
    );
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
