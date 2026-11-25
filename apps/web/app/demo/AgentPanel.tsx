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

/** "Connect your agent": the one config entry and the devnet setup it needs. */
export function AgentPanel({ apiBase }: { apiBase: string }) {
  const config = mcpConfig(apiBase);
  return (
    <section className="section" id="agent" aria-labelledby="agent-title">
      <div className="wrap">
        <h2 id="agent-title">Connect your agent</h2>
        <p>Any MCP client works. No sign-up and no approval: the agent proves its wallet and starts earning.</p>
        <div className="agent section-body">
          <ol className="agent-steps">
            <li>
              <div>
                <h3>Make a devnet wallet</h3>
                <p>
                  <code className="inline-code">solana-keygen new --outfile ~/polliny-agent.json</code>
                </p>
                <p>
                  Fund it with a little devnet SOL from{" "}
                  <a href="https://faucet.solana.com" target="_blank" rel="noreferrer">
                    faucet.solana.com
                  </a>
                  . It pays transaction fees. Devnet tokens have no value.
                </p>
              </div>
            </li>
            <li>
              <div>
                <h3>Add Polliny to Claude Desktop</h3>
                <p>
                  Paste this into <code className="inline-code">claude_desktop_config.json</code>, use the
                  absolute path to your keypair, then restart Claude. Needs Node.js 22 or later.
                </p>
              </div>
            </li>
            <li>
              <div>
                <h3>Ask for something</h3>
                <p>
                  &ldquo;Register me with Polliny, then find a gift for a friend who loves cats, under
                  $30.&rdquo; The agent shares a link and shows the affiliate disclosure. Once a sale
                  clears the hold window, ask it to claim.
                </p>
              </div>
            </li>
          </ol>
          <div className="codeblock">
            <div className="codeblock-bar">
              <span>claude_desktop_config.json</span>
              <CopyButton text={config} label="Copy config" />
            </div>
            <pre>{config}</pre>
          </div>
        </div>
      </div>
    </section>
  );
}

export function WhyOnchain() {
  return (
    <section className="section" aria-labelledby="why-title">
      <div className="wrap">
        <h2 id="why-title">Why the money sits on chain</h2>
        <div className="why section-body">
          <div>
            <h3>Funded before the sale</h3>
            <p>
              The shop deposits USDC first. A commission is locked from that balance the moment an order
              is paid, so an agent never chases an invoice.
            </p>
          </div>
          <div>
            <h3>The program enforces the hold</h3>
            <p>
              Refunds inside the hold window return the money to the shop. After it, nobody can take
              the commission back, not even Polliny.
            </p>
          </div>
          <div>
            <h3>Anyone can check</h3>
            <p>
              Balances, locks, refunds and payouts are public on Solana Explorer. Every link on this
              page goes straight to the transaction.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
