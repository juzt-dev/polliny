import type { ReactNode } from "react";
import { CopyButton } from "@/components/CopyButton";
import { KNOWN_PROGRAMS } from "@/lib/research/contract";

/** An example `POST /api/research/analyze` body: a cohort scanned for inactivity on Jupiter. */
export function analyzeExample(): string {
  return JSON.stringify(
    {
      programIds: [KNOWN_PROGRAMS[0].id],
      wallets: ["<base58 wallet>", "<base58 wallet>", "…up to 25"],
      inactivityDays: 30,
      scanLimit: 50,
    },
    null,
    2,
  );
}

/** Colours JSON for the code card: keys in ink, string values in pollen, the rest muted. */
function highlightJson(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const token = /"(?:[^"\\]|\\.)*"(\s*:)?/g;
  let last = 0;
  for (const m of text.matchAll(token)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    if (m[1]) {
      const key = m[0].slice(0, m[0].length - m[1].length);
      out.push(
        <span key={at} className="k">
          {key}
        </span>,
        m[1],
      );
    } else {
      out.push(
        <span key={at} className="s">
          {m[0]}
        </span>,
      );
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The five main calls of the research loop, in order; also listed on the home page banner. */
export const API_CALLS = [
  { name: "analyze", desc: "Scan a wallet cohort’s mainnet history into a sourced snapshot." },
  { name: "campaigns/generate", desc: "Claude drafts the study from the snapshot." },
  { name: "publish", desc: "Goes live only when the vault covers every slot." },
  { name: "interviews", desc: "Reserves a slot and opens the voice interview." },
  { name: "rewards/claim", desc: "Locks and releases the exact reward on devnet." },
] as const;

/** The /developers page body: the research API, the devnet setup it needs, and the five main calls. */
export function Developers() {
  const example = analyzeExample();
  return (
    <section id="developers" className="pl-wrap" aria-labelledby="dev-title">
      <div className="pl-sec">
        <div className="pl-head">
          <div className="pl-devpage__title">
            <span className="t-small muted">Developers</span>
            <h1 id="dev-title" className="t-display">
              Research API
            </h1>
          </div>
          <div className="pl-head__r">
            <p className="t-title">
              Five calls.{" "}
              <br />
              <span className="muted">One research loop</span>
            </p>
            <p className="t-lead pl-lead">
              Everything the sponsor console does is a JSON API under /api/research, signed in with a wallet. Wallet
              history is read from mainnet; rewards settle on devnet.
            </p>
          </div>
        </div>
        <div className="pl-body pl-dev">
          <ol className="pl-setup">
            <li>
              <h3 className="t-body">Make a devnet wallet</h3>
              <p className="t-small muted">
                Fund it with devnet SOL from{" "}
                <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                  faucet.solana.com
                </a>{" "}
                and test USDC from faucet.circle.com. Devnet tokens have no value.
              </p>
              <code className="pl-cmd">solana-keygen new -o ~/polliny-sponsor.json</code>
            </li>
            <li>
              <h3 className="t-body">Sign in as a sponsor</h3>
              <p className="t-small muted">
                Sign the session message with that wallet in the sponsor console. The API uses the same session.
              </p>
            </li>
            <li>
              <h3 className="t-body">Analyze a cohort</h3>
              <p className="t-small muted">
                Send up to 25 wallets and the programs they used. The snapshot names its network, RPC host and scan
                window.
              </p>
            </li>
          </ol>
          <div className="pl-card pl-code">
            <div className="pl-code__bar">
              <span className="t-caption muted">POST /api/research/analyze</span>
              <CopyButton text={example} label="Copy" className="pl-btn pl-btn--secondary pl-btn--xs" />
            </div>
            <pre>{highlightJson(example)}</pre>
          </div>
        </div>
        <dl className="pl-tools" aria-label="The five main calls">
          {API_CALLS.map((t) => (
            <div key={t.name}>
              <dt className="t-code-small pollen-text">{t.name}</dt>
              <dd className="t-small muted">{t.desc}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
