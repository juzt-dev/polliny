import { afterEach, describe, expect, it, vi } from "vitest";
import { researchApi } from "@/lib/client/research";

const ok = () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });

describe("researchApi timeout", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gives reads and edits a deadline so a hung request cannot hold the draft's save queue", async () => {
    const fetch = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetch);
    await researchApi("PATCH", "/api/research/campaigns/x", { title: "t" });
    await researchApi("GET", "/api/research/campaigns");
    for (const [, init] of fetch.mock.calls as unknown as [string, RequestInit][]) {
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("leaves long POST actions (scans, drafting, chain transactions) without a deadline", async () => {
    const fetch = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetch);
    await researchApi("POST", "/api/research/campaigns/x/report");
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.signal).toBeUndefined();
  });

  it("says in plain words when the server did not answer in time", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }),
    );
    await expect(researchApi("PATCH", "/api/research/campaigns/x", {})).rejects.toThrow(
      "The server did not answer in time. Try again.",
    );
  });

  it("fails, not answers empty, when the deadline cuts off the body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
        },
      })),
    );
    await expect(researchApi("GET", "/api/research/campaigns")).rejects.toThrow("did not answer in time");
  });
});
