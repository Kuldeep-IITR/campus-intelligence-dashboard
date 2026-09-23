"use client";
import { BookOpen, CalendarDays, GraduationCap, LayoutDashboard, Server, UtensilsCrossed, Sparkles } from "lucide-react";

export type View = "overview" | "library" | "cafeteria" | "events" | "academics" | "servers";

const NAV: { id: View; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "library", label: "Library", icon: BookOpen },
  { id: "cafeteria", label: "Cafeteria", icon: UtensilsCrossed },
  { id: "events", label: "Events", icon: CalendarDays },
  { id: "academics", label: "Academics", icon: GraduationCap },
  { id: "servers", label: "MCP Servers", icon: Server },
];

export function Sidebar({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <aside className="flex h-full w-full flex-row gap-1 overflow-x-auto border-b border-line bg-elev/60 px-2 py-2 lg:w-60 lg:flex-col lg:border-r lg:border-b-0 lg:px-3 lg:py-4">
      <div className="hidden items-center gap-2 px-2 pb-4 lg:flex">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-accent/20 text-accent"><Sparkles className="h-5 w-5" /></div>
        <div>
          <p className="text-sm font-semibold leading-tight">CampusIQ</p>
          <p className="text-[11px] text-muted">Unified campus dashboard</p>
        </div>
      </div>
      {NAV.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm transition ${view === id ? "bg-accent-soft text-accent" : "text-muted hover:bg-elev hover:text-fg"}`}
        >
          <Icon className="h-4 w-4" /> {label}
        </button>
      ))}
      <p className="mt-auto hidden px-2 text-[11px] leading-relaxed text-muted lg:block">
        4 independent MCP servers · live data, no central database.
      </p>
    </aside>
  );
}
