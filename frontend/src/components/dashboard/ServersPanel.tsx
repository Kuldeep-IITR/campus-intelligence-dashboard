"use client";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Card, ErrorNote, Pill, Skeleton } from "@/components/ui/primitives";
import type { ServerStatus } from "@/types";

export function useServerStatus(refreshMs = 30_000) {
  const [data, setData] = useState<{ checkedAt: string; servers: ServerStatus[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        const r = await fetch("/api/servers", { cache: "no-store" });
        const json = await r.json();
        if (alive) { setData(json); setError(null); }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Failed");
      } finally {
        if (alive) setLoading(false);
      }
    };
    run();
    const t = setInterval(run, refreshMs);
    return () => { alive = false; clearInterval(t); };
  }, [refreshMs, tick]);
  const reload = useCallback(() => { setLoading(true); setTick((t) => t + 1); }, []);
  return { data, loading, error, reload };
}

export function ServersPanel() {
  const { data, loading, error, reload } = useServerStatus();
  return (
    <div className="space-y-4">
      <Card title="MCP server health" subtitle="Each probe performs a full MCP handshake: initialize → tools/list" action={
        <button onClick={reload} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs text-muted hover:text-fg"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh</button>
      }>
        {error && <ErrorNote message={error} />}
        {!data ? <Skeleton lines={4} /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.servers.map((s) => (
              <div key={s.server} className="rounded-xl border border-line bg-elev/50 p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold">{s.emoji} {s.label} MCP</p>
                    <p className="text-xs text-muted">{s.description}</p>
                  </div>
                  <Pill tone={s.online ? "good" : "bad"}>{s.online ? `online · ${s.latencyMs} ms` : "offline"}</Pill>
                </div>
                <p className="mt-2 font-mono text-[11px] text-muted">{s.url}/mcp</p>
                {s.online ? (
                  <div className="mt-2 flex flex-wrap gap-1">{s.tools.map((t) => <span key={t} className="rounded-md bg-bg px-1.5 py-0.5 font-mono text-[11px] text-fg/80">{t}</span>)}</div>
                ) : <p className="mt-2 text-xs text-rose-300">{s.error}</p>}
              </div>
            ))}
          </div>
        )}
        {data && <p className="mt-3 text-[11px] text-muted">Checked {new Date(data.checkedAt).toLocaleTimeString()} · auto-refresh 30s</p>}
      </Card>
      <Card title="How it works">
        <ol className="list-decimal space-y-1 pl-5 text-xs text-muted">
          <li>Each campus system runs as an <b className="text-fg">independent MCP server</b> exposing tools over Streamable HTTP (<code>POST /mcp</code>).</li>
          <li>On every question the dashboard calls <code>tools/list</code> on each server, so new tools appear automatically.</li>
          <li>Gemini receives those tools as function declarations, decides which to call, and the dashboard executes them via <code>tools/call</code>.</li>
          <li>Results are fed back until the model has enough to answer. No central database — everything is fetched live.</li>
        </ol>
      </Card>
    </div>
  );
}
