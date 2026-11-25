import { getLinkTarget, recordClick } from "@/lib/agentStore";
import { internalError } from "@/lib/http";
import { ensureAgentCode } from "@/lib/shopify/discounts";

const TOKEN = /^[0-9A-Za-z]{10}$/;

const notFound = () => new Response("link not found", { status: 404 });

/**
 * `GET /r/{token}`: record the click, then send the buyer to the product
 * through Shopify's discount URL so the agent's code is applied at checkout.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  if (!TOKEN.test(token)) return notFound();

  try {
    const target = await getLinkTarget(token);
    if (!target) return notFound();

    try {
      await recordClick(token);
    } catch (err) {
      // A lost click only skews conversion stats; still send the buyer on.
      console.error("[r] click not recorded", err);
    }

    // Created with the link, so this is a DB read in practice.
    const code = await ensureAgentCode(target.shop_id, target.agent_wallet);
    const path = target.handle ? `/products/${encodeURIComponent(target.handle)}` : "/";
    const location = `https://${target.shop_domain}/discount/${encodeURIComponent(code)}?redirect=${path}`;
    return new Response(null, {
      status: 302,
      headers: { location, "cache-control": "no-store" },
    });
  } catch (err) {
    return internalError("r", err);
  }
}
