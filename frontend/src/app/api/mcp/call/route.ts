/**
 * POST /api/mcp/call — generic proxy so dashboard panels can call any MCP tool
 * directly (no AI in the loop). Body: { server, tool, args }.
 * Keeps MCP server URLs server-side and gives the browser one origin to talk to.
 */
import { callTool } from "@/lib/mcp/client";
import { isServerId } from "@/lib/mcp/registry";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { server?: string; tool?: string; args?: Record<string, unknown> };
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!body.server || !isServerId(body.server) || !body.tool || !/^[a-z_]+$/.test(body.tool)) {
    return Response.json({ error: "server and tool are required" }, { status: 400 });
  }
  const res = await callTool(body.server, body.tool, body.args ?? {});
  return Response.json(res, { status: res.ok ? 200 : 502 });
}
