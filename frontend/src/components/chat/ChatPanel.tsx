"use client";
/**
 * AI assistant drawer. Streams NDJSON events from /api/chat and renders:
 *  - the assistant's Markdown answer
 *  - a live "tool trace": which MCP server/tool fired, args, latency, result
 * This transparency is the point of the MCP architecture — the user can see
 * exactly which campus system each fact came from.
 */
import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import ReactMarkdown from "react-markdown";
import { Send, Sparkles, Trash2, X, ChevronDown, ChevronRight, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { ServerBadge } from "@/components/ui/primitives";
import type { StudentProfile } from "@/lib/student";
import type { ToolTrace, UiMessage, ServerId } from "@/types";

export interface ChatHandle { ask: (q: string) => void }

const WELCOME: UiMessage = { id: "welcome", role: "assistant", content: "Hi! I'm **CampusIQ**. Ask me about the library, mess menu, events or academics — I'll query the right campus systems live.\n\nTry: *\"Is Deep Learning by Goodfellow available?\"* or *\"What's for lunch tomorrow?\"*" };

function ToolRow({ t }: { t: ToolTrace }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-line bg-bg/60 text-[11px]">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left">
        {open ? <ChevronDown className="h-3 w-3 text-muted" /> : <ChevronRight className="h-3 w-3 text-muted" />}
        <ServerBadge server={t.server} small />
        <span className="font-mono text-fg/90">{t.tool}</span>
        <span className="ml-auto flex items-center gap-1 text-muted">
          {t.status === "running" ? <Loader2 className="h-3 w-3 animate-spin" /> : t.status === "ok" ? <CheckCircle2 className="h-3 w-3 text-emerald-400" /> : <XCircle className="h-3 w-3 text-rose-400" />}
          {t.latencyMs !== undefined && `${t.latencyMs} ms`}
        </span>
      </button>
      {open && (
        <div className="space-y-1 border-t border-line px-2 py-1.5 font-mono">
          <p className="text-muted">args: <span className="text-fg/80">{JSON.stringify(t.args)}</span></p>
          {t.error && <p className="text-rose-300">error: {t.error}</p>}
          {t.preview !== undefined && <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-fg/70">{JSON.stringify(t.preview, null, 1)}</pre>}
        </div>
      )}
    </div>
  );
}

export const ChatPanel = forwardRef<ChatHandle, { student: StudentProfile | null; onClose: () => void }>(function ChatPanel({ student, onClose }, ref) {
  const [messages, setMessages] = useState<UiMessage[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const update = (id: string, fn: (m: UiMessage) => UiMessage) => setMessages((ms) => ms.map((m) => (m.id === id ? fn(m) : m)));

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);
    const userMsg: UiMessage = { id: crypto.randomUUID(), role: "user", content: q };
    const asstId = crypto.randomUUID();
    const history = [...messages.filter((m) => m.id !== "welcome"), userMsg].map((m) => ({ role: m.role, content: m.content }));
    setMessages((ms) => [...ms, userMsg, { id: asstId, role: "assistant", content: "", tools: [], status: "Connecting…" }]);

    abort.current = new AbortController();
    try {
      const res = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: abort.current.signal,
        body: JSON.stringify({ messages: history, student: student ? { studentId: student.studentId, name: student.name } : {} }),
      });
      if (!res.ok || !res.body) throw new Error(`Server error ${res.status}`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "status") update(asstId, (m) => ({ ...m, status: ev.message }));
          else if (ev.type === "tool_call") update(asstId, (m) => ({ ...m, status: `Querying ${ev.server}…`, tools: [...(m.tools ?? []), { id: ev.id, server: ev.server as ServerId, tool: ev.tool, args: ev.args, status: "running" }] }));
          else if (ev.type === "tool_result") update(asstId, (m) => ({ ...m, tools: (m.tools ?? []).map((t) => (t.id === ev.id ? { ...t, status: ev.ok ? "ok" : "error", latencyMs: ev.latencyMs, preview: ev.preview, error: ev.error } : t)) }));
          else if (ev.type === "text") update(asstId, (m) => ({ ...m, content: ev.text, status: undefined }));
          else if (ev.type === "done") update(asstId, (m) => ({ ...m, status: undefined, meta: { model: ev.model, steps: ev.steps, serversUsed: ev.serversUsed } }));
          else if (ev.type === "error") update(asstId, (m) => ({ ...m, status: undefined, error: ev.message, content: m.content || "Sorry, something went wrong." }));
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") update(asstId, (m) => ({ ...m, status: undefined, error: err instanceof Error ? err.message : "Network error", content: "Sorry, I couldn't reach the assistant." }));
    } finally {
      setBusy(false);
    }
  }

  useImperativeHandle(ref, () => ({ ask: (q: string) => void send(q) }), [messages, busy, student]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-full flex-col bg-elev/80 backdrop-blur">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-accent" /><p className="text-sm font-semibold">AI Assistant</p><span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] text-accent">Gemini + MCP</span></div>
        <div className="flex items-center gap-1">
          <button title="Clear chat" onClick={() => setMessages([WELCOME])} className="rounded-lg p-1.5 text-muted hover:text-fg"><Trash2 className="h-4 w-4" /></button>
          <button title="Close" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:text-fg lg:hidden"><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm ${m.role === "user" ? "bg-accent text-white" : "border border-line bg-card"}`}>
              {m.tools && m.tools.length > 0 && <div className="mb-2 space-y-1">{m.tools.map((t) => <ToolRow key={t.id} t={t} />)}</div>}
              {m.status && <p className="dot-pulse mb-1 flex items-center gap-1 text-xs text-muted">{m.status} <span>·</span><span>·</span><span>·</span></p>}
              {m.role === "assistant" ? <div className="prose-chat text-fg/95"><ReactMarkdown>{m.content}</ReactMarkdown></div> : m.content}
              {m.error && <p className="mt-1 text-xs text-rose-300">⚠ {m.error}</p>}
              {m.meta && (
                <p className="mt-2 flex flex-wrap items-center gap-1 text-[10px] text-muted">
                  {m.meta.serversUsed.length > 0 ? <>via {m.meta.serversUsed.map((s) => <ServerBadge key={s} server={s} small />)}</> : "no tools needed"} · {m.meta.model} · {m.meta.steps} step{m.meta.steps === 1 ? "" : "s"}
                </p>
              )}
            </div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="border-t border-line p-3">
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-bg px-3 py-2 focus-within:border-accent">
          <textarea
            value={input} onChange={(e) => setInput(e.target.value)} rows={1} placeholder={student ? `Ask anything, ${student.name}…` : "Ask about library, mess, events, exams…"}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
            className="max-h-32 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted"
          />
          <button disabled={busy || !input.trim()} className="rounded-xl bg-accent p-2 text-white disabled:opacity-40"><Send className="h-4 w-4" /></button>
        </div>
        <p className="mt-1.5 px-1 text-[10px] text-muted">{student ? `Personalised for ${student.studentId}` : "Sign in (top right) for personalised answers"} · Enter to send</p>
      </form>
    </div>
  );
});
