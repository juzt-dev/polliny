"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { TxNotice, useTxRunner } from "@/components/TxNotice";
import { Button, Field, SectionHead, Stat } from "@/components/ui";
import { VaultMeter } from "@/components/VaultMeter";
import { shopTx } from "@/lib/client/chain";
import { useShop } from "@/lib/client/shop";
import { useWallet } from "@/lib/client/wallet";
import { usdc } from "@/lib/format";

const USD_RE = /^\d{1,9}(\.\d{1,6})?$/;

/** "20" or "2.5" → base units, or null. */
function units(value: string): bigint | null {
  const v = value.trim();
  if (!USD_RE.test(v)) return null;
  const [whole, frac = ""] = v.split(".");
  return BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, "0"));
}

export default function BudgetPage() {
  const { view, refresh } = useShop();
  const wallet = useWallet();
  if (!view) return null;

  if (!view.onchain) {
    return (
      <div className="pl-wrap">
        <SectionHead
          id="budget-title"
          as="h1"
          title="Budget"
          lead={
            <>
              <Link href="/dashboard/connect" className="dash-link">
                Create your shop on Solana
              </Link>{" "}
              to open its USDC vault.
            </>
          }
        />
      </div>
    );
  }

  const walletUsdc = view.wallet ? BigInt(view.wallet.usdcUnits) : 0n;
  const free = BigInt(view.onchain.freeUnits);
  const locked = BigInt(view.onchain.lockedUnits);

  return (
    <div className="pl-wrap">
      <SectionHead
        id="budget-title"
        as="h1"
        title="Budget"
        lead="Commissions are paid from USDC you deposit here. Locked USDC belongs to orders still in their hold window; only the free balance can be withdrawn."
      />
      <dl className="pl-block pl-stats dash-balances">
        <Stat label="In your wallet" value={usdc(walletUsdc)} unit="USDC" />
        <Stat label="In the vault, free" value={usdc(free)} unit="USDC" />
        <Stat label="In the vault, locked" value={usdc(locked)} unit="USDC" tone="pollen-text" />
      </dl>
      <div className="pl-block">
        <VaultMeter view={view} />
      </div>
      <div className="pl-block dash-cards">
        <section className="pl-card" aria-labelledby="dep-title">
          <h2 id="dep-title" className="t-body">
            Deposit
          </h2>
          <MoveForm
            id="deposit"
            label="From your wallet to the vault"
            available={walletUsdc}
            availableLabel={`Wallet holds ${usdc(walletUsdc)} USDC`}
            button="Deposit"
            onSubmit={(amount) => shopTx.deposit(wallet, amount)}
            onDone={refresh}
          />
          <p className="t-small muted">
            Need test USDC? Get devnet USDC from{" "}
            <a href="https://faucet.circle.com" target="_blank" rel="noreferrer" className="dash-link">
              faucet.circle.com
            </a>{" "}
            and a little SOL for fees from{" "}
            <a href="https://faucet.solana.com" target="_blank" rel="noreferrer" className="dash-link">
              faucet.solana.com
            </a>
            .
            {view.wallet && ` Your wallet has ${(view.wallet.lamports / 1e9).toFixed(3)} SOL.`}
          </p>
        </section>
        <section className="pl-card" aria-labelledby="wd-title">
          <h2 id="wd-title" className="t-body">
            Withdraw
          </h2>
          <MoveForm
            id="withdraw"
            label="From the vault back to your wallet"
            available={free}
            availableLabel={`${usdc(free)} USDC free to withdraw`}
            button="Withdraw"
            onSubmit={(amount) => shopTx.withdraw(wallet, amount)}
            onDone={refresh}
          />
        </section>
      </div>
    </div>
  );
}

function MoveForm({
  id,
  label,
  available,
  availableLabel,
  button,
  onSubmit,
  onDone,
}: {
  id: string;
  label: string;
  available: bigint;
  availableLabel: string;
  button: string;
  onSubmit: (amount: string) => Promise<string>;
  onDone: () => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const { status, run, busy } = useTxRunner(onDone);
  const amount = units(value);
  const tooMuch = amount !== null && amount > available;
  const valid = amount !== null && amount > 0n && !tooMuch;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const usd = value.trim();
    void run(
      "Approve in your wallet, then wait for devnet to confirm…",
      `${button === "Deposit" ? "Deposited" : "Withdrew"} ${usdc(amount!)} USDC. Balances below are read back from chain.`,
      async () => {
        const sig = await onSubmit(usd);
        setValue("");
        return sig;
      },
    );
  };

  return (
    <form className="pl-form" onSubmit={submit}>
      <Field
        id={id}
        label={label}
        hint={availableLabel}
        error={tooMuch ? `More than ${availableLabel.toLowerCase()}.` : null}
        suffix="USDC"
      >
        <input
          id={id}
          className="pl-input"
          type="text"
          inputMode="decimal"
          placeholder="20"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={tooMuch || undefined}
        />
      </Field>
      <div>
        <Button type="submit" disabled={!valid || busy}>
          {button}
        </Button>
      </div>
      <TxNotice status={status} />
    </form>
  );
}
