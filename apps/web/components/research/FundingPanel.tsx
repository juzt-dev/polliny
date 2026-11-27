"use client";

import { useCallback, useEffect, useState } from "react";
import { CopyButton } from "@/components/CopyButton";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { ErrorNote, Figure, SourceChip } from "@/components/research/bits";
import { Button } from "@/components/ui";
import { vaultTx } from "@/lib/client/chain";
import { researchApi, unitsToUsd, useHydrated } from "@/lib/client/research";
import type { WalletState } from "@/lib/client/wallet";
import type { Campaign, FundingStatus } from "@/lib/research/contract";
import { usdc } from "@/lib/format";

/**
 * Sponsor funds the campaign from their own wallet on devnet: the vault is the
 * program's shop vault (hold 0), and the sponsor signs every transaction.
 */
export function FundingPanel({
  campaign,
  wallet,
  onPublished,
}: {
  campaign: Campaign;
  wallet: WalletState;
  onPublished: (c: Campaign) => void;
}) {
  const [funding, setFunding] = useState<FundingStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    try {
      setFunding(await researchApi<FundingStatus>("GET", `/api/research/campaigns/${campaign.id}/funding`));
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not read the vault");
    }
  }, [campaign.id]);

  useEffect(() => {
    let cancelled = false;
    researchApi<FundingStatus>("GET", `/api/research/campaigns/${campaign.id}/funding`)
      .then((f) => {
        if (!cancelled) setFunding(f);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Could not read the vault");
      });
    return () => {
      cancelled = true;
    };
  }, [campaign.id]);

  const tx = useTxRunner(load);

  if (!funding) {
    return (
      <section className="pl-card rs-card">
        <p className="t-caption muted">Fund and publish</p>
        {loadError ? <ErrorNote text={loadError} /> : <p className="t-small muted">Reading the vault on devnet…</p>}
      </section>
    );
  }

  const shortfall = BigInt(funding.requiredUnits) - BigInt(funding.vaultFreeUnits);
  const needDeposit = shortfall > 0n;
  const walletShort = needDeposit && BigInt(funding.sponsorUsdcUnits) < shortfall;
  const wrongWallet = wallet.address !== campaign.sponsorWallet;

  async function publish() {
    setPublishError(null);
    setPublishing(true);
    try {
      onPublished(await researchApi<Campaign>("POST", `/api/research/campaigns/${campaign.id}/publish`));
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : "Could not publish");
      await load();
    } finally {
      setPublishing(false);
    }
  }

  return (
    <section className="pl-card rs-card" aria-labelledby="rs-funding-title">
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Fund and publish</p>
          <h2 id="rs-funding-title" className="t-heading">
            Escrow the reward budget on Solana
          </h2>
        </div>
        <SourceChip kind="rewards" network="devnet" />
      </div>
      <p className="t-small muted">
        You sign each transaction. Polliny&apos;s verifier can only allocate the published reward to a wallet
        that completed the interview; it cannot move funds anywhere else.
      </p>

      <dl className="rs-stats">
        <Figure label="Vault free" value={`${usdc(funding.vaultFreeUnits)} USDC`} />
        <Figure label="Vault allocated" value={`${usdc(funding.vaultLockedUnits)} USDC`} />
        <Figure label="This study needs" value={`${usdc(funding.requiredUnits)} USDC`} />
        <Figure
          label="Your wallet"
          value={`${usdc(funding.sponsorUsdcUnits)} USDC`}
          note={`${(funding.sponsorLamports / 1e9).toFixed(3)} SOL for fees`}
        />
      </dl>

      {wrongWallet ? (
        <p className="pl-notice pl-notice--error" role="alert">
          Connect the sponsor wallet <span className="mono">{campaign.sponsorWallet}</span> to fund this study.
        </p>
      ) : null}

      <ol className="pl-setup rs-steps">
        <li>
          <div className="rs-steps__text">
            <h3 className={`t-body${funding.shopExists ? " rs-steps__done" : ""}`}>Open a reward vault</h3>
            <p className="t-small muted">Creates your program account and USDC vault (one-time, about 0.004 SOL rent).</p>
          </div>
          {funding.shopExists ? (
            <span className="t-small pollen-text">Done</span>
          ) : (
            <Button
              size="sm"
              disabled={tx.busy || wrongWallet}
              onClick={() => tx.run("Creating the vault…", "Vault created.", () => vaultTx.createVault(wallet, 0, 0))}
            >
              Create vault
            </Button>
          )}
        </li>
        {funding.shopExists && funding.holdSeconds !== 0 ? (
          <li>
            <div className="rs-steps__text">
              <h3 className="t-body">Set the hold to 0 seconds</h3>
              <p className="t-small muted">
                Research rewards are paid right after verification. This wallet’s vault already has a{" "}
                {funding.holdSeconds}s hold from earlier use; setting it to 0 applies to everything this vault
                pays. Prefer a dedicated sponsor wallet.
              </p>
            </div>
            <Button
              size="sm"
              disabled={tx.busy || wrongWallet}
              onClick={() => tx.run("Updating the hold…", "Hold set to 0.", () => vaultTx.updateVault(wallet, 0, 0))}
            >
              Set hold to 0
            </Button>
          </li>
        ) : null}
        <li>
          <div className="rs-steps__text">
            <h3 className={`t-body${funding.shopExists && !needDeposit ? " rs-steps__done" : ""}`}>
              Deposit {needDeposit ? `${usdc(shortfall)} USDC` : "the budget"}
            </h3>
            <p className="t-small muted">
              {walletShort
                ? "Your wallet has too little devnet USDC. Get test USDC from faucet.circle.com (Solana devnet)."
                : "Moves devnet USDC from your wallet into the vault."}
            </p>
          </div>
          {needDeposit ? (
            <Button
              size="sm"
              disabled={tx.busy || wrongWallet || !funding.shopExists || walletShort}
              onClick={() =>
                tx.run("Depositing…", "Deposit confirmed.", () => vaultTx.deposit(wallet, unitsToUsd(shortfall)))
              }
            >
              Deposit
            </Button>
          ) : (
            <span className="t-small pollen-text">{funding.shopExists ? "Funded" : "—"}</span>
          )}
        </li>
      </ol>
      <TxNotice status={tx.status} />

      {funding.problems.length > 0 ? (
        <ul className="rs-list t-small muted">
          {funding.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}

      <ErrorNote text={publishError} />
      <div className="pl-btns">
        <Button disabled={!funding.ready || publishing || campaign.status !== "draft"} onClick={publish}>
          {publishing ? "Publishing…" : "Approve and publish study"}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void load()}>
          Refresh vault
        </Button>
      </div>
    </section>
  );
}

/** The share link a sponsor posts to their own community. */
export function ShareLink({ campaignId }: { campaignId: string }) {
  const hydrated = useHydrated();
  const url = `${hydrated ? window.location.origin : ""}/s/${campaignId}`;
  return (
    <div className="rs-share">
      <p className="t-caption muted">Share with your community</p>
      <a className="t-code-small" href={`/s/${campaignId}`}>
        {url}
      </a>
      <CopyButton text={url} label="Copy link" />
    </div>
  );
}
