/** `{ error }` JSON response. */
export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/** The request's JSON object body, or null when it is not a JSON object. */
export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Log an unexpected failure and answer 500 without leaking details. */
export function internalError(label: string, err: unknown): Response {
  console.error(`[${label}]`, err);
  return jsonError(500, "internal error");
}
