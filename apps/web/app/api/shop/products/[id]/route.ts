import { internalError, jsonError, readJsonObject } from "@/lib/http";
import { requireShopSession } from "@/lib/session";
import { setProductActive } from "@/lib/shopStore";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `PATCH /api/shop/products/{id} { active }` — only for the signed-in wallet's own products. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = requireShopSession(request);
  if (session instanceof Response) return session;

  const { id } = await params;
  if (!UUID.test(id)) return jsonError(400, "invalid product id");
  const body = await readJsonObject(request);
  if (!body || typeof body.active !== "boolean") {
    return jsonError(400, "body must be { active: boolean }");
  }

  try {
    const result = await setProductActive(id, session.authority, body.active);
    if (result === "not_found") return jsonError(404, "product not found");
    if (result === "forbidden") return jsonError(403, "this product belongs to another shop");
    return Response.json({ id, active: body.active });
  } catch (err) {
    return internalError("shop/products", err);
  }
}
