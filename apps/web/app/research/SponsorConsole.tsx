"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { ErrorNote, StatusPill } from "@/components/research/bits";
import { SignalCard } from "@/components/research/SignalCard";
import { SponsorGate } from "@/components/research/SponsorGate";
import { Button, Field, SectionHead } from "@/components/ui";
import { formatDate, researchApi } from "@/lib/client/research";
import { type Campaign, KNOWN_PROGRAMS, type Snapshot } from "@/lib/research/contract";
import { usdc } from "@/lib/format";

export function SponsorConsole() {
  return (
    <div className="pl-wrap rs-page">
      <SectionHead
        id="rs-console-title"
        as="h1"
        title="Research console"
        headline="Find the behavior."
        second="Ask the people behind it."
        lead="Analyze a cohort of wallets on-chain, let Claude propose a study, fund the rewards in escrow and share the interview link with your community."
      />
      <SponsorGate>{() => <ConsoleBody />}</SponsorGate>
    </div>
  );
}

function ConsoleBody() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  return (
    <>
      <CampaignList />
      <AnalyzeForm onSnapshot={setSnapshot} />
      {snapshot ? (
        <>
          <SignalCard snapshot={snapshot} />
          <GenerateStudy snapshot={snapshot} />
        </>
      ) : null}
    </>
  );
}

function CampaignList() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    researchApi<{ campaigns: Campaign[] }>("GET", "/api/research/campaigns")
      .then((r) => setCampaigns(r.campaigns))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load studies"));
  }, []);

  if (error) return <ErrorNote text={error} />;
  if (!campaigns || campaigns.length === 0) return null;
  return (
    <section className="pl-card rs-card" aria-labelledby="rs-studies">
      <h2 id="rs-studies" className="t-caption muted">
        Your studies
      </h2>
      <ul className="rs-studies">
        {campaigns.map((c) => (
          <li key={c.id}>
            <Link href={`/research/${c.id}`} className="t-body">
              {c.title}
            </Link>
            <StatusPill status={c.status} />
            <span className="t-small muted">
              {usdc(c.rewardUnits)} USDC × {c.maxParticipants} · created {formatDate(c.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function AnalyzeForm({ onSnapshot }: { onSnapshot: (s: Snapshot) => void }) {
  const [programs, setPrograms] = useState<string[]>([KNOWN_PROGRAMS[0].id]);
  const [walletsText, setWalletsText] = useState("");
  const [inactivityDays, setInactivityDays] = useState("30");
  const [scanLimit, setScanLimit] = useState("50");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wallets = [...new Set(walletsText.split(/[\s,]+/).map((w) => w.trim()).filter(Boolean))];
  const invalid = wallets.filter((w) => !BASE58.test(w));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (programs.length === 0) return setError("Pick at least one program");
    if (wallets.length === 0) return setError("Paste at least one wallet address");
    if (invalid.length) return setError(`Not a Solana address: ${invalid.slice(0, 3).join(", ")}`);
    const days = Number(inactivityDays);
    const limit = Number(scanLimit);
    if (!Number.isInteger(days) || days < 1 || days > 3650) return setError("Inactivity days must be 1–3650");
    if (!Number.isInteger(limit) || limit < 5 || limit > 500) return setError("Scan limit must be 5–500");
    setBusy(true);
    try {
      onSnapshot(
        await researchApi<Snapshot>("POST", "/api/research/analyze", {
          programIds: programs,
          wallets,
          inactivityDays: days,
          scanLimit: limit,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="pl-card rs-card" onSubmit={submit} aria-labelledby="rs-analyze-title">
      <div className="rs-card__head">
        <div>
          <p className="t-caption muted">Step 1 · Detect</p>
          <h2 id="rs-analyze-title" className="t-heading">
            Analyze a cohort of your users
          </h2>
        </div>
        <span className="pl-tag pl-tag--neutral t-caption">Read-only on-chain data</span>
      </div>
      <p className="t-small muted">
        Bring your own community: paste wallets that used your protocol. Polliny reads their public history
        (read-only) and computes a deterministic inactivity metric. Claude never invents transaction facts.
      </p>
      <fieldset className="rs-fieldset" disabled={busy}>
        <fieldset className="rs-fieldset">
          <legend className="pl-field__label">Target programs</legend>
          <div className="rs-checks">
            {KNOWN_PROGRAMS.map((p) => (
              <label key={p.id} className="rs-check t-small">
                <input
                  type="checkbox"
                  checked={programs.includes(p.id)}
                  onChange={(e) =>
                    setPrograms((cur) => (e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id)))
                  }
                />
                <span>
                  {p.label} <span className="t-code-small muted">{p.id.slice(0, 6)}…</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          id="rs-wallets"
          label="Cohort wallets, one per line"
          hint={`${wallets.length} wallet${wallets.length === 1 ? "" : "s"}${invalid.length ? ` · ${invalid.length} invalid` : ""}`}
        >
          <textarea
            id="rs-wallets"
            className="pl-input rs-textarea mono"
            rows={6}
            placeholder="Paste wallet addresses…"
            value={walletsText}
            onChange={(e) => setWalletsText(e.target.value)}
          />
        </Field>
        <div className="pl-form__row">
          <Field id="rs-days" label="Inactive for" suffix="days">
            <input
              id="rs-days"
              className="pl-input"
              inputMode="numeric"
              value={inactivityDays}
              onChange={(e) => setInactivityDays(e.target.value)}
            />
          </Field>
          <Field id="rs-limit" label="Transactions scanned per wallet" hint="Higher is more complete but slower.">
            <input
              id="rs-limit"
              className="pl-input"
              inputMode="numeric"
              value={scanLimit}
              onChange={(e) => setScanLimit(e.target.value)}
            />
          </Field>
        </div>
      </fieldset>
      <ErrorNote text={error} />
      <div className="pl-btns">
        <Button type="submit" disabled={busy}>
          {busy ? "Reading on-chain history…" : "Analyze cohort"}
        </Button>
      </div>
    </form>
  );
}

function GenerateStudy({ snapshot }: { snapshot: Snapshot }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noSignal = snapshot.metrics.walletsWithActivity === 0;

  async function generate() {
    setError(null);
    setBusy(true);
    try {
      const campaign = await researchApi<Campaign>("POST", "/api/research/campaigns/generate", {
        snapshotId: snapshot.id,
      });
      router.push(`/research/${campaign.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate the study");
      setBusy(false);
    }
  }

  return (
    <section className="pl-card rs-card rs-cta" aria-labelledby="rs-generate-title">
      <div className="rs-cta__text">
        <p className="t-caption muted">Step 2 · Investigate</p>
        <h2 id="rs-generate-title" className="t-heading">
          Let Claude propose a study from this signal
        </h2>
        <p className="t-small muted">
          Claude drafts the objective, eligibility, interview guide and reward. You review and edit everything
          before any money moves.
        </p>
        {noSignal ? (
          <p className="t-small">No wallet in this cohort used the selected programs; nothing to study.</p>
        ) : null}
      </div>
      <ErrorNote text={error} />
      <Button onClick={generate} disabled={busy || noSignal}>
        {busy ? "Claude is drafting…" : "Generate study with Claude"}
      </Button>
    </section>
  );
}
