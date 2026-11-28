"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Note } from "@/components/console/parts";
import { Rows, Working } from "@/components/console/wizard";
import { describeTxError, vaultTx } from "@/lib/client/chain";
import { researchApi } from "@/lib/client/research";
import { useSponsorSession } from "@/lib/client/researchSponsor";
import { pct, usdc2 } from "@/lib/format";
import type { Campaign, InterviewRecord } from "@/lib/research/contract";
import { closePreview } from "@/lib/research/interviews";

/** Set once the study is closed on chain; a failed save then only retries the save. */
type OnChain = { signature: string | null };

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Closes a live study: the sponsor signs `close_study` (unallocated budget
 * goes back to the vault's free balance), then the server checks the chain
 * and marks the study closed so the invite link stops working.
 */
export function CloseStudyDialog({
  campaign: c,
  interviews,
  onClose,
  onClosed,
}: {
  campaign: Campaign;
  interviews: InterviewRecord[];
  onClose: () => void;
  onClosed: (closed: Campaign, signature: string | null) => void;
}) {
  const { wallet } = useSponsorSession();
  const p = closePreview(c, interviews);
  const [stage, setStage] = useState<"idle" | "signing" | "saving">("idle");
  const [onChain, setOnChain] = useState<OnChain | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);
  const busy = stage !== "idle";

  const close = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  async function run() {
    if (busy) return;
    setError(null);
    let done = onChain;
    if (!done) {
      setStage("signing");
      try {
        done = { signature: await vaultTx.closeStudy(wallet, c.id) };
      } catch (err) {
        const text = describeTxError(err);
        // Closed on chain before (another tab, or a save that failed): only the save is left.
        if (!/study is closed/i.test(text)) {
          setError(text);
          setStage("idle");
          return;
        }
        done = { signature: null };
      }
      setOnChain(done);
    }
    setStage("saving");
    try {
      const closed = await researchApi<Campaign>("POST", `/api/research/campaigns/${c.id}/close`);
      onClosed(closed, done.signature);
    } catch (err) {
      setError(
        `The study is closed on chain, but saving it here failed: ${
          err instanceof Error ? err.message : "Request failed"
        }. Try again; you will not sign anything twice.`,
      );
      setStage("idle");
    }
  }

  const places = [
    p.open > 0 ? count(p.open, "open place") : null,
    p.running.length > 0 ? `${p.running.length} running` : null,
    p.unpaid.length > 0 ? `${p.unpaid.length} passed but not paid` : null,
  ].filter((s): s is string => s !== null);
  const placesText =
    places.length > 1 ? `${places.slice(0, -1).join(", ")} and ${places[places.length - 1]}` : places[0];
  const each = `${usdc2(c.rewardUnits)} USDC + ${pct(c.feeBps)} fee each`;
  const walletName = wallet.walletName ?? "your wallet";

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
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cs-t"
        aria-describedby="cs-d"
      >
        <div className="cv-stack cv-stack--8">
          <h2 id="cs-t" className="t-heading">
            Close this study?
          </h2>
          <p id="cs-d" className="cv-p muted">
            The invite link stops working and unused budget goes back to your vault. This can’t be undone. Interviews
            and findings stay readable.
          </p>
        </div>
        <div className="cv-well cv-stack cv-stack--16">
          <div className="cv-stack cv-stack--4">
            <p className="cv-p muted">Back to your vault</p>
            <p className="cv-big">
              {usdc2(p.returned, "down")}
              <small>USDC</small>
            </p>
            {places.length > 0 ? (
              <p className="cv-p muted">
                {placesText}. {each}.
              </p>
            ) : null}
          </div>
          {p.paidCount > 0 || p.sendingCount > 0 ? (
            <Rows
              items={[
                ...(p.paidCount > 0
                  ? [{ label: `Already paid to ${count(p.paidCount, "participant")}`, value: `${usdc2(p.paid)} USDC` }]
                  : []),
                ...(p.sendingCount > 0
                  ? [
                      {
                        label: `Still sending to ${count(p.sendingCount, "participant")}`,
                        value: `${usdc2(p.sending)} USDC`,
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </div>
        {p.running.length > 0 || p.unpaid.length > 0 ? (
          <Note tone="quiet">
            {p.running.length > 0 ? (
              <>
                <b>
                  {p.running.length === 1
                    ? "1 interview is still running."
                    : `${p.running.length} interviews are still running.`}
                </b>{" "}
                {p.running.length === 1 ? "That participant" : "Those participants"} won’t be paid if you close now.{" "}
              </>
            ) : null}
            {p.unpaid.length > 0 ? (
              <>
                {count(p.unpaid.length, "participant")} passed but {p.unpaid.length === 1 ? "has" : "have"} no
                reward yet; after the close {p.unpaid.length === 1 ? "it" : "they"} can’t be paid.
              </>
            ) : null}
          </Note>
        ) : null}
        {error ? (
          <Note tone="bad" role="alert">
            {error}
          </Note>
        ) : null}
        <p className="cv-p muted">
          {onChain
            ? "Already closed on chain. Saving it here needs no signature."
            : "You sign one transaction. Funds go to your vault; withdraw from Funds any time."}
        </p>
        <div className="cv-actions cv-actions--end">
          {busy ? (
            <Working>{stage === "signing" ? `Waiting for ${walletName}` : "Closing the study"}</Working>
          ) : (
            <>
              <button type="button" className="pl-btn pl-btn--secondary" onClick={close} data-autofocus>
                Keep study open
              </button>
              <button type="button" className="pl-btn pl-btn--primary cv-btn-danger" onClick={() => void run()}>
                {onChain ? "Try again" : "Close study"}
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
