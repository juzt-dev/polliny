import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "./db";

describe("getDb", () => {
  const saved = {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_KEY,
  };

  beforeEach(() => {
    resetDbForTests();
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_KEY;
  });

  afterEach(() => {
    resetDbForTests();
    if (saved.url === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = saved.url;
    if (saved.key === undefined) delete process.env.SUPABASE_SERVICE_KEY;
    else process.env.SUPABASE_SERVICE_KEY = saved.key;
  });

  it("throws a clear error naming both vars when env is missing", () => {
    expect(() => getDb()).toThrow(
      "Missing required environment variable(s): SUPABASE_URL, SUPABASE_SERVICE_KEY",
    );
  });

  it("names only the var that is missing", () => {
    process.env.SUPABASE_URL = "http://127.0.0.1:55421";
    expect(() => getDb()).toThrow(/SUPABASE_SERVICE_KEY$/);
  });

  it("returns a memoized client when env is set", () => {
    process.env.SUPABASE_URL = "http://127.0.0.1:55421";
    process.env.SUPABASE_SERVICE_KEY = "test-service-key";
    const a = getDb();
    expect(getDb()).toBe(a);
  });
});
