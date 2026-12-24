import { spawn } from "node:child_process";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";

const SERVER = path.join(__dirname, "server.mjs");
const TEST_ENV = { CUTFLOW_TEST_PORTS: "48201,48202,48203,48204,48205" };
const cleanups: Array<() => unknown> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Starts a real server process and returns its MCP client and editor port. */
async function startServer() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER],
    env: TEST_ENV,
    stderr: "pipe",
  });
  const port = new Promise<number>((resolve) => {
    transport.stderr!.on("data", (chunk) => {
      const match = /waiting for CutFlow on 127\.0\.0\.1:(\d+)/.exec(String(chunk));
      if (match) resolve(Number(match[1]));
    });
  });
  const client = new Client({ name: "test", version: "0" });
  await client.connect(transport);
  cleanups.push(() => client.close());
  return { client, port: await port };
}

/** Connects a stand-in for the CutFlow tab. */
function openEditor(port: number, origin: string, answer?: (method: string) => object) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`, { origin });
  cleanups.push(() => socket.terminate());
  socket.on("message", (data) => {
    const { id, method } = JSON.parse(String(data));
    if (answer) socket.send(JSON.stringify({ id, ...answer(method) }));
  });
  return new Promise<WebSocket>((resolve, reject) => {
    socket.on("open", () => resolve(socket));
    socket.on("error", reject);
  });
}

const textOf = (result: unknown) =>
  (result as { content: Array<{ text: string }> }).content[0].text;

describe("cutflow-mcp server", () => {
  it("tells the AI what to do when no editor is connected", async () => {
    const { client } = await startServer();
    const result = await client.callTool({ name: "get_project", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Connect AI");
  });

  it("passes requests to the editor and rejects invalid edits before that", async () => {
    const { client, port } = await startServer();
    const seen: string[] = [];
    await openEditor(port, "http://localhost:3000", (method) => {
      seen.push(method);
      if (method === "view_frame") {
        return { result: { data: "aGk=", mimeType: "image/jpeg", time: 1 } };
      }
      return method === "get_project" ? { result: { name: "Demo" } } : { error: "nope" };
    });

    expect(textOf(await client.callTool({ name: "get_project", arguments: {} }))).toContain("Demo");
    const frame = await client.callTool({ name: "view_frame", arguments: { time: 1 } });
    expect(frame.content).toMatchObject([{ type: "image", mimeType: "image/jpeg" }, {}]);
    const failed = await client.callTool({ name: "undo_last_edit", arguments: {} });
    expect(failed.isError).toBe(true);

    const invalid = await client.callTool({
      name: "edit_timeline",
      arguments: { edits: [{ action: "delete_everything" }] },
    });
    expect(invalid.isError).toBe(true);
    expect(seen).toEqual(["get_project", "view_frame", "undo_last_edit"]);
  });

  it("refuses connections from other websites", async () => {
    const { port } = await startServer();
    await expect(openEditor(port, "https://evil.example")).rejects.toThrow("401");
    await expect(openEditor(port, "http://localhost.evil.example")).rejects.toThrow("401");
  });

  it("uses another port when one is taken, and the most recently used tab", async () => {
    const [a, b] = [await startServer(), await startServer()];
    expect(b.port).not.toBe(a.port);

    const first = await openEditor(a.port, "http://localhost:3000", () => ({ result: "first" }));
    await openEditor(a.port, "http://localhost:3000", () => ({ result: "second" }));
    const ask = async () => textOf(await a.client.callTool({ name: "get_project", arguments: {} }));
    expect(await ask()).toBe('"second"');
    first.send(JSON.stringify({ type: "focus" }));
    await expect.poll(ask).toBe('"first"');
  });

  it("exits when the AI app goes away", async () => {
    const child = spawn(process.execPath, [SERVER], {
      env: { ...process.env, ...TEST_ENV },
      stdio: ["pipe", "ignore", "pipe"],
    });
    cleanups.push(() => child.kill());
    await new Promise((resolve) => child.stderr.once("data", resolve));
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.stdin.end();
    expect(await exited).toBe(0);
  });
});
