"use client";

import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useState } from "react";
import { TxLink } from "@/components/Addr";
import { ErrorNote } from "@/components/research/bits";
import { describeTxError, sendInstructions } from "@/lib/client/chain";
import { ApiError, isRewardView, participantApi, type StoredParticipant } from "@/lib/client/research";
import type { LiveLine } from "@/lib/client/researchInterview";
import { useWallet } from "@/lib/client/wallet";
import { registerParticipantIx } from "@/lib/escrow";
import type { ClaimConflict, PublicCampaign, RewardView, SessionView } from "@/lib/research/contract";
import { explorerTx, shortAddr } from "@/lib/format";
import { Transcript } from "./CallStage";
import { Chips, ListIcon, MoneyRoute, OutIcon, Sphere, useCountUp, Wait } from "./Stage";
import { formatDuration, interviewChips, resultMode, usdcFixed, type Chip, type ClaimBusy } from "./stageLogic";

/** While the server reads the call record and decides whether the interview counts. */
export function CheckingStage({ error }: { error: string | null }) {
  return (
    <section className="ps-stage" data-mode="checking" aria-label="Checking your interview">
      <div className="ps-stage__bar">
        <div>
          <span className="ps-st ps-st--wait">Call ended</span>
        </div>
      </div>
      <div className="ps-stage__body">
        <Sphere />
        <div className="ps-act">
          <Wait>Checking your interview</Wait>
          <p className="ps-p muted">
            Polliny’s server reads the call record and checks the published criteria. This takes a few seconds.
          </p>
          <ErrorNote text={error} />
        </div>
      </div>
    </section>
  );
}

/**
 * After the call: claim the reward (ready → wallet → sending → paid), the settled receipt on a
 * later visit, or why the interview did not count.
 */
