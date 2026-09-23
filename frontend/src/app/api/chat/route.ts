/**
 * POST /api/chat — streams agent events as NDJSON (one JSON object per line).
 * The browser reads the stream and renders tool activity live.
 */
import { runAgent, type ChatMessage, type StudentContext } from "@/lib/ai/agent";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  let body: { messages?: ChatMessage[]; student?: StudentContext };
  try { body = await req.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  const messages = (body.messages ?? []).filter((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant")).slice(-20);
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return Response.json({ error: "messages must end with a user message" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of runAgent(messages, body.student ?? {})) {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        }
      } catch (err) {
        controller.enqueue(encoder.encode(JSON.stringify({ type: "error", message: err instanceof Error ? err.message : "Unknown error" }) + "\n"));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" } });
}
