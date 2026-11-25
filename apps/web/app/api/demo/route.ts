import { connection } from "next/server";
import { internalError } from "@/lib/http";
import { loadDemoView } from "@/lib/shopView";

/**
 * `GET /api/demo` → the public view of the demo shop (`DEMO_SHOP_AUTHORITY`):
 * live vault balances, reputation, active products and commissions. /demo
 * polls it every 5 s.
 */
export async function GET(): Promise<Response> {
  await connection();
  try {
    return Response.json(await loadDemoView(), { headers: { "cache-control": "no-store" } });
  } catch (err) {
    return internalError("demo", err);
  }
}
