import { internalError } from "@/lib/http";
import { buildPublicLedger } from "@/lib/research/ledger";
import { noStore } from "@/lib/research/routes";

/** `GET /api/research/ledger` → PublicLedger for the landing page (public, read-only). */
export async function GET(): Promise<Response> {
  try {
    return Response.json(await buildPublicLedger(), { headers: noStore });
  } catch (err) {
    return internalError("research/ledger", err);
  }
}
