"use client";
/**
 * Client hook: call one MCP tool through /api/mcp/call and keep the result in
 * state. Every dashboard panel is built from this — the panels are just
 * "views" over the same tools the AI uses, so there is one source of truth.
 */
import { useEffect, useState } from "react";
import type { ServerId } from "@/types";

interface Result<T> { key: string; data: T | null; error: string | null; latencyMs?: number }

export function useTool<T = unknown>(server: ServerId, tool: string, args: Record<string, unknown> = {}, opts: { refreshMs?: number; enabled?: boolean } = {}) {
  const key = `${server}/${tool}/${JSON.stringify(args)}`;
  const [result, setResult] = useState<Result<T> | null>(null);
  const [tick, setTick] = useState(0);
  const enabled = opts.enabled !== false;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const run = async () => {
      try {
        const res = await fetch("/api/mcp/call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ server, tool, args: JSON.parse(key.slice(server.length + tool.length + 2)) }) });
        const json = await res.json();
        if (!alive) return;
        setResult(json.ok ? { key, data: json.data as T, error: null, latencyMs: json.latencyMs } : { key, data: null, error: json.error ?? "Request failed" });
      } catch (err) {
        if (alive) setResult({ key, data: null, error: err instanceof Error ? err.message : "Network error" });
      }
    };
    run();
    const timer = opts.refreshMs ? setInterval(run, opts.refreshMs) : undefined;
    return () => { alive = false; if (timer) clearInterval(timer); };
  }, [key, server, tool, enabled, opts.refreshMs, tick]);

  // Result for a stale key means the args changed and a fresh fetch is in flight.
  const fresh = result && result.key === key ? result : null;
  return { data: fresh?.data ?? null, error: fresh?.error ?? null, latencyMs: fresh?.latencyMs, loading: enabled && !fresh, reload: () => setTick((t) => t + 1) };
}