export function ResultStage({
  campaign,
  participant,
  session,
  lines,
  onSession,
}: {
  campaign: PublicCampaign;
  participant: StoredParticipant;
  session: SessionView;
  lines: LiveLine[];
  onSession: (s: SessionView) => void;
}) {
  const wallet = useWallet();
  const [reward, setReward] = useState<RewardView | null>(session.reward);
  const [paidOnOpen] = useState(() => session.reward?.status === "paid");
  const [busy, setBusy] = useState<ClaimBusy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const [registerTx, setRegisterTx] = useState<string | null>(null);
  const [showTx, setShowTx] = useState(false);

  const review = session.review;
  const rejected = review?.status === "rejected";
  const mode = rejected ? "short" : resultMode(session.status, reward, busy, !paidOnOpen);
  const amount = usdcFixed(reward?.amountUnits ?? campaign.rewardUnits);
  const counted = useCountUp(Number(amount));
  const check = session.completion;
  const a = participant.verify.activity;
  const walletLabel = wallet.walletName ?? "your wallet";
  const sending = `Sending ${amount} USDC on Solana devnet`;

  const chips: Chip[] = [
    {
      label: `${a.interactionCount} interaction${a.interactionCount === 1 ? "" : "s"} with ${campaign.eligibility.programLabel}`,
      state: "pass",
    },
    ...(a.daysSinceLast !== null ? [{ label: `${a.daysSinceLast} days inactive`, state: "pass" as const }] : []),
    ...interviewChips(check, campaign.completion),
  ];
  const passed = chips.filter((c) => c.state === "pass").length;

  async function claimOnce(): Promise<"ok" | "needs_registration" | "held"> {
    try {
      const r = await participantApi<RewardView>(participant.token, "POST", "/api/research/rewards/claim", {
        sessionId: session.sessionId,
      });
      setReward(r);
      onSession({ ...session, reward: r });
      return "ok";
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.status === 403)) {
        const body = err.body as ClaimConflict;
        if (body.code === "under_review" || body.code === "review_rejected") {
          onSession({ ...session, review: body.review });
          return "held";
        }
        if (err.status === 409 && body.code === "needs_registration") return "needs_registration";
        if (err.status === 409 && body.code === "already_claimed" && isRewardView(body.reward)) {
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
    setBusy({ kind: "sending", text: sending });
    try {
      if ((await claimOnce()) === "needs_registration") {
        if (!wallet.address || wallet.address !== participant.wallet) {
          throw new Error(`Connect the verified wallet ${shortAddr(participant.wallet)} to finish the claim`);
        }
        setBusy({ kind: "wallet", text: "Preparing your wallet. Polliny adds a little devnet SOL for the fee if needed." });
        await participantApi<{ dripTx: string | null }>(
          participant.token,
          "POST",
          "/api/research/rewards/prepare-registration",
        );
        setBusy({ kind: "wallet", text: `Approve the one-time registration in ${walletLabel}` });
        const sig = await sendInstructions(wallet, [await registerParticipantIx(new PublicKey(participant.wallet))]);
        setRegisterTx(sig);
        setBusy({ kind: "sending", text: sending });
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

  /** Shows that the server refuses a second payout for the same interview. */
  async function claimAgain() {
    setError(null);
    setDuplicate(null);
    setBusy({ kind: "again", text: "Submitting a second claim…" });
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

  const amountLabel =
    mode === "short"
      ? rejected
        ? "The sponsor found this interview off-topic"
        : session.status === "expired"
          ? "Your reserved place expired before the call finished"
          : "This interview didn’t qualify for the reward"
      : mode === "sending"
        ? "On its way"
        : mode === "paid" || mode === "settled"
          ? "In your wallet"
          : "Your reward";

  return (
    <>
      <section className="ps-stage" data-mode={mode} aria-labelledby="ps-result-title">
        <div className="ps-stage__bar">
          <div>
            {mode === "short" ? (
              <span className="ps-st ps-st--bad">Not paid</span>
            ) : mode === "paid" || mode === "settled" ? (
              <span className="ps-st ps-st--ok">Paid</span>
            ) : (
              <span className="ps-st ps-st--ok">Interview complete</span>
            )}
            {check ? (
              <span className="ps-p muted ps-bar__note">The call lasted {formatDuration(check.durationSecs)}</span>
            ) : null}
          </div>
          <div>
            <span className="ps-p muted">
              {passed} of {chips.length} checks passed
            </span>
          </div>
        </div>

        <div className="ps-stage__body">
          <Sphere sparks={mode === "paid"} />
          <div className="ps-amount">
            <h2 id="ps-result-title" className="ps-p muted" role="status">
              {amountLabel}
            </h2>
            <p className="ps-amount__n">
              <span className="t-num-xl">{mode === "short" || mode === "settled" ? amount : counted.toFixed(2)}</span>
              <small>{mode === "short" ? "USDC stays with the study" : "USDC"}</small>
            </p>
          </div>
          <Chips chips={chips} label="Checks" />
          <MoneyRoute wallet={shortAddr(participant.wallet)} run={mode === "sending"} />

          <div className="ps-act">
            {review && review.status !== "clear" ? (
              <p
                className={`pl-notice pl-notice--${rejected ? "error" : review.status === "approved" ? "ok" : "pending"}`}
                role="status"
              >
                {review.status === "flagged"
                  ? "The study sponsor needs to review your interview before payment."
                  : review.status === "approved"
                    ? "The study sponsor approved your reward."
                    : "The study sponsor found that this interview did not address the study."}{" "}
                <span className="muted">Check: {review.reason}</span>
              </p>
            ) : null}
            {mode === "ready" ? (
              <>
                <div className="ps-act__row">
                  <button type="button" className="pl-btn pl-btn--primary ps-cta" onClick={() => void claim()}>
                    {review?.status === "flagged" ? "Check again" : `Claim ${amount} USDC`}
                  </button>
                </div>
                <p className="ps-p muted">
                  The first claim from a wallet asks you to approve a one-time registration. Polliny adds a little
                  devnet SOL for the fee if needed.
                </p>
                {reward?.error ? <ErrorNote text={reward.error} /> : null}
              </>
            ) : null}

            {mode === "wallet" || (mode === "sending" && busy) ? (
              <>
                <Wait>{busy?.text}</Wait>
                <p className="ps-p muted">
                  {mode === "wallet"
                    ? "Nothing moves until you approve it in your wallet."
                    : "This usually takes a few seconds. You can retry if the payout is interrupted."}
                </p>
              </>
            ) : null}

            {mode === "sending" && !busy ? (
              <>
                <p className="ps-p" role="status">Your payout has not finished yet.</p>
                <div className="ps-act__row">
                  <button type="button" className="pl-btn pl-btn--primary ps-cta" onClick={() => void claim()}>
                    Retry payout
                  </button>
                </div>
                {reward?.lockTx ? (
                  <p className="ps-p">
                    <TxLink signature={reward.lockTx}>View the allocation</TxLink>
                  </p>
                ) : null}
                {reward?.error ? <ErrorNote text={reward.error} /> : null}
              </>
            ) : null}

            {mode === "paid" || mode === "settled" ? (
              <>
                <div className={`ps-act__row${mode === "paid" ? " ps-enter" : ""}`}>
                  {reward?.releaseTx ? (
                    <a className="ps-a" href={explorerTx(reward.releaseTx)} target="_blank" rel="noreferrer">
                      View transaction
                      <OutIcon />
                    </a>
                  ) : null}
                  <button type="button" className="ps-quiet" onClick={() => void claimAgain()} disabled={Boolean(busy)}>
                    Try claiming again
                  </button>
                </div>
                {busy?.kind === "again" ? <Wait>{busy.text}</Wait> : null}
                {duplicate ? (
                  <p className="pl-notice pl-notice--ok" role="status">
                    Duplicate claim rejected: {duplicate}
                  </p>
                ) : (
                  <p className="ps-p muted">
                    Your answers join this study’s findings for the sponsor, without your name. You can close this page.
                  </p>
                )}
              </>
            ) : null}

            {mode === "short" ? (
              <>
                {check?.reasons.length ? <p className="ps-p">{check.reasons.join(" ")}</p> : null}
                <p className="ps-p muted">Your opinions never affect the reward.</p>
                {lines.length > 0 ? (
                  <div className="ps-act__row">
                    <button
                      type="button"
                      className="ps-quiet"
                      aria-expanded={showTx}
                      aria-controls="ps-transcript"
                      onClick={() => setShowTx((v) => !v)}
                    >
                      <ListIcon />
                      {showTx ? "Hide transcript" : "Show transcript"}
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}

            <ErrorNote text={error} />
          </div>
        </div>
      </section>

      {mode === "short" && showTx ? (
        <section id="ps-transcript" className="ps-card ps-enter" aria-labelledby="ps-tx-title">
          <div className="ps-card__head">
            <h2 id="ps-tx-title" className="ps-h3">
              Your interview
            </h2>
            <span className="ps-p muted">Shared with the sponsor without your name</span>
          </div>
          <Transcript lines={lines} />
        </section>
      ) : null}

      {(mode === "paid" || mode === "settled") && reward ? (
        <Receipt reward={reward} registerTx={registerTx} passed={passed} total={chips.length} />
      ) : null}

      {mode !== "paid" && mode !== "settled" ? (
        <p className="ps-p muted ps-center">
          Checked by Polliny’s server from the call record; the browser’s own “finished” signal is not trusted.
        </p>
      ) : null}
    </>
  );
}

function Receipt({
  reward,
  registerTx,
  passed,
  total,
}: {
  reward: RewardView;
  registerTx: string | null;
  passed: number;
  total: number;
}) {
  return (
    <section className="ps-card" aria-labelledby="ps-receipt-title">
      <div className="ps-card__head">
        <h2 id="ps-receipt-title" className="ps-h3">
          Receipt
        </h2>
        <span className="ps-p muted">Every reward Polliny pays is on the public ledger</span>
      </div>
      <div className="ps-card__body">
        <dl className="ps-rows">
          <div>
            <dt>Paid</dt>
            <dd>
              {usdcFixed(reward.amountUnits)} USDC to <span className="mono">{shortAddr(reward.wallet)}</span>
            </dd>
          </div>
          <div>
            <dt>Checks</dt>
            <dd>
              {passed} of {total} passed
            </dd>
          </div>
          {reward.lockTx ? (
            <div>
              <dt>Reward set aside</dt>
              <dd>
                <TxLink signature={reward.lockTx}>
                  <span className="mono">{shortAddr(reward.lockTx)}</span>
                </TxLink>
              </dd>
            </div>
          ) : null}
          {reward.releaseTx ? (
            <div>
              <dt>Paid out</dt>
              <dd>
                <TxLink signature={reward.releaseTx}>
                  <span className="mono">{shortAddr(reward.releaseTx)}</span>
                </TxLink>
              </dd>
            </div>
          ) : null}
          {registerTx ? (
            <div>
              <dt>Wallet registered</dt>
              <dd>
                <TxLink signature={registerTx}>
                  <span className="mono">{shortAddr(registerTx)}</span>
                </TxLink>
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
      <div className="ps-card__foot">
        <p className="ps-p muted">One reward per wallet per study, so this wallet can’t take this study again.</p>
        <Link className="ps-a" href="/#ledger">
          Open the public ledger
        </Link>
      </div>
    </section>
  );
}
