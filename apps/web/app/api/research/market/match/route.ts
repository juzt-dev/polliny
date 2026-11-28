import { PublicKey } from "@solana/web3.js";
import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { scanWalletPrograms } from "@/lib/research/analytics";
import type { MarketMatch } from "@/lib/research/contract";
import { scanPlan, scoreMarket } from "@/lib/research/market";
import { loadDemoForMatch, loadMarket } from "@/lib/research/marketData";
import { allow } from "@/lib/research/rateLimit";
import { noStore } from "@/lib/research/routes";
import { analyticsSource } from "@/lib/research/service";

function parseWallet(value: unknown): PublicKey | null {
  if (typeof value !== "string") return null;
  try {
    return new PublicKey(value.trim());
  } catch {
    return null;
  }
}

/**
 * `POST /api/research/market/match` `{ wallet }` → MarketMatch: one history scan
 * scored against every market study (plus the demo study). Public, so limited to
 * 5 checks per requester IP every 10 minutes; the submitted wallet is not authenticated.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const wallet = parseWallet((await readJsonObject(request))?.wallet);
    if (!wallet) return jsonError(400, "invalid wallet");

    const forwarded = process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : "x-forwarded-for";
    const ip = request.headers.get(forwarded)?.split(",")[0]?.trim() || "unknown";
    const now = Date.now();
    if (!allow(`ip:${ip}`, now)) {
      return jsonError(429, "Too many checks. Try again in a few minutes.");
    }

    const { campaigns } = await loadMarket(now);
    const demo = await loadDemoForMatch(now, campaigns);
    const studies = demo ? [...campaigns, demo] : campaigns;
    const plan = scanPlan(studies);
    const scan = plan ? await scanWalletPrograms(analyticsSource().connection, wallet, { ...plan, now }) : null;
    const body: MarketMatch = scoreMarket(scan, studies, now);
    return Response.json(body, { headers: noStore });
  } catch (err) {
    return internalError("research/market", err);
  }
}
