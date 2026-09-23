/**
 * Server-side MCP client helpers.
 *
 * Every call opens a short-lived Streamable HTTP session:
 *   initialize → (tools/list | tools/call) → close
 * That is cheap because our servers are stateless, and it means a server that
 * is down only affects its own domain — the rest of the dashboard keeps working.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { SERVERS, SERVER_IDS, type ServerId } from "./registry";

export interface DiscoveredTool {
  server: ServerId;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolCallResult {
  ok: boolean;
  data: unknown;          // structuredContent if present, else parsed text
  latencyMs: number;
  error?: string;
}

const TIMEOUT_MS = 12_000;

async function withClient<T>(server: ServerId, fn: (c: Client) => Promise<T>): Promise<T> {
  const client = new Client({ name: "campusiq-dashboard", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${SERVERS[server].url}/mcp`));
  try {
    await client.connect(transport);
    return await fn(client);
  } finally {
    await client.close().catch(() => {});
  }
}

/** Small in-memory cache so we don't hit tools/list on every chat turn. */
let toolCache: { at: number; tools: DiscoveredTool[] } | null = null;
const TOOL_CACHE_TTL = 60_000;

/** Ask every server what it can do. Servers that are down are skipped (not fatal). */
export async function discoverTools(force = false): Promise<{ tools: DiscoveredTool[]; unavailable: ServerId[] }> {
  if (!force && toolCache && Date.now() - toolCache.at < TOOL_CACHE_TTL) return { tools: toolCache.tools, unavailable: [] };
  const unavailable: ServerId[] = [];
  const perServer = await Promise.all(
    SERVER_IDS.map(async (server) => {
      try {
        const { tools } = await withClient(server, (c) => c.listTools({}, { timeout: TIMEOUT_MS }));
        return tools.map((t: Tool) => {
          const schema = { ...(t.inputSchema ?? { type: "object" }) } as Record<string, unknown>;
          delete schema.$schema; // Gemini rejects the draft-07 marker
          return { server, name: t.name, description: t.description ?? "", inputSchema: schema };
        });
      } catch {
        unavailable.push(server);
        return [];
      }
    }),
  );
  const tools = perServer.flat();
  if (unavailable.length === 0) toolCache = { at: Date.now(), tools };
  return { tools, unavailable };
}

/** Invoke one tool on one server. Never throws — errors come back as data so the AI can explain them. */
export async function callTool(server: ServerId, name: string, args: Record<string, unknown>): Promise<ToolCallResult> {
  const start = Date.now();
  try {
    const res = await withClient(server, (c) => c.callTool({ name, arguments: args }, undefined, { timeout: TIMEOUT_MS }));
    const latencyMs = Date.now() - start;
    if (res.isError) {
      const msg = (res.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
      return { ok: false, data: null, latencyMs, error: msg || "Tool reported an error" };
    }
    if (res.structuredContent) return { ok: true, data: res.structuredContent, latencyMs };
    const text = (res.content as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
    try { return { ok: true, data: JSON.parse(text), latencyMs }; } catch { return { ok: true, data: text, latencyMs }; }
  } catch (err) {
    return {
      ok: false, data: null, latencyMs: Date.now() - start,
      error: `${SERVERS[server].label} server unreachable: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/** Health probe used by the status panel: measures a full initialize + tools/list round trip. */
export async function probeServer(server: ServerId) {
  const start = Date.now();
  try {
    const { tools } = await withClient(server, (c) => c.listTools({}, { timeout: 6000 }));
    return { server, online: true, latencyMs: Date.now() - start, toolCount: tools.length, tools: tools.map((t) => t.name) };
  } catch (err) {
    return { server, online: false, latencyMs: Date.now() - start, toolCount: 0, tools: [], error: err instanceof Error ? err.message : String(err) };
  }
}
