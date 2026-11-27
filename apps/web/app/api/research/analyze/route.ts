import { parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { KNOWN_PROGRAMS } from "@/lib/research/contract";
import { MAX_COHORT, MAX_SCAN_LIMIT, analyzeCohort } from "@/lib/research/service";
import { noStore } from "@/lib/research/routes";
import { requireSponsorSession } from "@/lib/session";

/**
 * `POST /api/research/analyze { programIds, wallets, inactivityDays, scanLimit? }`
 * → Snapshot: deterministic inactivity metrics of a sponsor-supplied wallet
 * cohort against the target programs, read from the analytics network.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "body must be a JSON object");

  const programIds = Array.isArray(body.programIds) ? body.programIds : [];
  const known = programIds.map((id) => KNOWN_PROGRAMS.find((p) => p.id === id));
  if (known.length === 0 || known.length > 4 || known.some((p) => !p)) {
    return jsonError(400, "pick 1 to 4 supported programs");
  }
  const rawWallets = Array.isArray(body.wallets) ? body.wallets : [];
  const wallets = [...new Set(rawWallets.map((w) => (typeof w === "string" ? w.trim() : "")).filter(Boolean))];
  if (wallets.length === 0 || wallets.length > MAX_COHORT) {
    return jsonError(400, `provide 1 to ${MAX_COHORT} wallets`);
  }
  const parsed = wallets.map((w) => parseWallet(w));
  const bad = wallets.filter((_, i) => !parsed[i]);
  if (bad.length) return jsonError(400, `invalid wallet(s): ${bad.slice(0, 3).join(", ")}`);
  const inactivityDays = Number(body.inactivityDays);
  if (!Number.isInteger(inactivityDays) || inactivityDays < 1 || inactivityDays > 365) {
    return jsonError(400, "inactivityDays must be an integer in 1..365");
  }
  const scanLimit = body.scanLimit === undefined ? 50 : Number(body.scanLimit);
  if (!Number.isInteger(scanLimit) || scanLimit < 5 || scanLimit > MAX_SCAN_LIMIT) {
    return jsonError(400, `scanLimit must be an integer in 5..${MAX_SCAN_LIMIT}`);
  }

  try {
    const snapshot = await analyzeCohort({
      sponsor: auth.sponsor,
      programIds: programIds as string[],
      programLabel: known.map((p) => p!.label).join(" + "),
      wallets: parsed.map((p) => p!),
      inactivityDays,
      scanLimit,
    });
    return Response.json(snapshot, { headers: noStore });
  } catch (err) {
    return internalError("research/analyze", err);
  }
}
