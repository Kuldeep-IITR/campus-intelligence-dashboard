/**
 * Academics MCP Server — HTTP host.
 *
 * Exposes the McpServer over the MCP "Streamable HTTP" transport at POST /mcp.
 * Runs in *stateless* mode: every request gets a fresh server + transport, so
 * the process holds no session state and can be scaled/redeployed freely on
 * Render/Railway. GET /health is a plain endpoint for uptime checks + the
 * dashboard's status panel.
 */
import express from "express";
import cors from "cors";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createAcademicsServer } from "./server.js";

const PORT = Number(process.env.PORT ?? 3004);
const app = express();

app.use(cors({ origin: "*", exposedHeaders: ["Mcp-Session-Id"] }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", server: "academics", transport: "streamable-http", time: new Date().toISOString() });
});

app.post("/mcp", async (req, res) => {
  const server = createAcademicsServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,      // plain JSON instead of SSE — simpler for serverless callers
  });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("[academics] MCP request failed:", err);
    if (!res.headersSent) res.status(500).json({ error: "Internal MCP error" });
  }
});

// Stateless servers do not support GET (SSE notifications) or DELETE (session end).
app.get("/mcp", (_req, res) => res.status(405).json({ error: "Method not allowed (stateless server)" }));
app.delete("/mcp", (_req, res) => res.status(405).json({ error: "Method not allowed (stateless server)" }));

app.listen(PORT, () => {
  console.log(`🎓 Academics MCP server listening on http://localhost:${PORT}/mcp`);
});
