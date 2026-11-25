import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import idl from "../src/idl/polliny.json";
import { PROGRAM_ID } from "../src";

const root = resolve(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("program id consistency", () => {
  it("IDL address equals declare_id! in lib.rs", () => {
    const declared = /declare_id!\("([^"]+)"\)/.exec(read("programs/polliny/src/lib.rs"))?.[1];
    expect(declared).toBeDefined();
    expect(idl.address).toBe(declared);
    expect(PROGRAM_ID.toBase58()).toBe(declared);
  });

  it("Anchor.toml [programs.localnet] and [programs.devnet] match the IDL address", () => {
    const toml = read("Anchor.toml");
    for (const cluster of ["localnet", "devnet"]) {
      const section = new RegExp(`\\[programs\\.${cluster}\\]\\s+polliny\\s*=\\s*"([^"]+)"`).exec(toml)?.[1];
      expect(section, `[programs.${cluster}]`).toBe(idl.address);
    }
  });
});
