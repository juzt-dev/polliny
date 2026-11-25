import { randomBytes } from "node:crypto";
import { createNonce } from "@/lib/agentStore";
import { parseWallet } from "@/lib/chain";
import { internalError, jsonError } from "@/lib/http";
import { NONCE_TTL_MS, registrationMessage } from "@/lib/registration";

/** `GET /api/agents/nonce?wallet=` → a 5-minute nonce and the message to sign. */
export async function GET(request: Request): Promise<Response> {
  const wallet = parseWallet(new URL(request.url).searchParams.get("wallet"));
  if (!wallet) return jsonError(400, "invalid wallet");

  const nonce = randomBytes(16).toString("hex");
  try {
    await createNonce(wallet.toBase58(), nonce, new Date(Date.now() + NONCE_TTL_MS));
  } catch (err) {
    return internalError("agents/nonce", err);
  }
  return Response.json(
    { nonce, message: registrationMessage(nonce) },
    { headers: { "cache-control": "no-store" } },
  );
}
