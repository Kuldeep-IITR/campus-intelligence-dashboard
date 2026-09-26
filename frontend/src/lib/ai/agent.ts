/**
 * The AI orchestrator ("router") — an agentic tool-calling loop over Gemini.
 *
 * Flow for one user message:
 *   1. Discover tools from every MCP server (tools/list) and hand them to
 *      Gemini as function declarations, namespaced `<server>__<tool>`.
 *   2. Gemini reads the question and decides which function(s) to call.
 *   3. We execute each call against the right MCP server (tools/call) and
 *      feed the results back.
 *   4. Repeat until Gemini answers in plain text (or we hit MAX_STEPS).
 *
 * The loop is an async generator so the route can stream progress events
 * (tool started / finished / final answer) to the browser as they happen.
 */
import { GoogleGenAI, type Content, type FunctionDeclaration, type Part } from "@google/genai";
import { callTool, discoverTools } from "@/lib/mcp/client";
import { SERVERS, isServerId, type ServerId } from "@/lib/mcp/registry";

export interface ChatMessage { role: "user" | "assistant"; content: string }
export interface StudentContext { studentId?: string; name?: string }

export type AgentEvent =
  | { type: "status"; message: string }
  | { type: "tool_call"; id: string; server: ServerId; tool: string; args: Record<string, unknown> }
  | { type: "tool_result"; id: string; server: ServerId; tool: string; ok: boolean; latencyMs: number; preview: unknown; error?: string }
  | { type: "text"; text: string }
  | { type: "done"; serversUsed: ServerId[]; model: string; steps: number }
  | { type: "error"; message: string };

const MAX_STEPS = 6;
const SEP = "__";
// First model is preferred; the rest are fallbacks for 429/404 on free-tier keys.
const MODELS = (process.env.GEMINI_MODEL ?? "gemini-2.5-flash,gemini-2.5-flash-lite,gemini-flash-latest").split(",").map((m) => m.trim());

function systemPrompt(student: StudentContext, unavailable: ServerId[]) {
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const time = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  return `You are CampusIQ, the AI assistant inside a unified campus dashboard. Students ask you anything about campus life and you answer by calling tools on independent MCP servers:
${Object.values(SERVERS).map((s) => `- ${s.emoji} ${s.label}: ${s.description}`).join("\n")}

Rules:
- ALWAYS use tools for factual campus data. Never invent books, menus, events, dates or rules.
- A question may need several servers (e.g. "exam tomorrow + what's for dinner"). Call every tool you need; you may call several in one step.
- If a search returns nothing, retry once with a broader or alternative keyword before saying it isn't available.
- When you have the data, answer concisely in Markdown: short paragraphs, bullet lists, bold key facts (dates, venues, availability). Mention which system the data came from only when useful.
- If a tool returns an error or a server is unreachable, say so plainly and answer whatever else you can.
- Today is ${today}, current time ${time} IST. Academic year 2026-27, odd semester.
${student.studentId ? `- The signed-in student is ${student.name ?? "unknown name"} (enrollment ${student.studentId}). Use this ID automatically for personal queries ("my exams", "my books", "my attendance") without asking.` : "- No student is signed in. For personal queries ask for the enrollment number."}
${unavailable.length ? `- These servers are currently OFFLINE: ${unavailable.join(", ")}. Tell the user if they ask about those areas.` : ""}`;
}

function toHistory(messages: ChatMessage[]): Content[] {
  // Gemini requires the conversation to start with a user turn.
  const firstUser = messages.findIndex((m) => m.role === "user");
  return messages.slice(firstUser < 0 ? messages.length : firstUser).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
}

/** Trim big tool outputs before streaming them to the UI (the model still gets the full payload). */
const preview = (data: unknown) => {
  const s = JSON.stringify(data);
  return s.length > 1500 ? { truncated: s.slice(0, 1500) + "…" } : data;
};

