import { consumeNonce, listNonces, upsertAgent } from "@/lib/agentStore";
import { agentAccountExists, parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { decodeBase58, verifyRegistration } from "@/lib/registration";

/**
 * `POST /api/agents/register { wallet, signature, registerTx, nonce? }`.
 * `signature` (base58) signs "Polliny registration: {nonce}" with the wallet;
 * without `nonce`, the wallet's pending nonces are tried. The agent must have
 * sent `register_agent` on chain first. Each nonce works once.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "body must be a JSON object");

  const wallet = parseWallet(body.wallet);
  if (!wallet) return jsonError(400, "invalid wallet");
  if (typeof body.signature !== "string") return jsonError(400, "missing signature");
  if (decodeBase58(body.registerTx)?.length !== 64) {
    return jsonError(400, "registerTx must be a base58 transaction signature");
  }
  if (body.nonce !== undefined && typeof body.nonce !== "string") {
    return jsonError(400, "nonce must be a string");
  }
  const walletStr = wallet.toBase58();
  const signature = body.signature;
  const registerTx = body.registerTx as string;

  try {
    const stored = await listNonces(walletStr);
    const candidates =
      body.nonce === undefined ? stored : stored.filter((n) => n.nonce === body.nonce);
    const now = Date.now();
    const live = candidates.filter((n) => new Date(n.expires_at).getTime() > now);
    if (live.length === 0) {
      return jsonError(
        401,
        candidates.length > 0 ? "nonce expired" : "unknown or already used nonce",
      );
    }
    const matched = live.find((n) => verifyRegistration(wallet, n.nonce, signature));
    if (!matched) return jsonError(401, "invalid signature");

    if (!(await agentAccountExists(walletStr))) {
      return jsonError(400, "agent not registered on chain");
    }
    if (!(await consumeNonce(walletStr, matched.nonce))) {
      return jsonError(401, "unknown or already used nonce");
    }
    await upsertAgent(walletStr, registerTx);
  } catch (err) {
    return internalError("agents/register", err);
  }
  return Response.json({ ok: true });
}
