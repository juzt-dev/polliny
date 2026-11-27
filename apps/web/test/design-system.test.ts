import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** Every file under `dir` (relative to apps/web) whose name passes `keep`. */
function files(dir: string, keep: (name: string) => boolean): string[] {
  return (readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }) as string[])
    .filter(keep)
    .map((name) => `${dir}/${name}`);
}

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

describe("design system class coverage", () => {
  const tsx = [
    ...files("app", (n) => n.endsWith(".tsx")),
    ...files("components", (n) => n.endsWith(".tsx")),
  ];
  const cssFiles = [
    ...files("styles", (n) => n.endsWith(".css")),
    "app/demo/landing.css",
    ...(existsSync(new URL("../app/dashboard/dashboard.css", import.meta.url))
      ? ["app/dashboard/dashboard.css"]
      : []),
  ];
  const css = cssFiles.map(read).join("\n");

  // className="..." | className={"..."} | className={`...`} (single quotes too).
  const literal = /className\s*=\s*\{?\s*(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;

  function usedTokens(): Map<string, string> {
    const used = new Map<string, string>();
    for (const file of tsx) {
      for (const match of read(file).matchAll(literal)) {
        for (const token of match[2].split(/\s+/)) {
          if (token.includes("${")) continue;
          if (/^(pl-|t-)[a-z0-9_-]+$/.test(token) && !used.has(token)) used.set(token, file);
        }
      }
    }
    return used;
  }

  it("finds the classes the landing uses", () => {
    const used = usedTokens();
    expect(tsx.length).toBeGreaterThan(0);
    expect(used.has("pl-btn")).toBe(true);
  });

  it("defines every pl-* and t-* class used in markup", () => {
    const missing = [...usedTokens()]
      .filter(([token]) => !new RegExp(`\\.${token}(?![\\w-])`).test(css))
      .map(([token, file]) => `${token} (${file})`);
    expect(missing).toEqual([]);
  });
});
