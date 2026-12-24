import { handleMcpRequest } from "@/lib/mcpBridge";

/**
 * Browser side of cutflow-mcp. Each AI app starts its own server on the first
 * free port, so the editor connects to every one it finds.
 */
export const MCP_PORTS = [4820, 4821, 4822, 4823, 4824];
const RETRY_MS = 5000;

/** Number of connected AI apps */
type StatusListener = (connected: number) => void;

export function connectToMcpServers(onStatus: StatusListener): () => void {
  const sockets = new Map<number, WebSocket>();
  let stopped = false;

  const report = () => {
    if (stopped) return;
    onStatus([...sockets.values()].filter((s) => s.readyState === WebSocket.OPEN).length);
  };

  const connect = (port: number) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    sockets.set(port, socket);
    socket.onopen = report;
    socket.onclose = () => {
      sockets.delete(port);
      report();
    };
    socket.onmessage = async (event) => {
      const { id, method, params } = JSON.parse(event.data as string);
      let reply: { id: number; result?: unknown; error?: string };
      try {
        reply = { id, result: await handleMcpRequest(method, params) };
      } catch (error) {
        reply = { id, error: error instanceof Error ? error.message : "Edit failed" };
      }
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(reply));
    };
  };

  const connectMissing = () => {
    for (const port of MCP_PORTS) if (!sockets.has(port)) connect(port);
  };

  // With several CutFlow tabs open, the AI edits the one used last
  const onFocus = () => {
    connectMissing();
    for (const socket of sockets.values()) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "focus" }));
    }
  };

  connectMissing();
  const timer = setInterval(connectMissing, RETRY_MS);
  window.addEventListener("focus", onFocus);

  return () => {
    stopped = true;
    clearInterval(timer);
    window.removeEventListener("focus", onFocus);
    for (const socket of sockets.values()) socket.close();
  };
}
