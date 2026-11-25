/** Latest stable quarterly Admin API version (checked on shopify.dev, 2026-11-26). */
export const API_VERSION = "2026-10";

const SHOP_DOMAIN_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

/**
 * Normalize user input to a bare `<name>.myshopify.com` host:
 * lowercase, strip protocol and trailing slash. Anything else is rejected.
 */
export function normalizeShopDomain(input: string): string {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  if (!SHOP_DOMAIN_RE.test(cleaned)) {
    throw new Error(
      `Invalid shop domain "${input}": expected <name>.myshopify.com`,
    );
  }
  return cleaned;
}

type GraphqlResponse<T> = {
  data?: T;
  errors?: { message: string }[] | string;
};

/** Shopify Admin GraphQL call. Throws on non-2xx and on a GraphQL `errors` payload. */
export async function shopifyGraphql<T>(
  shopDomain: string,
  token: string,
  query: string,
  variables?: object,
): Promise<T> {
  const res = await fetch(
    `https://${shopDomain}/admin/api/${API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token,
      },
      body: JSON.stringify({ query, variables }),
    },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `Shopify GraphQL HTTP ${res.status} for ${shopDomain}: ${text.slice(0, 200)}`,
    );
  }
  const json = (await res.json()) as GraphqlResponse<T>;
  if (json.errors && (!Array.isArray(json.errors) || json.errors.length > 0)) {
    const msg = Array.isArray(json.errors)
      ? json.errors.map((e) => e.message).join("; ")
      : String(json.errors);
    throw new Error(`Shopify GraphQL error: ${msg}`);
  }
  if (json.data === undefined) {
    throw new Error("Shopify GraphQL response had no data");
  }
  return json.data;
}

export type UserError = { field?: string[] | null; message: string };

/** Throw if a mutation returned userErrors. */
export function assertNoUserErrors(
  op: string,
  userErrors: UserError[] | undefined,
): void {
  if (userErrors && userErrors.length > 0) {
    throw new Error(
      `${op} failed: ${userErrors.map((e) => e.message).join("; ")}`,
    );
  }
}
