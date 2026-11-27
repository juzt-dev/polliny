import { internalError, jsonError, readJsonObject } from "@/lib/http";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  checkLogin,
  readCookie,
  sessionCookie,
  signSession,
  verifySession,
} from "@/lib/session";

/**
 * `POST /api/research/session { sponsor, message, signature }` opens a 12 h
 * sponsor session. `message` is "Polliny sponsor sign-in: {wallet}:{issuedAtUnix}"
 * (at most 5 minutes old) and `signature` its base58 ed25519 signature.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "body must be a JSON object");
  const login = checkLogin({
    sponsor: body.sponsor,
    message: body.message,
    signature: body.signature,
  });
  if (!login.ok) return jsonError(401, login.error);

  try {
    const token = signSession(login.sponsor, Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS);
    return Response.json(
      { sponsor: login.sponsor },
      { headers: { "set-cookie": sessionCookie(token), "cache-control": "no-store" } },
    );
  } catch (err) {
    return internalError("research/session", err);
  }
}

/** `GET /api/research/session` → `{ sponsor }` of the current session, or `{ sponsor: null }`. */
export async function GET(request: Request): Promise<Response> {
  try {
    const sponsor = verifySession(readCookie(request, SESSION_COOKIE));
    return Response.json({ sponsor }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return internalError("research/session", err);
  }
}

/** `DELETE /api/research/session` signs out. */
export async function DELETE(): Promise<Response> {
  return Response.json({ ok: true }, { headers: { "set-cookie": sessionCookie(null) } });
}
