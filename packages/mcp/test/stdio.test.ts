import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@solana/web3.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { routeConsoleToStderr } from "../src/stdio";

const PKG = fileURLToPath(new URL("..", import.meta.url));

describe("routeConsoleToStderr", () => {
  it("sends log, info, debug and dir to console.error", () => {
    const error = vi.fn();
    const target = { error } as unknown as Console;
    routeConsoleToStderr(target);
    target.log("a", 1);
    target.info("b");
    target.debug("c");
    target.dir({ d: 1 });
    expect(error.mock.calls).toEqual([["a", 1], ["b"], ["c"], [{ d: 1 }]]);
  });
});

/**
 * Runs the built server (`dist/index.js`) with a preload that calls
 * `console.log` after startup, as web3.js does when a socket close fails.
 */
describe("polliny-mcp process", () => {
  let keypairPath: string;

  beforeAll(() => {
    execFileSync(join(PKG, "node_modules/.bin/tsup"), { cwd: PKG, stdio: "ignore" });
    const dir = mkdtempSync(join(tmpdir(), "polliny-mcp-test-"));
    keypairPath = join(dir, "agent.json");
    writeFileSync(keypairPath, JSON.stringify(Array.from(Keypair.generate().secretKey)));
  }, 120_000);

  it("writes only JSON-RPC to stdout and never prints the RPC key", async () => {
    const noise = `data:text/javascript,setTimeout(()=>console.log("NOISE-ON-STDOUT"),300)`;
    const child = spawn(
      process.execPath,
      [
        "--import",
        noise,
        join(PKG, "dist/index.js"),
        "--keypair",
        keypairPath,
        "--api",
        "http://127.0.0.1:9",
        "--rpc",
        "https://devnet.helius-rpc.com/?api-key=SECRET-KEY-123",
      ],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    const exited = new Promise<void>((resolve) => child.on("exit", () => resolve()));

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
      })}\n`,
    );
    await vi.waitFor(() => expect(stderr).toContain("NOISE-ON-STDOUT"), { timeout: 10_000, interval: 50 });
    child.kill();
    await exited;

    const lines = stdout.split("\n").filter((l) => l.trim() !== "");
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
    expect(JSON.parse(lines[0]!)).toMatchObject({ jsonrpc: "2.0", id: 1 });
    expect(stdout).not.toContain("NOISE");
    expect(stderr).toContain("rpc devnet.helius-rpc.com");
    expect(stdout + stderr).not.toContain("SECRET-KEY-123");
  }, 30_000);
});
