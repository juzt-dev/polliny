# Polliny — Design (Solana hackathon entry)

Date: 2026-11-26 · Status: approved by owner · Name: Polliny · Domain: polliny.xyz

## 1. Intent

An onchain affiliate network on Solana that connects **small online shops** with **AI agents**.
Agents recommend shop products to their users; when a recommended product sells, the agent's
commission is locked onchain in USDC and released to the agent's wallet automatically after a
hold window. Refunds and cancellations inside the window send the money back to the shop.

**Why this exists.** The owner runs print-on-demand (POD) shops and finds paid ads and marketing
the most expensive part of running them. Meanwhile many developers (and non-developers) are
building AI agents with no simple way to earn from product recommendations. Existing
"affiliate for agents" products (ChatAds, Feedico, affiliate.com, AgentLinks) wrap legacy
affiliate networks, pay in fiat on monthly cycles with payout thresholds, take 20–35%, and do not
serve small independent shops.

**Why now / success.** Goal is to place in the Dev3pack Global Hackathon. Success = a working
end-to-end demo on devnet with real Shopify orders, a clear answer to "why blockchain", and a
pitch judges remember. Business viability matters only as a credible story.

**Why blockchain (the pitch answer).** The payees are software, anywhere in the world, and nobody
knows anybody:
1. Paying thousands of anonymous agents $0.30 commissions: banks/PayPal need KYC'd accounts,
   fixed fees exceed the commission, payouts are monthly with thresholds. USDC on Solana needs
   only a wallet, costs < $0.001, and is instant. An agent can create its own wallet in code.
2. No trust needed in the shop **or the platform**: commission funds sit in a program-owned vault;
   lock / hold / release / refund rules execute in code. Nobody, including the platform, can
   withhold a released commission.
3. Earn-and-spend loop: the agent spends its USDC earnings on its own API costs via x402.
4. Bonus: shop reputation (refund rate, payout record) is public and tamper-proof; agents filter by it.

Known weakness (state it openly): whether an order really happened comes from Shopify data relayed
by the platform backend (a trusted attestor). The chain does not verify the sale itself. Future:
multiple attestors.

## 2. Users

- **Shop** (supply): an independent seller on Shopify. First and demo shop = the owner's POD
  catalog on a Shopify development store.
- **Agent developer** (demand): anyone running an AI agent (Telegram bot, custom GPT, MCP-capable
  assistant, Solana Agent Kit / ElizaOS agent). Joins with a wallet only.
- **End user**: talks to the agent, clicks a link, buys on the shop's normal Shopify checkout.

## 3. Goals, non-goals, anti-goals

**Goals (demo scope)**
- Anchor program: shop vault, agent registry, per-order commission lock, cancel/partial refund,
  permissionless release after hold window, 2% platform fee.
- Shopify app: product sync, order/refund webhooks, per-agent attribution.
- AI enrichment of product data + search API with quality-based ranking.
- Agent interface: an MCP server published as an npm package that runs locally next to the agent
  and holds the agent's keypair (so it can sign registration, release and x402 payments).
- Shop dashboard: connect Shopify, pick products, set commission %, deposit/withdraw USDC, see
  commissions and reputation.
- Demo agent: **any MCP client (Claude Desktop) with one config entry** — no custom bot. This is
  also the proof of the "joins in one line" claim. Closing scene (stretch): the agent pays for one
  of its own API calls via x402 from its earnings.

