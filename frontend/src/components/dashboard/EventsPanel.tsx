"use client";
import { useState } from "react";
import { ExternalLink, MapPin, Clock } from "lucide-react";
import { useTool } from "@/lib/use-tool";
import { Card, ErrorNote, Pill, Skeleton } from "@/components/ui/primitives";

interface Ev { id: string; title: string; club: string; category: string; time: string; venue: string; description: string; registrationUrl: string | null; date: string; dateLabel: string; when: string; featured: boolean }
interface EventsOut { total: number; events: Ev[] }
interface ClubsOut { clubs: { id: string; name: string; fullName: string; domain: string; meets: string }[] }

const CATS = ["all", "workshop", "fest", "competition", "talk", "sports", "cultural", "social"];
const catTone: Record<string, "accent" | "good" | "warn" | "neutral" | "bad"> = { workshop: "accent", competition: "warn", fest: "bad", talk: "good", sports: "good", cultural: "neutral", social: "neutral" };

export function EventsPanel() {
  const [cat, setCat] = useState("all");
  const events = useTool<EventsOut>("events", "list_upcoming_events", cat === "all" ? { days_ahead: 30 } : { category: cat, days_ahead: 30 });
  const clubs = useTool<ClubsOut>("events", "list_clubs");

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2" title="Upcoming events" subtitle="events › list_upcoming_events">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {CATS.map((c) => <button key={c} onClick={() => setCat(c)} className={`rounded-full border px-2.5 py-1 text-xs capitalize ${cat === c ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg"}`}>{c}</button>)}
        </div>
        {events.loading && !events.data ? <Skeleton lines={6} /> : events.error ? <ErrorNote message={events.error} /> : (
          <ul className="space-y-2">
            {events.data?.events.map((e) => (
              <li key={e.id} className={`rounded-xl border border-line p-3 ${e.featured ? "bg-accent-soft/40" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{e.title} {e.featured && <span className="ml-1 text-[10px] text-accent">★ FEATURED</span>}</p>
                    <p className="text-xs text-muted">{e.club} · <Pill tone={catTone[e.category] ?? "neutral"}>{e.category}</Pill></p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-medium">{e.dateLabel} <span className="text-muted">({e.when})</span></p>
                    <p className="flex items-center justify-end gap-1 text-muted"><Clock className="h-3 w-3" />{e.time}</p>
                  </div>
                </div>
                <p className="mt-1.5 text-xs text-muted">{e.description}</p>
                <div className="mt-1.5 flex items-center gap-3 text-xs text-muted">
                  <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{e.venue}</span>
                  {e.registrationUrl && <a href={e.registrationUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-accent">Register <ExternalLink className="h-3 w-3" /></a>}
                </div>
              </li>
            ))}
            {events.data?.events.length === 0 && <li className="text-sm text-muted">No events in this category in the next 30 days.</li>}
          </ul>
        )}
      </Card>
      <Card title="Clubs & societies" subtitle="events › list_clubs">
        {clubs.loading && !clubs.data ? <Skeleton lines={5} /> : clubs.error ? <ErrorNote message={clubs.error} /> : (
          <ul className="space-y-2">
            {clubs.data?.clubs.map((c) => (
              <li key={c.id} className="text-xs"><p className="font-medium">{c.name} <span className="text-muted">· {c.domain}</span></p><p className="text-muted">{c.fullName} · {c.meets}</p></li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
