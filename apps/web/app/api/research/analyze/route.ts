import { parseWallet } from "@/lib/chain";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { programTarget } from "@/lib/research/programs";
import { MAX_COHORT, MAX_SCAN_LIMIT, analyzeCohort, checkTargetPrograms } from "@/lib/research/service";
import { noStore } from "@/lib/research/routes";
import { requireSponsorSession } from "@/lib/session";

/**
 * `POST /api/research/analyze { programIds, programLabel?, wallets, inactivityDays, scanLimit? }`
 * → Snapshot: deterministic inactivity metrics of a sponsor-supplied wallet
 * cohort against the target programs, read from the analytics network.
 * `programLabel` names the programs for participants; presets have a default.
 */
export async function POST(request: Request): Promise<Response> {
  const auth = requireSponsorSession(request);
  if (auth instanceof Response) return auth;
  const body = await readJsonObject(request);
  if (!body) return jsonError(400, "body must be a JSON object");

  const target = programTarget(body.programIds, body.programLabel);
  if ("error" in target) return jsonError(400, target.error);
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
    const notProgram = await checkTargetPrograms(target.programIds);
    if (notProgram) return jsonError(400, notProgram);
    const snapshot = await analyzeCohort({
      sponsor: auth.sponsor,
      programIds: target.programIds,
      programLabel: target.programLabel,
      wallets: parsed.map((p) => p!),
      inactivityDays,
      scanLimit,
    });
    return Response.json(snapshot, { headers: noStore });
  } catch (err) {
    return internalError("research/analyze", err);
  }
}
