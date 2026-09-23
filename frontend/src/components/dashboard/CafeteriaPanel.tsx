"use client";
import { useState } from "react";
import { useTool } from "@/lib/use-tool";
import { Card, ErrorNote, Pill, Skeleton, Stat } from "@/components/ui/primitives";

interface StatusOut { day: string; currentTime: string; isOpen: boolean; currentMeal: string | null; crowdLevel: string; estimatedWaitMinutes: number; nextMeal: { meal: string; startsAt: string; items?: string[]; note?: string } }
interface MenuOut { day: string; meals: { meal: string; timing: { start: string; end: string }; items: { dish: string; tags: string[] }[] }[] }
interface OutletsOut { outlets: { id: string; name: string; location: string; hours: string; specialities: string[]; avgPrice: number; isOpenNow: boolean }[] }

const DAYS = ["today", "tomorrow", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const tagTone = (t: string) => (t === "non-veg" ? "bad" : t === "egg" ? "warn" : t === "veg" || t === "veg-option" || t === "jain-friendly" ? "good" : "neutral") as "bad" | "warn" | "good" | "neutral";

export function CafeteriaPanel() {
  const [day, setDay] = useState("today");
  const status = useTool<StatusOut>("cafeteria", "get_cafeteria_status", {}, { refreshMs: 30_000 });
  const menu = useTool<MenuOut>("cafeteria", "get_menu", { day });
  const outlets = useTool<OutletsOut>("cafeteria", "list_food_outlets", {}, { refreshMs: 60_000 });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2" title="Mess menu" subtitle="cafeteria › get_menu" action={
        <select value={day} onChange={(e) => setDay(e.target.value)} className="rounded-lg border border-line bg-bg px-2 py-1 text-xs outline-none">{DAYS.map((d) => <option key={d}>{d}</option>)}</select>
      }>
        {menu.loading && !menu.data ? <Skeleton lines={6} /> : menu.error ? <ErrorNote message={menu.error} /> : (
          <div className="grid gap-3 sm:grid-cols-2">
            {menu.data?.meals.map((m) => (
              <div key={m.meal} className={`rounded-xl border border-line p-3 ${status.data?.currentMeal === m.meal && day === "today" ? "ring-2 ring-amber-500/40" : ""}`}>
                <div className="mb-1.5 flex items-center justify-between"><p className="text-sm font-semibold capitalize">{m.meal}</p><span className="font-mono text-[11px] text-muted">{m.timing.start}–{m.timing.end}</span></div>
                <ul className="space-y-1">
                  {m.items.map((it) => (
                    <li key={it.dish} className="flex flex-wrap items-center gap-1 text-xs"><span>{it.dish}</span>{it.tags.filter((t) => t !== "veg").map((t) => <Pill key={t} tone={tagTone(t)}>{t}</Pill>)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="space-y-4">
        <Card title="Live status" subtitle="cafeteria › get_cafeteria_status · auto-refresh 30s">
          {status.loading && !status.data ? <Skeleton /> : status.error ? <ErrorNote message={status.error} /> : status.data && (
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Mess" value={<span className={status.data.isOpen ? "text-emerald-300" : "text-rose-300"}>{status.data.isOpen ? "Serving" : "Closed"}</span>} hint={status.data.currentMeal ? `${status.data.currentMeal} now` : `next: ${status.data.nextMeal.meal} ${status.data.nextMeal.startsAt}`} />
              <Stat label="Crowd" value={<span className="capitalize">{status.data.crowdLevel}</span>} hint={status.data.isOpen ? `~${status.data.estimatedWaitMinutes} min wait` : `as of ${status.data.currentTime}`} />
            </div>
          )}
        </Card>
        <Card title="Other outlets" subtitle="cafeteria › list_food_outlets">
          {outlets.loading && !outlets.data ? <Skeleton lines={4} /> : outlets.error ? <ErrorNote message={outlets.error} /> : (
            <ul className="space-y-2">
              {outlets.data?.outlets.map((o) => (
                <li key={o.id} className="flex items-start justify-between gap-2 text-xs">
                  <div><p className="font-medium">{o.name}</p><p className="text-muted">{o.location} · {o.hours} · ~₹{o.avgPrice}</p></div>
                  <Pill tone={o.isOpenNow ? "good" : "neutral"}>{o.isOpenNow ? "Open" : "Closed"}</Pill>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
