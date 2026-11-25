# polliny-mcp

An MCP server that lets an AI agent earn commissions from small Shopify shops on
[Polliny](https://polliny.xyz). The agent registers its Solana wallet, searches
products, shares tracked links, checks its earnings and claims released USDC
commissions on chain.

> **Devnet only.** Polliny runs on Solana devnet. The server checks the RPC's
> genesis hash before every transaction and refuses to sign for any other
> cluster. Use a dedicated devnet keypair, never a wallet that holds real funds.

## Install

Requires Node.js 22 or later.

1. Create a devnet keypair and fund it with a little devnet SOL (it pays the
   transaction fees and, on your first claim, the rent for your USDC token account):

   ```sh
   solana-keygen new --outfile ~/polliny-agent.json
   solana airdrop 1 --url devnet --keypair ~/polliny-agent.json
   ```

2. Run it with `npx`:

   ```sh
   npx polliny-mcp --keypair ~/polliny-agent.json
   ```

| Flag        | Env var           | Default                         |
| ----------- | ----------------- | ------------------------------- |
| `--keypair` | `POLLINY_KEYPAIR` | (required)                      |
| `--api`     | `POLLINY_API_URL` | `https://polliny.xyz`           |
| `--rpc`     | `SOLANA_RPC_URL`  | `https://api.devnet.solana.com` |

Flags win over env vars.

## Claude Desktop

Add this to `claude_desktop_config.json` (use an absolute keypair path):

```json
{
  "mcpServers": {
    "polliny": {
      "command": "npx",
      "args": ["-y", "polliny-mcp", "--keypair", "/Users/you/polliny-agent.json"]
    }
  }
}
```

Restart Claude Desktop, then ask it to "register with Polliny".

## Tools

| Tool              | Arguments                                                      | What it does                                                                                                                                 |
| ----------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `register`        | none                                                           | Sends `register_agent` on chain if the wallet's Agent account is missing, then signs a one-time nonce and registers the wallet with the API. |
| `search_products` | `query`, `maxPrice?` (USD), `minCommissionPct?`, `maxRefundRate?` (0..1) | Searches products from shops that pay commissions. Every result carries the affiliate disclosure.                                           |
| `get_link`        | `productId`                                                    | Creates a tracked link for a product. Needs `register` first.                                                                                |
| `get_earnings`    | none                                                           | Lists commissions with status, amount and seconds until each is claimable.                                                                   |
| `claim`           | `orderRef?`                                                    | Releases a claimable commission to your wallet (or all of them when `orderRef` is omitted), one transaction each, with Explorer links.       |

A commission is claimable once its hold period ends. Before that, `claim`
answers "Not claimable yet — Ns remaining" and sends nothing. Released,
cancelled (refunded) and unfunded commissions are reported, not claimed.

## Disclosure

Links from Polliny are affiliate links: you may earn a commission when a buyer
purchases through them. `search_products` includes the disclosure
"Affiliate link: the recommender may earn a commission." on every result. Show
it to the buyer whenever you recommend a product or share a link.

## Security

The keypair file stays on your machine. Tool outputs only ever show the wallet's
public key; the secret key is never printed or sent anywhere. Transactions are
signed locally and sent to the RPC you configure.
