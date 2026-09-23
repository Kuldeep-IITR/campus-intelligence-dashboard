"use client";
import { useTool } from "@/lib/use-tool";
import { Card, ErrorNote, Pill, Skeleton, Stat } from "@/components/ui/primitives";
import { useServerStatus } from "./ServersPanel";
import type { StudentProfile } from "@/lib/student";
import type { View } from "./Sidebar";

interface StatusOut { isOpen: boolean; currentMeal: string | null; crowdLevel: string; estimatedWaitMinutes: number; nextMeal: { meal: string; startsAt: string; items?: string[] } }
interface HoursOut { today: { open: string; close: string; isOpenNow: boolean } }
interface EventsOut { events: { id: string; title: string; dateLabel: string; when: string; time: string; venue: string; club: string }[] }
interface ExamsOut { nextExam: { course: string; name: string; daysFromNow: number; dateLabel: string; venue: string; time: string } | null; exams: { course: string; daysFromNow: number }[] }

const inDays = (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

const SUGGESTIONS = [
  "I have an OS exam tomorrow — what topics does it cover and is the textbook available in the library?",
  "What's for dinner tonight and is the mess crowded right now?",
  "Which workshops are happening this week?",
  "What's the minimum attendance rule?",
  "Show my exams and my attendance",
];

export function Overview({ student, onNavigate, onAsk }: { student: StudentProfile | null; onNavigate: (v: View) => void; onAsk: (q: string) => void }) {
  const caf = useTool<StatusOut>("cafeteria", "get_cafeteria_status", {}, { refreshMs: 30_000 });
  const lib = useTool<HoursOut>("library", "get_library_hours", {}, { refreshMs: 60_000 });
  const ev = useTool<EventsOut>("events", "list_upcoming_events", { days_ahead: 7 });
  const ex = useTool<ExamsOut>("academics", "get_exam_schedule", student ? { student_id: student.studentId } : {});
  const servers = useServerStatus(30_000);
  const online = servers.data?.servers.filter((s) => s.online).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <button onClick={() => onNavigate("library")} className="text-left">
          {lib.error ? <ErrorNote message="Library offline" /> : <Stat label="📚 Library" value={lib.data ? <span className={lib.data.today.isOpenNow ? "text-emerald-300" : "text-rose-300"}>{lib.data.today.isOpenNow ? "Open" : "Closed"}</span> : "…"} hint={lib.data ? `${lib.data.today.open}–${lib.data.today.close} today` : "loading"} />}
        </button>
        <button onClick={() => onNavigate("cafeteria")} className="text-left">
          {caf.error ? <ErrorNote message="Cafeteria offline" /> : <Stat label="🍽️ Mess" value={caf.data ? <span className={caf.data.isOpen ? "text-emerald-300" : "text-muted"}>{caf.data.isOpen ? `${caf.data.currentMeal} · ${caf.data.crowdLevel}` : "Closed"}</span> : "…"} hint={caf.data ? (caf.data.isOpen ? `~${caf.data.estimatedWaitMinutes} min queue` : `next: ${caf.data.nextMeal.meal} at ${caf.data.nextMeal.startsAt}`) : "loading"} />}
        </button>
        <button onClick={() => onNavigate("events")} className="text-left">
          {ev.error ? <ErrorNote message="Events offline" /> : <Stat label="📅 This week" value={ev.data ? `${ev.data.events.length} events` : "…"} hint={ev.data?.events[0] ? `${ev.data.events[0].title.slice(0, 32)}… ${ev.data.events[0].when}` : "loading"} />}
        </button>
        <button onClick={() => onNavigate("academics")} className="text-left">
          {ex.error ? <ErrorNote message="Academics offline" /> : <Stat label={student ? "🎓 My next exam" : "🎓 Next exam"} value={ex.data?.nextExam ? ex.data.nextExam.course : "…"} hint={ex.data?.nextExam ? `${inDays(ex.data.nextExam.daysFromNow)} · ${ex.data.nextExam.venue}` : "loading"} />}
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Ask CampusIQ" subtitle="One question, many systems — the AI picks the right MCP servers automatically">
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => <button key={s} onClick={() => onAsk(s)} className="rounded-xl border border-line bg-elev/60 px-3 py-2 text-left text-xs text-fg/90 hover:border-accent hover:text-fg">“{s}”</button>)}
          </div>
        </Card>
        <Card title="System status" subtitle="Independent MCP servers" action={<button onClick={() => onNavigate("servers")} className="text-xs text-accent">details →</button>}>
          {!servers.data ? <Skeleton /> : (
            <ul className="space-y-1.5">
              {servers.data.servers.map((s) => <li key={s.server} className="flex items-center justify-between text-xs"><span>{s.emoji} {s.label}</span><Pill tone={s.online ? "good" : "bad"}>{s.online ? `${s.latencyMs} ms · ${s.toolCount} tools` : "offline"}</Pill></li>)}
            </ul>
          )}
          {servers.data && <p className="mt-2 text-[11px] text-muted">{online}/{servers.data.servers.length} servers online</p>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Coming up" subtitle="events › list_upcoming_events (7 days)">
          {ev.loading && !ev.data ? <Skeleton /> : ev.error ? <ErrorNote message={ev.error} /> : (
            <ul className="space-y-2 text-xs">
              {ev.data?.events.slice(0, 5).map((e) => <li key={e.id} className="flex justify-between gap-2"><span className="truncate">{e.title} <span className="text-muted">· {e.club}</span></span><span className="shrink-0 text-muted">{e.dateLabel} {e.time.split("–")[0]}</span></li>)}
            </ul>
          )}
        </Card>
        <Card title={student ? "Your exams" : "Exam countdown"} subtitle="academics › get_exam_schedule">
          {ex.loading && !ex.data ? <Skeleton /> : ex.error ? <ErrorNote message={ex.error} /> : (
            <ul className="space-y-2 text-xs">
              {ex.data?.exams.slice(0, 5).map((e) => <li key={e.course} className="flex justify-between"><span className="font-mono">{e.course}</span><Pill tone={e.daysFromNow <= 2 ? "bad" : e.daysFromNow <= 7 ? "warn" : "neutral"}>{inDays(e.daysFromNow)}</Pill></li>)}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
