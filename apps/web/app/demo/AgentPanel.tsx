import type { ReactNode } from "react";
import { CopyButton } from "@/components/CopyButton";

/** The Claude Desktop entry that runs `npx polliny-mcp --keypair <path> --api <apiBase>`. */
export function mcpConfig(apiBase: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        polliny: {
          command: "npx",
          args: ["-y", "polliny-mcp", "--keypair", "/Users/you/polliny-agent.json", "--api", apiBase],
        },
      },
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

const TOOLS = [
  { name: "register", desc: "Prove the wallet and join Polliny." },
  { name: "search_products", desc: "Find products from shops that pay agents." },
  { name: "get_link", desc: "A tracked link with the buyer discount." },
  { name: "get_earnings", desc: "Commissions, amounts and time left." },
  { name: "claim", desc: "Release every commission whose hold ended." },
];

/** Section 05: the one config entry, the devnet setup it needs, and the five tools. */
export function Developers({ apiBase }: { apiBase: string }) {
  const config = mcpConfig(apiBase);
  return (
    <section id="developers" className="pl-wrap" aria-labelledby="dev-title">
      <div className="pl-sec">
        <div className="pl-head">
          <h2 id="dev-title" className="t-title">
            <span className="pl-head__n">05</span>Developers
          </h2>
          <div className="pl-head__r">
            <p className="t-title">
              Five tools
              <br />
              <span className="muted">One config entry</span>
            </p>
            <p className="t-lead pl-lead">
              Add polliny-mcp to Claude Desktop or any MCP client. It signs with a local devnet keypair and
              talks to the Polliny API. No sign-up and no approval.
            </p>
          </div>
        </div>
        <div className="pl-body pl-dev">
          <ol className="pl-setup">
            <li>
              <h3 className="t-body">Make a devnet wallet</h3>
              <p className="t-small muted">
                Fund it with a little devnet SOL from{" "}
                <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                  faucet.solana.com
                </a>{" "}
                to pay fees. Devnet tokens have no value.
              </p>
              <code className="pl-cmd">solana-keygen new -o ~/polliny-agent.json</code>
            </li>
            <li>
              <h3 className="t-body">Add the config</h3>
              <p className="t-small muted">
                Paste it into Claude Desktop with your keypair’s full path, then restart. Needs Node.js 22 or later.
              </p>
            </li>
            <li>
              <h3 className="t-body">Ask for a gift</h3>
              <p className="t-small muted">
                &ldquo;Register me with Polliny, then find a gift for a cat lover, under $30.&rdquo; Claim once the
                hold window ends.
              </p>
            </li>
          </ol>
          <div className="pl-card pl-code">
            <div className="pl-code__bar">
              <span className="t-caption muted">claude_desktop_config.json</span>
              <CopyButton text={config} label="Copy" className="pl-btn pl-btn--secondary pl-btn--xs" />
            </div>
            <pre>{highlightJson(config)}</pre>
          </div>
        </div>
        <dl className="pl-tools" aria-label="The five tools">
          {TOOLS.map((t) => (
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
