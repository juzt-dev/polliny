"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { IconCheck, IconExternal, IconRefresh, IconSpinner } from "@/components/console/icons";
import { ErrorNote, LoadError, Note, PageHead, Skel } from "@/components/console/parts";
import { OffButton, Rows, Steps, WizardBar, WizardPage, newStudyCrumb } from "@/components/console/wizard";
import { Button } from "@/components/ui";
import { describeTxError, vaultTx } from "@/lib/client/chain";
import { researchApi } from "@/lib/client/research";
import { useSponsorSession } from "@/lib/client/researchSponsor";
import type { Campaign, FundingStatus, StudyVisibility } from "@/lib/research/contract";
import { explorerTx, shortAddr, usdc2 } from "@/lib/format";
import { programName, secsToMinutes } from "@/lib/research/wizard";

const USDC_FAUCET = "https://faucet.circle.com";
const SOL_FAUCET = "https://faucet.solana.com";
/** Below this the wallet cannot pay vault rent and fees (about 0.004 SOL rent plus fees). */
const LOW_LAMPORTS = 10_000_000;
const CENT = 10_000n;

type TxStep = "open" | "deposit" | "reserve";
type RowState = "done" | "current" | "todo";

const VISIBILITY_OPTIONS: { value: StudyVisibility; title: string; text: string }[] = [
  {
    value: "public",
    title: "Public",
    text: "Listed on Polliny’s study market. Anyone whose wallet matches can join.",
  },
  { value: "invite", title: "Invite-only", text: "Only people with your study link can find it." },
];

const errText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/**
 * Step 4: open the vault, deposit what is missing, reserve the study budget (each signed in the
 * sponsor's wallet on devnet), then publish, which needs no signature.
 */