**Non-goals (mention in pitch only, do not build)**
- Agent-initiated checkout (agent buys on the user's behalf).
- Human creators / influencers as affiliates.
- 10% reserve + debt offset against future commissions for late chargebacks (pitch slide only;
  demo uses "after the hold window the shop absorbs late refunds").
- AI that recruits agents/creators.
- WooCommerce, Etsy, CSV feeds. Mainnet. Token. Audits. Separate SDK. Telegram bot.

**Anti-goals (failure even if it works)**
- Ranking driven by commission size so agents push bad products.
- Blockchain used where it adds nothing (product data, search, analytics stay offchain).
- A demo that needs hand-waving at the money moment; every transfer must show on Solana Explorer.
- Platform custody of funds outside the program.

## 4. Constraints

- Solana **devnet**, Circle devnet USDC.
- Local toolchain already installed: solana-cli 4.1.2, anchor-cli 1.2.2, Rust 1.100, Node 22,
  pnpm, bun.
- Shopify development store (free) with a custom app; no App Store review needed.
- **Hackathon: Dev3pack Global Hackathon** (Solana university hackathon), 27–29 Nov 2026, hard
  deadline Sunday 29 Nov (exact UTC hour in the participant dashboard). **Solo builder, building
  almost entirely with AI coding agents.** Available build time ≈ 3.5 days (26 Nov evening → 29 Nov).
- Owner has Next.js, Supabase and Railway experience; prefer those.

### 4.1 Hackathon rules that shape the build (from hack.dev3pack.xyz/faq)

- Must ship on Solana; devnet program addresses are accepted.
- **Open source is mandatory** (public repo).
- Prior code is allowed if Solana-related; README must state what was built before vs during.
- AI-generated code is allowed; the owner must understand, demo and explain it.
- Submission: name, one-liner, program address, description, images, **demo video < 3 min
  (strict, real product demo, not slides)**, repo link, **live link**.
- Judging: Product + Technical rubrics; top 100 get code inspection, **founder-market fit**, and
  **live demo verification**. Signals: eligibility, product clarity, real-world impact, demo
  quality, deployment, repo quality, Solana/SDK depth.
- Consequences: a deployed, publicly usable live link is required (judges will click it); the
  README and repo quality are scored; the POD-seller story is the founder-market-fit answer.

## 5. Approaches considered

| Approach | Why not picked |
|---|---|
| Guardrail wallet for AI agents (onchain spend limits) | Crowded: SpendGuard, MandateKey, Loyal (Squads), Crossmint, Privy |
| Agents buy POD merch via x402 | Exists: StableMerch, x402swag |
| Onchain escrow affiliate for **human creators** | Works without blockchain (TikTok Shop, Shopify Collabs); weak "why crypto" |
| Payments infra for agents to pay their costs | Owned by Solana Foundation + Google (Pay.sh), Coinbase x402, PayAI, Ramp |
| Affiliate network for AI-tool/SaaS (AgentLinks-like) | Crowded, SaaS pays fine via PartnerStack, no founder fit |
| Prediction markets | Crowded, oracle/liquidity hard to demo, legal issues in VN, no founder fit |
| **Onchain affiliate network: AI agents × small shops (picked)** | Gap: no onchain, direct-to-small-shop, instant-USDC version found; strong founder fit; uses x402 as a component for the spend side |

## 6. Design

### 6.1 System overview

```
 Shopify store ──(custom app: products, orders, refunds webhooks)──► Backend (API + workers, DB)
                                                                        │  attestor key signs
 Shop dashboard (web, Phantom) ──deposit/withdraw/config──► Anchor program ◄──lock/cancel txs
                                                                        ▲
 Agent (Claude Desktop + Polliny MCP) ──► Backend search + links   release (anyone) → agent wallet
        └─ recommends ──► end user buys on Shopify            agent pays x402 API (stretch)
```

### 6.2 Onchain program (Anchor)

Accounts (PDAs):
- `Config`: admin, `attestor` pubkey (backend signer), `fee_bps` (=200), treasury token account,
  USDC mint.
- `Shop`: authority (shop wallet), vault token account (program-owned), `commission_bps`,
  `hold_seconds`, `free_balance` vs `locked_balance`, reputation counters
  (`orders_locked`, `orders_cancelled`, `orders_unfunded`, `amount_released`).
- `Agent`: wallet, created_at, counters (`orders`, `amount_earned`).
- `Commission`: shop, agent, `order_ref` (hash of Shopify shop domain + order id), `amount`,
  `fee`, `status` (Locked | Cancelled | Released), `unlock_ts`.

Instructions:
- `init_config` (admin).
- `create_shop`, `deposit`, `withdraw` (shop authority; only from `free_balance`, never locked).
- `register_agent` (signer = agent wallet; permissionless, no approval).
- `lock_commission(order_ref, agent, amount)` (attestor only): moves `amount` from free to locked,
  creates `Commission` with `unlock_ts = now + hold_seconds`. If free balance is insufficient,
  record the order as unfunded on the shop's reputation counter and create no commission.
- `cancel_commission(order_ref, refund_amount)` (attestor only, while Locked): full cancel returns
  all to free balance; partial refund reduces the commission proportionally.
- `release(order_ref)` (**anyone** can call after `unlock_ts`): pays `amount − fee` to the agent's
  USDC account and `fee` to treasury. The agent or a backend crank calls it.

Commission amount = order subtotal (after discounts, before tax/shipping) × `commission_bps`,
computed by the backend at lock time.

### 6.3 Attribution (Shopify)

- Each (agent, shop) pair gets a **unique discount code** created via the Shopify Admin API
  (small discount, e.g. 5%, set by the shop) — attribution survives cookie loss because the code
  arrives in the order payload.
- Agent links go through a platform redirect `https://go.polliny.xyz/r/<token>` that counts the
  click and forwards to `https://<shop>/discount/<CODE>?redirect=/products/<handle>` so the code
  is auto-applied.
- Rules: one order → at most one agent; code match wins over any other signal.
- Webhooks (HMAC-verified): order paid → `lock_commission`; order cancelled → full cancel;
  refund created → partial/full cancel. After `unlock_ts`, late refunds are absorbed by the shop.

### 6.4 Catalog sync, AI enrichment, search

- On connect, import products (title, description, images, variants, price, availability);
  product webhooks keep it in sync. Shop selects which products/collections participate.
- Enrichment: an LLM with vision reads title + design image and adds tags (theme, audience,
  occasion, style) and a short neutral description; store an embedding.
- `search_products(query, filters)` returns ranked results. Ranking: relevance first, then real
  conversion rate, shop reputation (onchain counters mirrored in DB), then commission %.
- Filters an agent/dev can set: niche/tags, min commission %, max shop refund rate, price range,
  ship-to country.
- Every result carries an affiliate-disclosure string agents should show.

### 6.5 Agent interfaces

- **MCP server** (npm package, stdio, run with `npx` from the MCP client config, given a path to
  the agent's keypair). Tools: `register` (signs a backend nonce to prove wallet ownership, then
  sends `register_agent`), `search_products(query, filters)`, `get_link(product_id)`,
  `get_earnings`, `claim(order_ref)` (calls `release` for any unlocked commission).
- The MCP server talks to the public backend HTTP API; the same API is documented in the README
  for agents that do not use MCP. No separate SDK.
- Solana Agent Kit / ElizaOS plugins: pitch only.

### 6.6 Shop dashboard (web)

Connect Shopify → choose products → set commission % and buyer discount % → connect Phantom and
deposit devnet USDC → see live commissions (Locked/Cancelled/Released with Explorer links),
reputation stats, withdraw free balance.

### 6.7 Demo agent

Claude Desktop (or any MCP client) with the Polliny MCP server added in one config entry and a
devnet keypair. Stretch: after earning, it calls one x402-paid endpoint (a public devnet x402
service, or a tiny one we host) and pays from its USDC balance.

### 6.8 Business model (pitch)

2% fee on every released commission, enforced in the program. Later: paid tier for agent
analytics. No yield on escrowed funds.

## 7. Demo script (< 3 minutes, pre-recorded)

1. Shop connects its Shopify dev store, picks POD products, sets 15% commission, deposits 20 USDC.
2. An agent (Claude Desktop) gets the Polliny MCP server added in one config entry and
   registers with its wallet in one call — no approval.
3. User asks the agent for "a gift for a friend who loves cats, under $30"; it recommends a shirt
   with its link.
4. User buys on Shopify (test payment). Commission is locked onchain — shown on Explorer.
5. Second order is cancelled right after payment → its commission returns to the shop's free
   balance.
6. Hold window (2 minutes for the demo shop) passes → the agent claims → USDC lands in the agent's
   wallet, 2% to treasury.
7. Closing (stretch): the agent pays for its own API call via x402 with that USDC.

## 8. Left to the builder

Web framework and hosting (default suggestion: Next.js + Supabase Postgres with pgvector, deploy on
Railway/Vercel), LLM and embedding providers, exact account sizes and seeds, crank design for
`release`, test strategy, MCP transport details, redirect hosting, UI design.

## 9. Schedule and cut order (3.5 days, solo + AI)

| When (VN time) | Target |
|---|---|
| 26 Nov evening | Repo, Anchor program with tests for vault / lock / cancel / release / fee |
| 27 Nov | Program on devnet; backend + DB; Shopify dev store connected; order webhook → lock tx |
| 28 Nov | MCP server; shop dashboard; full flow end to end; deploy live link |
| 29 Nov morning | README (before vs during), demo video < 3 min, submit **well before** the UTC deadline |

Already cut for this deadline: SDK, Telegram bot, second shop, Solana Agent Kit plugins.
Cut next, in order, if behind: 1. partial refunds (full cancel only); 2. AI enrichment (plain
text search over titles/tags); 3. x402 closing scene; 4. Shopify app → a minimal built-in demo
storefront that emits the same order events (last resort: weakens real-world impact).
Never cut: onchain vault + lock + cancel + release, a working MCP agent, the live link, the video.

## 10. Calls made by the design author (owner may override)

- **USDC:** use Circle's devnet USDC mint (faucet), not a mock mint, so public x402 devnet
  services work and Explorer shows the real devnet USDC. Scale demo amounts down to what the
  faucet allows.
- **Release vs cancel race in the demo:** no automatic crank during the demo. `release` stays
  permissionless onchain, but in the demo the agent (or a dashboard button) calls it explicitly
  after the hold window. Demo hold window = 2 minutes, and order 2 is cancelled right after it is
  paid, well inside the window.
- **Number of shops:** one real Shopify dev store with the owner's POD catalog. Reputation
  ranking is shown with that single shop's onchain counters; multi-shop ranking is pitch only.
- **Demo format:** pre-recorded video (< 3 min) plus a live link judges can use; the live link
  must work without the owner present (devnet faucet note + a pre-funded demo shop).

## 11. Open questions

- Owner should confirm they meet the eligibility rule (university student) and the exact UTC
  deadline in the participant dashboard.
