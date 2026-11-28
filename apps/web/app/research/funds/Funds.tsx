"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { IconExternal } from "@/components/console/icons";
import { LoadError, Meter, Note, PageHead, Pill, Skel, StudyStatus } from "@/components/console/parts";
import { clock } from "@/components/console/study";
import { Rows, UnitField, Working } from "@/components/console/wizard";
import { describeTxError, vaultTx } from "@/lib/client/chain";
import { researchApi, unitsToUsd, usdToUnits } from "@/lib/client/research";
import { useSponsorSession } from "@/lib/client/researchSponsor";
import { explorerTx, shortAddr, usdc, usdc2 } from "@/lib/format";
import type { VaultEvent, VaultStudy, VaultView } from "@/lib/research/contract";
import { vaultTotal } from "@/lib/research/funds";

/** Below this the wallet may not cover transaction fees (0.01 SOL). */
const LOW_LAMPORTS = 10_000_000;
const ACTIVITY_SHOWN = 25;

type Flash = { text: string; signature: string };

export function Funds() {
  const [view, setView] = useState<VaultView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [dialog, setDialog] = useState<"deposit" | "withdraw" | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);

  const load = useCallback(() => {
    researchApi<VaultView>("GET", "/api/research/vault")
      .then((v) => {
        setNow(Date.now());
        setView(v);
        setError(null);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Request failed"));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const v = view?.vault ?? null;
  const free = v ? BigInt(v.freeUnits) : 0n;
  const canWithdraw = v !== null && v.exists && free > 0n;

  const actions = view ? (
    <>
      <button
        type="button"
        className="pl-btn pl-btn--secondary pl-btn--sm"
        aria-disabled={canWithdraw ? undefined : "true"}
        aria-describedby={canWithdraw ? undefined : "wd-why"}
        onClick={() => canWithdraw && setDialog("withdraw")}
      >
        Withdraw
      </button>
      <button
        type="button"
        className="pl-btn pl-btn--primary pl-btn--sm"
        aria-disabled={v ? undefined : "true"}
        onClick={() => v && setDialog("deposit")}
      >
        Deposit
      </button>
      {canWithdraw ? null : (
        <span id="wd-why" className="cv-sr">
          Nothing is available to withdraw.
        </span>
      )}
    </>
  ) : null;

  return (
    <main className="cv-main">
      <div className="cv-wrap cv-stack">
        <PageHead title="Funds" sub="Your reward vault on Solana devnet. Only you can withdraw." actions={actions} />
        {flash ? (
          <Note role="status">
            <b>{flash.text}</b>{" "}
            <a className="cv-a" href={explorerTx(flash.signature)} target="_blank" rel="noreferrer">
              View transaction
              <IconExternal />
            </a>
          </Note>
        ) : null}
        {!view ? (
          error ? (
            <LoadError what="your funds" error={error} onRetry={load} />
          ) : (
            <FundsSkeleton />
          )
        ) : (
          <>
            {error ? <Note tone="bad">Could not refresh: {error}. Showing what was loaded before.</Note> : null}
            <VaultCard view={view} onRetry={load} />
            <ByStudy studies={view.studies} />
            <Activity view={view} now={now} onRetry={load} />
          </>
        )}
      </div>
      {dialog && view?.vault ? (
        <AmountDialog
          kind={dialog}
          view={view}
          onClose={() => setDialog(null)}
          onDone={(f) => {
            setDialog(null);
            setFlash(f);
            load();
          }}
        />
      ) : null}
    </main>
  );
}

const sq = (kind: "ink" | "pollen" | "left") => <span className={`cv-sq cv-sq--${kind}`} aria-hidden="true" />;

function VaultCard({ view, onRetry }: { view: VaultView; onRetry: () => void }) {
  const v = view.vault;
  if (!v) {
    return <LoadError what="your vault balance" error="Solana devnet did not answer." onRetry={onRetry} partial />;
  }
  const total = vaultTotal(v);
  const money = (u: string | bigint) => `${usdc2(u)} USDC`;
  const paid =
    view.paid.count > 0
      ? `${usdc2(view.paid.units)} paid to participants, all time, plus ${usdc2(view.paid.feeUnits)} platform fee`
      : "Nothing paid to participants yet";
  return (
    <section className="cv-card cv-pad" aria-labelledby="vb-t">
      <div className="cv-row cv-row--between cv-row--end">
        <div className="cv-stack cv-stack--4">
          <h2 id="vb-t" className="cv-p muted">
            In your vault
          </h2>
          <p className="cv-big">
            {usdc2(total)}
            <small>USDC</small>
          </p>
        </div>
        <p className="cv-p muted">{v.exists ? paid : "You have no vault yet. Your first deposit opens it."}</p>
      </div>
      {v.exists ? (
        <>
          <Meter
            done={Number(v.reservedUnits)}
            inFlight={Number(v.lockedUnits)}
            total={Number(total)}
            label={`${usdc2(v.reservedUnits)} reserved, ${usdc2(v.lockedUnits)} sending, ${usdc2(v.freeUnits)} available`}
          />
          <Rows
            items={[
              { label: <>{sq("ink")}Reserved for studies</>, value: money(v.reservedUnits) },
              { label: <>{sq("pollen")}Payout sending</>, value: money(v.lockedUnits) },
              {
                label: <>{sq("left")}Available to withdraw or fund a study</>,
                value: money(v.freeUnits),
                total: true,
              },
            ]}
          />
        </>
      ) : null}
    </section>
  );
}

function ByStudy({ studies }: { studies: VaultStudy[] }) {
  const n = (u: string | null) => (u === null ? <span className="muted">—</span> : usdc2(u));
  return (
    <section className="cv-sec" aria-labelledby="bs-t">
      <div className="cv-sec__head">
        <h2 id="bs-t" className="cv-h2">
          By study
        </h2>
      </div>
      {studies.length === 0 ? (
        <div className="cv-card cv-emptyline">
          No studies yet.{" "}
          <Link className="cv-a" href="/research/new">
            Start a study
          </Link>
        </div>
      ) : (
        <div className="cv-scroll">
          <table className="cv-table">
            <thead>
              <tr>
                <th scope="col">Study</th>
                <th scope="col">Status</th>
                <th scope="col" className="cv-r cv-col-opt">
                  Reserved (USDC)
                </th>
                <th scope="col" className="cv-r cv-col-opt">
                  Paid to participants (USDC)
                </th>
                <th scope="col" className="cv-r">
                  Left (USDC)
                </th>
                <th scope="col" className="cv-r cv-col-opt">
                  <span className="cv-sr">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {studies.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link className="cv-a" href={`/research/${s.id}`}>
                      {s.title}
                    </Link>
                  </td>
                  <td>
                    {s.status === "live" && s.closedOnChain ? (
                      <Pill tone="off">Closed on chain</Pill>
                    ) : (
                      <StudyStatus status={s.status} />
                    )}
                  </td>
                  <td className="cv-r cv-col-opt">{n(s.budgetUnits)}</td>
                  <td className="cv-r cv-col-opt">{s.status === "draft" ? n(null) : usdc2(s.paidUnits)}</td>
                  <td className="cv-r">{n(s.leftUnits)}</td>
                  <td className="cv-r cv-col-opt">
                    {s.status === "draft" ? (
                      <Link className="cv-a" href={`/research/${s.id}/fund`}>
                        {s.needUnits && s.needUnits !== "0" ? `Fund ${usdc2(s.needUnits, "up")} USDC` : "Publish"}
                      </Link>
                    ) : s.status === "live" ? (
                      // Closing frees what is left of the study; the study page shows what that does first.
                      <Link className="cv-a" href={`/research/${s.id}?close=1`}>
                        {s.closedOnChain ? "Finish closing" : "Close study"}
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const EVENT: Record<VaultEvent["kind"], string> = {
  deposit: "Deposit",
  withdraw: "Withdrawal",
  payout: "Paid to participant",
  reserve: "Reserved for study",
};

function amountCell(e: VaultEvent): ReactNode {
  if (e.kind === "deposit") return `+${usdc2(e.units)}`;
  if (e.kind === "reserve") return <span className="muted">{usdc2(e.units)}</span>;
  if (e.kind === "payout" && e.feeUnits) {
    const reward = BigInt(e.units) - BigInt(e.feeUnits);
    return (
      <>
        −{usdc2(e.units)}{" "}
        <span className="muted">
          ({usdc2(reward)} + {usdc2(e.feeUnits)} fee)
        </span>
      </>
    );
  }
  return `−${usdc2(e.units)}`;
}

function Activity({ view, now, onRetry }: { view: VaultView; now: number; onRetry: () => void }) {
  const titles = new Map(view.studies.map((s) => [s.id, s.title]));
  const events = view.activity;
  return (
    <section className="cv-sec" aria-labelledby="ac-t">
      <div className="cv-sec__head">
        <h2 id="ac-t" className="cv-h2">
          Activity
        </h2>
        <a className="cv-a cv-out" href="/ledger" target="_blank" rel="noopener">
          Public ledger
          <IconExternal />
          <span className="cv-sr"> (opens in a new tab)</span>
        </a>
      </div>
      {events === null ? (
        <LoadError what="activity" error="Solana devnet did not answer." onRetry={onRetry} partial />
      ) : events.length === 0 ? (
        <div className="cv-card cv-emptyline">No vault activity yet. Deposits, payouts and withdrawals show up here.</div>
      ) : (
        <>
          <div className="cv-scroll">
            <table className="cv-table">
              <thead>
                <tr>
                  <th scope="col">Event</th>
                  <th scope="col" className="cv-col-opt">
                    Study
                  </th>
                  <th scope="col" className="cv-r">
                    USDC
                  </th>
                  <th scope="col" className="cv-col-opt">
                    Transaction
                  </th>
                  <th scope="col" className="cv-r">
                    When
                  </th>
                </tr>
              </thead>
              <tbody>
                {events.map((e, i) => (
                  <tr key={e.signature ?? `${e.kind}-${e.campaignId}-${i}`}>
                    <td>{EVENT[e.kind]}</td>
                    <td className="cv-col-opt muted">{e.campaignId ? (titles.get(e.campaignId) ?? "—") : "—"}</td>
                    <td className="cv-r">{amountCell(e)}</td>
                    <td className="cv-col-opt">
                      {e.signature ? (
                        <a className="cv-a mono" href={explorerTx(e.signature)} target="_blank" rel="noreferrer">
                          {shortAddr(e.signature)}
                        </a>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="cv-r muted">{e.at ? clock(e.at, now) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="cv-tablenote">
            Last {ACTIVITY_SHOWN} vault transactions.
          </p>
        </>
      )}
    </section>
  );
}

/** Deposit into, or withdraw from, the vault: one transaction the wallet signs. */
function AmountDialog({
  kind,
  view,
  onClose,
  onDone,
}: {
  kind: "deposit" | "withdraw";
  view: VaultView;
  onClose: () => void;
  onDone: (f: Flash) => void;
}) {
  const { wallet } = useSponsorSession();
  const v = view.vault!;
  const free = BigInt(v.freeUnits);
  const held = BigInt(v.lockedUnits) + BigInt(v.reservedUnits);
  const draft = view.studies.find((s) => s.status === "draft" && s.needUnits && s.needUnits !== "0");
  const suggested =
    kind === "withdraw" ? unitsToUsd(free) : draft?.needUnits ? usdc2(draft.needUnits, "up") : "";
  const [amount, setAmount] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);

  const close = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector("input")?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const units = usdToUnits(amount.replace(/,/g, ""));
  const walletUsdc = view.wallet ? BigInt(view.wallet.usdcUnits) : null;
  let error: string | null = null;
  if (amount.trim() !== "") {
    if (units === null) error = "Enter an amount like 25 or 12.50.";
    else if (units === 0n) error = "Enter more than 0.";
    else if (kind === "withdraw" && units > free) error = `You can withdraw up to ${usdc(free)} USDC.`;
    else if (kind === "deposit" && walletUsdc !== null && units > walletUsdc) {
      error = `Your wallet holds ${usdc(walletUsdc)} test USDC.`;
    }
  }
  const valid = units !== null && units > 0n && error === null;
  const who = shortAddr(wallet.address ?? "");
  const walletName = wallet.walletName ?? "your wallet";
  const lowSol = view.wallet !== null && view.wallet.lamports < LOW_LAMPORTS;
  const label = `${kind === "deposit" ? "Deposit" : "Withdraw"}${valid ? ` ${usdc(units)} USDC` : ""}`;

  let hint: string | undefined;
  if (kind === "withdraw") {
    hint = `Up to ${usdc(free)}.`;
    if (held > 0n) {
      hint += ` The other ${usdc2(held)} is reserved for a live study or on its way to a participant; close the study to free it.`;
    }
  } else if (draft && amount === suggested) {
    hint = `Enough to publish “${draft.title}”.`;
  }

  async function send() {
    if (!valid || busy || units === null) return;
    setBusy(true);
    setTxError(null);
    try {
      const signature =
        kind === "deposit"
          ? await vaultTx.depositUnits(wallet, units, !v.exists)
          : await vaultTx.withdraw(wallet, units);
      onDone({ text: `${kind === "deposit" ? "Deposited" : "Withdrew"} ${usdc(units)} USDC.`, signature });
    } catch (err) {
      setTxError(describeTxError(err));
      setBusy(false);
    }
  }

  const after = kind === "deposit" && valid ? free + units : null;
  return (
    <div
      className="cv-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        ref={box}
        className="cv-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="am-t"
        aria-describedby="am-d"
      >
        <div className="cv-stack cv-stack--8">
          <h2 id="am-t" className="t-heading">
            {kind === "deposit" ? "Deposit to your vault" : "Withdraw from your vault"}
          </h2>
          <p id="am-d" className="cv-p muted">
            {kind === "deposit"
              ? walletUsdc !== null
                ? `From ${who}, which holds ${usdc2(walletUsdc, "down")} test USDC.`
                : `From ${who}.`
              : `To ${who}, the wallet you signed in with.`}
          </p>
        </div>
        <form
          className="cv-stack cv-stack--24"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <UnitField
            id="am-amount"
            label="Amount"
            value={amount}
            onChange={setAmount}
            unit="USDC"
            inputMode="decimal"
            hint={hint}
            error={error}
            disabled={busy}
          />
          {kind === "deposit" ? (
            <div className="cv-well">
              <Rows
                items={[
                  { label: "Available now", value: `${usdc2(free)} USDC` },
                  { label: "Available after deposit", value: after === null ? "—" : `${usdc2(after)} USDC`, total: true },
                ]}
              />
            </div>
          ) : null}
          {lowSol ? (
            <Note tone="quiet">
              Your wallet has under 0.01 SOL for the network fee.{" "}
              <a className="cv-a" href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                Get devnet SOL
                <IconExternal />
              </a>
            </Note>
          ) : null}
          {kind === "deposit" && walletUsdc !== null && walletUsdc === 0n ? (
            <Note tone="quiet">
              Your wallet has no test USDC.{" "}
              <a className="cv-a" href="https://faucet.circle.com" target="_blank" rel="noreferrer">
                Get test USDC
                <IconExternal />
              </a>
            </Note>
          ) : null}
          {txError ? (
            <Note tone="bad" role="alert">
              {txError}
            </Note>
          ) : null}
          <p className="cv-p muted">
            {kind === "deposit"
              ? v.exists
                ? "You sign one transaction on Solana devnet. Only you can withdraw it later."
                : "You sign one transaction on Solana devnet. It also opens your vault. Only you can withdraw from it."
              : "You sign one transaction on Solana devnet."}
          </p>
          <div className="cv-actions cv-actions--end">
            {busy ? (
              <Working>Waiting for {walletName}</Working>
            ) : (
              <>
                <button type="button" className="pl-btn pl-btn--secondary" onClick={close}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="pl-btn pl-btn--primary"
                  aria-disabled={valid ? undefined : "true"}
                >
                  {label}
                </button>
              </>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}

function FundsSkeleton() {
  return (
    <div className="cv-stack cv-stack--24" aria-busy="true">
      <span className="cv-sr">Loading your funds…</span>
      <div className="cv-card cv-pad">
        <Skel size="md" width={120} />
        <Skel size="num" width={200} />
        <Skel />
        <Skel size="lg" />
      </div>
      <Skel size="lg" />
      <Skel size="lg" />
    </div>
  );
}