export async function* runAgent(messages: ChatMessage[], student: StudentContext = {}): AsyncGenerator<AgentEvent> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) { yield { type: "error", message: "GEMINI_API_KEY is not set on the server." }; return; }
  const ai = new GoogleGenAI({ apiKey });

  yield { type: "status", message: "Discovering tools on MCP servers…" };
  const { tools, unavailable } = await discoverTools();
  if (tools.length === 0) { yield { type: "error", message: "No MCP servers are reachable. Start the servers and try again." }; return; }

  const declarations: FunctionDeclaration[] = tools.map((t) => ({
    name: `${t.server}${SEP}${t.name}`,
    description: `[${SERVERS[t.server].label}] ${t.description}`,
    parametersJsonSchema: t.inputSchema,
  }));

  const contents: Content[] = toHistory(messages);
  const serversUsed = new Set<ServerId>();
  let modelIdx = 0;
  let steps = 0;

  while (steps < MAX_STEPS) {
    steps++;
    yield { type: "status", message: steps === 1 ? "Thinking…" : "Reading results…" };

    // ── Call Gemini (with model fallback on quota / missing-model errors) ──
    let response;
    while (true) {
      try {
        response = await ai.models.generateContent({
          model: MODELS[modelIdx],
          contents,
          config: { systemInstruction: systemPrompt(student, unavailable), tools: [{ functionDeclarations: declarations }], temperature: 0.3 },
        });
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const retryable = /429|RESOURCE_EXHAUSTED|404|not found|503|overloaded/i.test(msg);
        if (retryable && modelIdx < MODELS.length - 1) {
          console.warn(`[agent] ${MODELS[modelIdx]} failed (${msg.slice(0, 160)}) — falling back to ${MODELS[modelIdx + 1]}`);
          modelIdx++;
          yield { type: "status", message: `Switching to ${MODELS[modelIdx]}…` };
          continue;
        }
        yield { type: "error", message: `AI request failed: ${msg}` };
        return;
      }
    }

    const candidate = response.candidates?.[0];
    const modelContent = candidate?.content;
    if (!modelContent) { yield { type: "error", message: "Empty response from the model." }; return; }
    // Push the model turn verbatim (keeps thoughtSignature etc. intact for the next round).
    contents.push(modelContent);

    const calls = (modelContent.parts ?? []).filter((p): p is Part & { functionCall: NonNullable<Part["functionCall"]> } => !!p.functionCall);
    const text = (modelContent.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");

    if (calls.length === 0) {
      yield { type: "text", text: text || "I couldn't come up with an answer — please rephrase." };
      yield { type: "done", serversUsed: [...serversUsed], model: MODELS[modelIdx], steps };
      return;
    }

    // ── Execute every requested tool call (in parallel) ──
    const responseParts: Part[] = [];
    const pending: AgentEvent[] = [];
    const jobs = calls.map(async (p, i) => {
      const fullName = p.functionCall.name ?? "";
      const [server, ...rest] = fullName.split(SEP);
      const tool = rest.join(SEP);
      const args = (p.functionCall.args ?? {}) as Record<string, unknown>;
      const id = `${steps}-${i}`;
      if (!isServerId(server)) {
        return { part: { functionResponse: { id: p.functionCall.id, name: fullName, response: { error: `Unknown server ${server}` } } } as Part, event: null };
      }
      const res = await callTool(server, tool, args);
      if (res.ok) serversUsed.add(server);
      const event: AgentEvent = { type: "tool_result", id, server, tool, ok: res.ok, latencyMs: res.latencyMs, preview: res.ok ? preview(res.data) : null, error: res.error };
      const part: Part = { functionResponse: { id: p.functionCall.id, name: fullName, response: res.ok ? { output: res.data } : { error: res.error } } };
      return { part, event };
    });

    // Tell the UI which tools are firing right away; results follow as they land.
    calls.forEach((p, i) => {
      const [server, ...rest] = (p.functionCall.name ?? "").split(SEP);
      if (isServerId(server)) {
        const evt: AgentEvent = { type: "tool_call", id: `${steps}-${i}`, server, tool: rest.join(SEP), args: (p.functionCall.args ?? {}) as Record<string, unknown> };
        pending.push(evt);
      }
    });
    while (pending.length) yield pending.shift()!;
    for (const job of await Promise.all(jobs)) {
      responseParts.push(job.part);
      if (job.event) yield job.event;
    }
    contents.push({ role: "user", parts: responseParts });
  }

  yield { type: "text", text: "I ran out of steps while gathering data. Please try a more specific question." };
  yield { type: "done", serversUsed: [...serversUsed], model: MODELS[modelIdx], steps };
}
