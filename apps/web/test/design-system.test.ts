import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("design system tokens", () => {
  const tokens = read("styles/tokens.css");
  it.each([
    ["--canvas", "#111111"], ["--surface", "#191919"], ["--shot-ground", "#141414"],
    ["--ink", "#f5f5f5"], ["--ink-muted", "#ffffff8e"], ["--hairline", "#fcfcfc11"],
    ["--fill-subtle", "#fcfcfc09"], ["--secondary-fill", "#ffffff14"],
    ["--secondary-fill-hover", "#ffffff24"], ["--pollen", "#f5b83d"],
    ["--pollen-soft", "#f5b83d38"], ["--pollen-text", "#f5b83d"], ["--on-pollen", "#000000"],
    ["--positive", "#3dd68c"], ["--negative", "#e5484d"],
  ])("defines %s as %s on :root", (name, value) => {
    expect(tokens).toMatch(new RegExp(`:root[^}]*${name}:\\s*${value};`, "s"));
  });

  it("legacy globals no longer define the shared token names", () => {
    const legacy = read("app/globals.css");
    for (const name of ["--ink", "--surface", "--pollen", "--line", "--muted", "--ground"]) {
      expect(legacy).not.toMatch(new RegExp(`\\s${name}:`));
    }
  });

  it("layout loads legacy first, then tokens, base, components", () => {
    const layout = read("app/layout.tsx");
    const order = ["./globals.css", "@/styles/tokens.css", "@/styles/base.css", "@/styles/components.css"]
      .map((s) => layout.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});
