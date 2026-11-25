import { type Options, defineConfig } from "tsup";

type Plugin = NonNullable<Options["esbuildPlugins"]>[number];

const ANCHOR = "@anchor-lang/core";
// Every name the bundle imports from Anchor; esbuild fails the build if one is missing.
const ANCHOR_EXPORTS = ["AnchorProvider", "BN", "BorshAccountsCoder", "Program", "utils"];

/**
 * `@anchor-lang/core` is CommonJS whose exports Node cannot detect, so a named
 * ESM import of it fails at startup. Route every import through a module that
 * takes the default export and re-exports the names.
 */
const anchorInterop: Plugin = {
  name: "anchor-cjs-interop",
  setup(build) {
    build.onResolve({ filter: /^@anchor-lang\/core$/ }, (args) =>
      args.namespace === "anchor-interop"
        ? { path: ANCHOR, external: true }
        : { path: ANCHOR, namespace: "anchor-interop" },
    );
    build.onLoad({ filter: /.*/, namespace: "anchor-interop" }, () => ({
      contents: `import anchor from "${ANCHOR}";\nexport const { ${ANCHOR_EXPORTS.join(", ")} } = anchor;\n`,
      loader: "js",
    }));
  },
};

// `@polliny/chain` is a private workspace package, so it is bundled in;
// everything under `dependencies` stays external and installs with the package.
// Anchor is listed in `noExternal` only so tsup's own externals step leaves it
// to `anchorInterop`, which still imports it from node_modules at runtime.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  noExternal: ["@polliny/chain", ANCHOR],
  esbuildPlugins: [anchorInterop],
  clean: true,
  sourcemap: false,
});
