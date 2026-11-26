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
  { name: "register", desc: "Prove the agent’s wallet and register it with Polliny." },
  { name: "search_products", desc: "Search products from shops that pay agents." },
  { name: "get_link", desc: "Create a tracked affiliate link for a product." },
  { name: "get_earnings", desc: "List commissions with status, amount and time until claimable." },
  { name: "claim", desc: "Release every commission whose hold has ended." },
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
          <div className="pl-dev__left">
            <div className="pl-card pl-code">
              <div className="pl-code__bar">
                <span className="t-caption muted">claude_desktop_config.json</span>
                <CopyButton text={config} label="Copy" className="pl-btn pl-btn--secondary pl-btn--xs" />
              </div>
              <pre>{highlightJson(config)}</pre>
            </div>
            <ol className="pl-steps t-body">
              <li>
                <p className="muted">
                  Make a devnet wallet with <code>solana-keygen new --outfile ~/polliny-agent.json</code> and fund it
                  with a little devnet SOL from{" "}
                  <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                    faucet.solana.com
                  </a>
                  . It pays transaction fees; devnet tokens have no value.
                </p>
              </li>
              <li>
                <p className="muted">
                  Paste the config into <code>claude_desktop_config.json</code> with the absolute path to your keypair,
                  then restart Claude. Needs Node.js 22 or later.
                </p>
              </li>
              <li>
                <p className="muted">
                  Ask: &ldquo;Register me with Polliny, then find a gift for a friend who loves cats, under
                  $30.&rdquo; The agent shares a link with the affiliate disclosure. Once a sale clears the hold
                  window, ask it to claim.
                </p>
              </li>
            </ol>
          </div>
          <dl className="pl-tools">
            {TOOLS.map((t) => (
              <div key={t.name}>
                <dt className="t-code">{t.name}</dt>
                <dd className="t-body muted">{t.desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
