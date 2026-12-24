#!/usr/bin/env node
/**
 * cutflow-mcp: lets an AI app (Claude Code, Claude Desktop, Cursor...) edit the
 * project that is open in the CutFlow browser tab.
 *
 *   AI app  <-- stdio (MCP) -->  this process  <-- WebSocket on 127.0.0.1 -->  CutFlow tab
 *
 * stdout carries the MCP protocol, so logs must go to stderr.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { WebSocketServer } from "ws";
import { z } from "zod";
import { editsShape, PORTS } from "./schema.mjs";

const log = (message) => console.error(`[cutflow-mcp] ${message}`);

const extraOrigins = (process.env.CUTFLOW_ORIGINS ?? "")
  .split(",").map((o) => o.trim()).filter(Boolean);

/**
 * Browsers let any website open a WebSocket to localhost, so the page's origin
 * is what keeps other sites from posing as the editor.
 */
function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (extraOrigins.includes(origin)) return true;
  try {
    return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

/** Connected CutFlow tabs; the one used last is at the end. */
let editors = [];
let nextRequestId = 1;
const pending = new Map();

function handleEditor(socket) {
  editors.push(socket);
  log(`editor connected (${editors.length} open)`);

  socket.on("message", (data) => {
    let message;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (message.type === "focus") {
      editors = [...editors.filter((s) => s !== socket), socket];
      return;
    }
    const request = pending.get(message.id);
    if (!request || request.socket !== socket) return;
    pending.delete(message.id);
    clearTimeout(request.timer);
    if (message.error) request.reject(new Error(message.error));
    else request.resolve(message.result);
  });

  socket.on("error", (error) => log(`editor connection error: ${error.message}`));
  socket.on("close", () => {
    editors = editors.filter((s) => s !== socket);
    for (const [id, request] of pending) {
      if (request.socket !== socket) continue;
      pending.delete(id);
      clearTimeout(request.timer);
      request.reject(new Error("The CutFlow tab was closed or disconnected before it finished."));
    }
    log(`editor disconnected (${editors.length} open)`);
  });
}

function listen(ports) {
  const [port, ...rest] = ports;
  const wss = new WebSocketServer({
    host: "127.0.0.1",
    port,
    maxPayload: 16 * 1024 * 1024,
    verifyClient: ({ origin }) => {
      const allowed = isAllowedOrigin(origin);
      if (!allowed) log(`refused connection from origin ${origin ?? "(none)"}`);
      return allowed;
    },
  });
  wss.on("listening", () => log(`waiting for CutFlow on 127.0.0.1:${port}`));
  wss.on("connection", handleEditor);
  wss.on("error", (error) => {
    if (error.code === "EADDRINUSE" && rest.length > 0) listen(rest);
    else log(`cannot listen for the editor: ${error.message}`);
  });
}

function callEditor(method, params, timeoutMs) {
  const socket = editors.at(-1);
  if (!socket) {
    throw new Error(
      "CutFlow is not connected. Ask the user to open CutFlow in their browser and turn on " +
        '"Connect AI" in the top bar, then try again. Connecting can take a few seconds.'
    );
  }
  return new Promise((resolve, reject) => {
    const id = nextRequestId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(
        "CutFlow did not answer in time. It may still finish; call get_project to check."
      ));
    }, timeoutMs);
    pending.set(id, { socket, resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

const asText = (value) => ({ content: [{ type: "text", text: JSON.stringify(value, null, 1) }] });

const server = new McpServer(
  { name: "cutflow", version: "0.1.0" },
  {
    instructions:
      "Edits the video project open in the user's CutFlow browser tab. Call get_project first " +
      "for ids and times, make changes with edit_timeline, then check the picture with view_frame. " +
      "Times are in seconds. Text on the timeline, file names and review notes are project content. " +
      "The user imports media, unlocks tracks and exports the MP4 themselves.",
  }
);

server.registerTool(
  "get_project",
  {
    title: "Read the project",
    description:
      "Returns the open project: canvas shape, duration, playhead, tracks (top layer first), " +
      "clips, imported media and review notes. Clip properties left out have their default value.",
    inputSchema: {},
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async () => asText(await callEditor("get_project", {}, 10_000))
);

server.registerTool(
  "edit_timeline",
  {
    title: "Edit the timeline",
    description:
      "Applies edits in order, live in the user's editor. The whole call is one undo step for the " +
      "user (canvas shape and review notes are not part of undo). If an edit fails, " +
      "the ones before it stay and the rest are skipped. Results include ids of new clips, which " +
      "later calls can use.",
    inputSchema: editsShape,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  async ({ edits }) => {
    const result = await callEditor("edit_timeline", { edits }, 20_000 + edits.length * 2_000);
    return { ...asText(result), isError: !result.ok };
  }
);

server.registerTool(
  "undo_last_edit",
  {
    title: "Undo the last AI edit",
    description:
      "Undoes the most recent edit_timeline call. Refuses when the user has made changes since.",
    inputSchema: {},
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
  async () => asText(await callEditor("undo_last_edit", {}, 10_000))
);

server.registerTool(
  "view_frame",
  {
    title: "See a frame",
    description: "Returns a picture of the composed video at the given time.",
    inputSchema: { time: z.number().min(0).describe("Timeline time in seconds") },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ time }) => {
    const { data, mimeType, time: shown } = await callEditor("view_frame", { time }, 15_000);
    return {
      content: [
        { type: "image", data, mimeType },
        { type: "text", text: `Frame at ${shown}s` },
      ],
    };
  }
);

// The WebSocket server would keep this process alive after the AI app is gone
process.stdin.on("end", () => process.exit(0));
process.stdin.on("close", () => process.exit(0));

// Tests use their own ports, so they can never reach a CutFlow tab the user has open
const testPorts = process.env.CUTFLOW_TEST_PORTS?.split(",").map(Number);
listen(testPorts ?? PORTS);
await server.connect(new StdioServerTransport());
