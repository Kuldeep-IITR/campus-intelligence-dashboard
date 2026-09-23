/** Types shared by client components. Kept free of server-only imports. */
export type ServerId = "library" | "cafeteria" | "events" | "academics";

export interface ServerStatus {
  server: ServerId; label: string; emoji: string; description: string; url: string;
  online: boolean; latencyMs: number; toolCount: number; tools: string[]; error?: string;
}

export interface ToolTrace {
  id: string; server: ServerId; tool: string; args: Record<string, unknown>;
  status: "running" | "ok" | "error"; latencyMs?: number; preview?: unknown; error?: string;
}

export interface UiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: ToolTrace[];
  status?: string;          // transient status line while streaming
  meta?: { model: string; steps: number; serversUsed: ServerId[] };
  error?: string;
}

export const SERVER_UI: Record<ServerId, { label: string; emoji: string; badge: string; ring: string }> = {
  library:   { label: "Library",   emoji: "📚", badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",         ring: "ring-sky-500/40" },
  cafeteria: { label: "Cafeteria", emoji: "🍽️", badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",   ring: "ring-amber-500/40" },
  events:    { label: "Events",    emoji: "📅", badge: "bg-violet-500/15 text-violet-300 border-violet-500/30", ring: "ring-violet-500/40" },
  academics: { label: "Academics", emoji: "🎓", badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", ring: "ring-emerald-500/40" },
};
