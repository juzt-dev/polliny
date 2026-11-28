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
    ["--positive", "#3dd68c"], ["--negative", "#ef5b5f"],
    ["--gutter", "80px"], ["--section-space", "96px"], ["--content-max", "1440px"],
  ])("defines %s as %s on :root", (name, value) => {
    expect(tokens).toMatch(new RegExp(`:root[^}]*${name}:\\s*${value};`, "s"));
  });

  it("the legacy stylesheet is gone", () => {
    expect(existsSync(new URL("../app/globals.css", import.meta.url))).toBe(false);
  });

  it("layout imports only tokens, base, components, in that order", () => {
    const layout = read("app/layout.tsx");
    const imports = [...layout.matchAll(/^import\s+"([^"]+\.css)";$/gm)].map((m) => m[1]);
    expect(imports).toEqual(["@/styles/tokens.css", "@/styles/base.css", "@/styles/components.css"]);
  });

  it("layout drops the legacy fonts and puts pl on body", () => {
    const layout = read("app/layout.tsx");
    expect(layout).not.toMatch(/Bricolage_Grotesque|Public_Sans/);
    expect(layout).toMatch(/<body className="pl">/);
  });
});

describe("design system class coverage", () => {
  const tsx = [
    ...files("app", (n) => n.endsWith(".tsx")),
    ...files("components", (n) => n.endsWith(".tsx")),
  ];
  const cssFiles = [
    ...files("styles", (n) => n.endsWith(".css")),
    "app/(landing)/landing.css",
    "app/research/research.css",
    "app/research/console.css",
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
          if (/^(pl-|t-|cv-)[a-z0-9_-]+$/.test(token) && !used.has(token)) used.set(token, file);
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

  it("uses no legacy class names", () => {
    const legacy = new Set([
      "wrap", "btn", "btn-quiet", "btn-small", "btn-pollen", "panel", "lede", "field", "form",
      "form-row", "suffix-input", "notice", "notice-ok", "notice-error", "notice-pending", "stats",
      "stat", "rows", "rows-head", "row", "badge", "vault", "topbar", "brand", "dash-nav",
      "dash-main", "gate", "small", "checklist", "check", "check-done", "product-row",
      "product-rows", "toggle", "hint", "balances", "empty", "ready", "hold-bar", "figure-label",
      "figure-value",
    ]);
    const found: string[] = [];
    for (const file of tsx) {
      for (const match of read(file).matchAll(literal)) {
        for (const token of match[2].split(/\s+/)) {
          if (legacy.has(token)) found.push(`${token} (${file})`);
        }
      }
    }
    expect(found).toEqual([]);
  });

  it("the console stylesheet reads colours from tokens only", () => {
    const hex = read("app/research/console.css").match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    expect(hex).toEqual([]);
  });

  it("defines every pl-*, t-* and cv-* class used in markup", () => {
    const missing = [...usedTokens()]
      .filter(([token]) => !new RegExp(`\\.${token}(?![\\w-])`).test(css))
      .map(([token, file]) => `${token} (${file})`);
    expect(missing).toEqual([]);
  });
});
