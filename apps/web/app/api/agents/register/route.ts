import { consumeNonce, getNonce, upsertAgent } from "@/lib/agentStore";
import { agentAccountExists, parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { decodeBase58, verifyRegistration } from "@/lib/registration";

const MAX_NONCE_LENGTH = 64;

/**
 * `POST /api/agents/register { wallet, nonce, signature, registerTx }`.
 * `signature` (base58) signs "Polliny registration: {nonce}" with the wallet,
 * for a nonce from `GET /api/agents/nonce`. The agent must have sent
 * `register_agent` on chain first. Each nonce works once.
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
  const nonce = body.nonce;
  if (typeof nonce !== "string" || nonce.length === 0 || nonce.length > MAX_NONCE_LENGTH) {
    return jsonError(400, "missing nonce; request one from /api/agents/nonce");
  }
  const walletStr = wallet.toBase58();
  const signature = body.signature;
  const registerTx = body.registerTx as string;

  try {
    const stored = await getNonce(walletStr, nonce);
    if (!stored) return jsonError(401, "unknown or already used nonce");
    if (new Date(stored.expires_at).getTime() <= Date.now()) {
      return jsonError(401, "nonce expired");
    }
    if (!verifyRegistration(wallet, nonce, signature)) {
      return jsonError(401, "invalid signature");
    }

    if (!(await agentAccountExists(walletStr))) {
      return jsonError(400, "agent not registered on chain");
    }
    if (!(await consumeNonce(walletStr, nonce))) {
      return jsonError(401, "unknown or already used nonce");
    }
    await upsertAgent(walletStr, registerTx);
  } catch (err) {
    return internalError("agents/register", err);
  }
  return Response.json({ ok: true });
}