export function FundStudy({ id }: { id: string }) {
  const router = useRouter();
  const { wallet } = useSponsorSession();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [funding, setFunding] = useState<FundingStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [signing, setSigning] = useState<TxStep | null>(null);
  const [txError, setTxError] = useState<{ step: TxStep; message: string } | null>(null);
  const [sigs, setSigs] = useState<Partial<Record<TxStep, string>>>({});
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  // Null until the sponsor picks: the stored value shows until then.
  const [picked, setPicked] = useState<StudyVisibility | null>(null);

  const load = useCallback(() => {
    Promise.all([
      researchApi<Campaign>("GET", `/api/research/campaigns/${id}`),
      researchApi<FundingStatus>("GET", `/api/research/campaigns/${id}/funding`),
    ])
      .then(([c, f]) => {
        setCampaign(c);
        setFunding(f);
        setLoadError(null);
      })
      .catch((err: unknown) => setLoadError(errText(err, "Request failed")))
      .finally(() => setChecking(false));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const recheck = () => {
    setChecking(true);
    load();
  };

  if (!campaign || !funding) {
    return (
      <FundFrame id={id}>
        {loadError ? (
          <LoadError
            what="your vault"
            error={loadError}
            onRetry={() => {
              setLoadError(null);
              load();
            }}
          />
        ) : (
          <div className="cv-stack cv-stack--16" aria-busy="true">
            <span className="cv-sr">Reading your vault on devnet…</span>
            <Skel size="lg" />
            <Skel size="lg" />
            <Skel size="lg" />
          </div>
        )}
      </FundFrame>
    );
  }

  if (campaign.status !== "draft") {
    return (
      <FundFrame id={id}>
        <Note action={<Button href={`/research/${id}`} size="sm">Open the study</Button>}>
          This study is already published.
        </Note>
      </FundFrame>
    );
  }

  const walletName = wallet.walletName ?? "your wallet";
  const need = BigInt(funding.depositUnits);
  // Deposits round up to the cent, so the amount on the button is the amount sent.
  const depositUnits = ((need + CENT - 1n) / CENT) * CENT;
  const depositUsd = usdc2(depositUnits).replace(/,/g, "");
  const short = BigInt(funding.sponsorUsdcUnits) < depositUnits;
  const lowSol = funding.sponsorLamports < LOW_LAMPORTS;
  const reserved = funding.study !== null;
  const mismatch = reserved && funding.problems.length > 0;

  const vaultState: RowState = funding.vaultExists ? "done" : "current";
  const depositState: RowState = !funding.vaultExists ? "todo" : need > 0n ? "current" : "done";
  const reserveState: RowState = reserved ? "done" : depositState === "done" ? "current" : "todo";

  async function send(step: TxStep, fn: () => Promise<string>) {
    setTxError(null);
    setSigning(step);
    try {
      const sig = await fn();
      setSigs((s) => ({ ...s, [step]: sig }));
      load();
    } catch (err) {
      setTxError({ step, message: describeTxError(err) });
    } finally {
      setSigning(null);
    }
  }

  const visibility = picked ?? campaign.visibility;

  async function publish() {
    setPublishError(null);
    setPublishing(true);
    try {
      await researchApi<Campaign>("POST", `/api/research/campaigns/${id}/publish`, { visibility });
      router.push(`/research/${id}`);
    } catch (err) {
      setPublishError(errText(err, "The study could not be published"));
      setPublishing(false);
      load();
    }
  }

  const busy = signing !== null;
  const waiting = (what: string) => (
    <span className="cv-done" role="status">
      <IconSpinner />
      Waiting for {walletName}
      <span className="cv-sr">: approve the {what}</span>
    </span>
  );
  const doneLink = (step: TxStep, label = "Done") => (
    <span className="cv-done">
      <IconCheck />
      {label}
      {sigs[step] ? (
        <>
          {" · "}
          <a className="cv-a mono" href={explorerTx(sigs[step]!)} target="_blank" rel="noreferrer">
            {shortAddr(sigs[step]!)}
          </a>
        </>
      ) : null}
    </span>
  );
  const rowError = (step: TxStep) => (txError?.step === step ? <span className="cv-bad"> {txError.message}</span> : null);

  const name = programName(campaign.eligibility.programLabel);
  const ready = funding.ready && !mismatch;
  const note = publishing
    ? "Publishing…"
    : ready
      ? "Ready. Publishing opens the invite link and needs no signature."
      : depositState === "current" && short
        ? `Deposit ${depositUsd} USDC to continue.`
        : "Publishing unlocks after step 3 and needs no signature.";

  return (
    <FundFrame
      id={id}
      bar={
        <WizardBar note={note} noteId="fund-why">
          <Button variant="secondary" href={`/research/${id}`}>
            Back
          </Button>
          {ready && !publishing ? (
            <Button onClick={() => void publish()}>Publish study</Button>
          ) : (
            <OffButton why="fund-why">{publishing ? "Publishing…" : "Publish study"}</OffButton>
          )}
        </WizardBar>
      }
    >
      <ErrorNote text={publishError} />
      {mismatch ? (
        <Note tone="bad" role="alert">
          {funding.problems.join(" ")}
        </Note>
      ) : null}
      {lowSol && !reserved ? (
        <Note
          tone="quiet"
          action={
            <a className="cv-a" href={SOL_FAUCET} target="_blank" rel="noreferrer">
              Get devnet SOL
              <IconExternal />
            </a>
          }
        >
          Your wallet holds {(funding.sponsorLamports / 1e9).toFixed(3)} SOL. Each transaction needs a little devnet SOL
          for fees, and the vault about 0.004 SOL once.
        </Note>
      ) : null}
      <div className="cv-split">
        <section className="cv-card" aria-labelledby="fund-tx">
          <h2 id="fund-tx" className="cv-sr">
            Transactions
          </h2>
          <ol className="cv-check">
            <CheckRow
              n={1}
              state={vaultState}
              title="Open your reward vault"
              text={
                <>
                  One time. A Polliny account on Solana that only you can withdraw from.
                  {rowError("open")}
                </>
              }
              action={
                vaultState === "done" ? (
                  doneLink("open")
                ) : signing === "open" ? (
                  waiting("new vault")
                ) : (
                  <Button size="sm" disabled={busy} onClick={() => void send("open", () => vaultTx.open(wallet))}>
                    Open vault
                  </Button>
                )
              }
            />
            <CheckRow
              n={2}
              state={depositState}
              title={depositState === "done" ? "Deposit to your vault" : `Deposit ${depositUsd} USDC`}
              text={
                depositState === "done" ? (
                  `Your vault holds enough for this study.`
                ) : signing === "deposit" ? (
                  `Approve the deposit in ${walletName}. Nothing moves until you do.`
                ) : short && depositState === "current" ? (
                  <>
                    <span className="cv-bad">
                      Your wallet holds {usdc2(funding.sponsorUsdcUnits, "down")} test USDC,{" "}
                      {usdc2(depositUnits - BigInt(funding.sponsorUsdcUnits), "up")} short.
                    </span>{" "}
                    <span className="muted">Get more from the faucet, then check balances again.</span>
                  </>
                ) : (
                  <>
                    Your vault has {usdc2(funding.vaultFreeUnits, "down")} available and this study needs{" "}
                    {usdc2(funding.budgetUnits)}. Your wallet holds {usdc2(funding.sponsorUsdcUnits, "down")} test USDC.
                    {rowError("deposit")}
                  </>
                )
              }
              action={
                depositState === "done" ? (
                  doneLink("deposit")
                ) : depositState === "todo" ? (
                  <OffButton variant="secondary">Deposit</OffButton>
                ) : signing === "deposit" ? (
                  waiting("deposit")
                ) : short ? (
                  <Button href={USDC_FAUCET} external size="sm">
                    Get test USDC
                    <IconExternal />
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => void send("deposit", () => vaultTx.deposit(wallet, depositUsd))}
                  >
                    {`Deposit ${depositUsd} USDC`}
                  </Button>
                )
              }
            />
            <CheckRow
              n={3}
              state={reserveState}
              title={`Reserve ${usdc2(funding.budgetUnits)} USDC for this study`}
              text={
                <>
                  Moves it from available to reserved. Polliny can pay it only to participants who complete.
                  {rowError("reserve")}
                </>
              }
              action={
                reserveState === "done" ? (
                  doneLink("reserve", "Reserved")
                ) : reserveState === "todo" ? (
                  <OffButton variant="secondary">Reserve</OffButton>
                ) : signing === "reserve" ? (
                  waiting("reservation")
                ) : (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void send("reserve", () =>
                        vaultTx.reserveStudy(wallet, campaign.id, campaign.rewardUnits, campaign.maxParticipants),
                      )
                    }
                  >
                    Reserve
                  </Button>
                )
              }
            />
          </ol>
          <div className="cv-card__foot">
            <p className="cv-p muted">
              Need test USDC?{" "}
              <a className="cv-a" href={USDC_FAUCET} target="_blank" rel="noreferrer">
                Get it from Circle’s devnet faucet
                <IconExternal />
              </a>
            </p>
            <button type="button" className="cv-quiet" onClick={recheck} disabled={checking || busy}>
              {checking ? <IconSpinner /> : <IconRefresh />}
              {checking ? "Checking balances…" : "Check balances again"}
            </button>
          </div>
        </section>
        <aside className="cv-card cv-pad" aria-labelledby="fund-pub">
          <div className="cv-stack cv-stack--4">
            <h2 id="fund-pub" className="cv-p muted">
              You are publishing
            </h2>
            <p className="cv-h3">{campaign.title}</p>
          </div>
          <div className="cv-well">
            <Rows
              items={[
                { label: "Reward", value: `${campaign.maxParticipants} × ${usdc2(campaign.rewardUnits)} USDC` },
                { label: `Inactive on ${name}`, value: `${campaign.eligibility.minInactiveDays}+ days` },
                { label: "Past transactions", value: `${campaign.eligibility.minInteractions} or more` },
                {
                  label: "Counts after",
                  value: `${secsToMinutes(campaign.completion.minDurationSecs)} min and ${campaign.completion.minUserTurns} answers`,
                },
                { label: "Reserved for this study", value: `${usdc2(campaign.grossBudgetUnits)} USDC`, total: true },
              ]}
            />
          </div>
          <p className="cv-p muted">
            After publishing, the reward and places are fixed on chain. Close the study any time to get unused budget
            back.
          </p>
          <fieldset className="cv-fieldset" disabled={publishing}>
            <legend className="cv-legend cv-p muted">Who can find this study</legend>
            <div className="cv-opts">
              {VISIBILITY_OPTIONS.map((o) => (
                <label key={o.value} className="cv-opt">
                  <input
                    type="radio"
                    className="cv-sr"
                    name="fund-visibility"
                    value={o.value}
                    checked={visibility === o.value}
                    onChange={() => setPicked(o.value)}
                    aria-labelledby={`fund-vis-${o.value}`}
                    aria-describedby={`fund-vis-${o.value}-d`}
                  />
                  <span className="cv-radio" aria-hidden="true" />
                  <span className="cv-stack cv-stack--4">
                    <span id={`fund-vis-${o.value}`} className="cv-p cv-opt__title">
                      {o.title}
                    </span>
                    <span id={`fund-vis-${o.value}-d`} className="cv-p muted">
                      {o.text}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </aside>
      </div>
    </FundFrame>
  );
}

function FundFrame({ id, bar, children }: { id: string; bar?: ReactNode; children: ReactNode }) {
  return (
    <WizardPage
      bar={
        bar ?? (
          <WizardBar note="Publishing unlocks after step 3 and needs no signature." noteId="fund-why">
            <Button variant="secondary" href={`/research/${id}`}>
              Back
            </Button>
            <OffButton why="fund-why">Publish study</OffButton>
          </WizardBar>
        )
      }
    >
      <PageHead
        crumb={newStudyCrumb}
        title="Fund and publish"
        sub="Three devnet transactions. You approve each one in your wallet."
      />
      <Steps current={3} links={{ 2: `/research/${id}` }} />
      {children}
    </WizardPage>
  );
}

function CheckRow({
  n,
  state,
  title,
  text,
  action,
}: {
  n: number;
  state: RowState;
  title: string;
  text: ReactNode;
  action: ReactNode;
}) {
  return (
    <li data-state={state} aria-current={state === "current" ? "step" : undefined}>
      <span className="cv-num">
        {state === "done" ? (
          <>
            <IconCheck />
            <span className="cv-sr">Done:</span>
          </>
        ) : (
          n
        )}
      </span>
      <div className="cv-stack cv-stack--4">
        <h3 className="cv-h3">{title}</h3>
        <p className="cv-p muted">{text}</p>
      </div>
      {action}
    </li>
  );
}
