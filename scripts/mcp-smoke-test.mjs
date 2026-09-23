/**
 * Smoke test: talks to every MCP server with the official client and calls
 * one tool on each. Usage: node scripts/mcp-smoke-test.mjs [baseUrlPrefix]
 * Requires the servers to be running (npm run dev:servers).
 */
import { Client } from "../mcp-servers/library/node_modules/@modelcontextprotocol/sdk/dist/esm/client/index.js";
import { StreamableHTTPClientTransport } from "../mcp-servers/library/node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js";

const SERVERS = {
  library:   { url: process.env.LIBRARY_MCP_URL   ?? "http://localhost:3001", tool: "search_books",          args: { query: "algorithms" } },
  cafeteria: { url: process.env.CAFETERIA_MCP_URL ?? "http://localhost:3002", tool: "get_cafeteria_status",  args: {} },
  events:    { url: process.env.EVENTS_MCP_URL    ?? "http://localhost:3003", tool: "list_upcoming_events",  args: { days_ahead: 7 } },
  academics: { url: process.env.ACADEMICS_MCP_URL ?? "http://localhost:3004", tool: "get_exam_schedule",     args: {} },
};

let failed = 0;
for (const [name, cfg] of Object.entries(SERVERS)) {
  const client = new Client({ name: "smoke-test", version: "1.0.0" });
  const t0 = Date.now();
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${cfg.url}/mcp`)));
    const { tools } = await client.listTools();
    const res = await client.callTool({ name: cfg.tool, arguments: cfg.args });
    const keys = Object.keys(res.structuredContent ?? {}).join(", ");
    console.log(`✅ ${name.padEnd(10)} ${tools.length} tools · ${cfg.tool} → {${keys}} · ${Date.now() - t0} ms`);
  } catch (err) {
    failed++;
    console.log(`❌ ${name.padEnd(10)} ${err.message}`);
  } finally {
    await client.close().catch(() => {});
  }
}
process.exit(failed ? 1 : 0);
