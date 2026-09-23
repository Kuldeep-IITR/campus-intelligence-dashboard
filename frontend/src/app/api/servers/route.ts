/** GET /api/servers — live health of every MCP server (used by the status panel). */
import { probeServer } from "@/lib/mcp/client";
import { SERVERS, SERVER_IDS } from "@/lib/mcp/registry";

export const dynamic = "force-dynamic";

export async function GET() {
  const results = await Promise.all(SERVER_IDS.map(probeServer));
  return Response.json({
    checkedAt: new Date().toISOString(),
    servers: results.map((r) => ({ ...r, label: SERVERS[r.server].label, emoji: SERVERS[r.server].emoji, description: SERVERS[r.server].description, url: SERVERS[r.server].url })),
  });
}
