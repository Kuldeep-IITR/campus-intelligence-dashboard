"use client";
import { useState } from "react";
import { useTool } from "@/lib/use-tool";
import { Card, ErrorNote, Pill, Skeleton, Stat } from "@/components/ui/primitives";
import type { StudentProfile } from "@/lib/student";

interface Exam { course: string; name: string; type: string; dateLabel: string; daysFromNow: number; time: string; venue: string }
interface ExamsOut { exams: Exam[]; nextExam: Exam | null }
interface CalOut { items: { title: string; type: string; startDate: string; endDate: string; startsInDays: number; ongoing: boolean }[] }
interface TtOut { day: string; classes: { slot: string; course: string; courseName: string; room: string; type?: string }[] }
interface ProfileOut { found: boolean; name?: string; program?: string; semester?: number; attendance?: { course: string; name: string; percent: number; status: string }[] }
interface HbOut { sections: { id: string; section: string; title: string; text: string }[] }

export function AcademicsPanel({ student }: { student: StudentProfile | null }) {
  const sid = student?.studentId;
  const [hbInput, setHbInput] = useState("");
  const [hbQuery, setHbQuery] = useState("attendance");
  const [day, setDay] = useState("today");
  const exams = useTool<ExamsOut>("academics", "get_exam_schedule", sid ? { student_id: sid } : {});
  const cal = useTool<CalOut>("academics", "get_academic_calendar");
  const tt = useTool<TtOut>("academics", "get_timetable", sid ? { day, student_id: sid } : { day });
  const profile = useTool<ProfileOut>("academics", "get_student_profile", { student_id: sid ?? "" }, { enabled: !!sid });
  const hb = useTool<HbOut>("academics", "search_handbook", { query: hbQuery });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <Card title={sid ? "My exam schedule" : "Exam schedule"} subtitle="academics › get_exam_schedule">
          {exams.loading && !exams.data ? <Skeleton lines={5} /> : exams.error ? <ErrorNote message={exams.error} /> : exams.data && (
            <>
              {exams.data.nextExam && (
                <div className="mb-3 grid grid-cols-3 gap-2">
                  <Stat label="Next exam" value={exams.data.nextExam.course} hint={exams.data.nextExam.name} />
                  <Stat label="In" value={exams.data.nextExam.daysFromNow === 0 ? "Today" : exams.data.nextExam.daysFromNow === 1 ? "Tomorrow" : `${exams.data.nextExam.daysFromNow} days`} hint={exams.data.nextExam.dateLabel} />
                  <Stat label="Venue" value={<span className="text-base">{exams.data.nextExam.venue}</span>} hint={exams.data.nextExam.time} />
                </div>
              )}
              <table className="w-full text-xs">
                <thead className="text-left text-muted"><tr><th className="py-1 font-medium">Course</th><th className="font-medium">Date</th><th className="font-medium">Time</th><th className="font-medium">Venue</th></tr></thead>
                <tbody>
                  {exams.data.exams.map((e) => (
                    <tr key={e.course} className="border-t border-line"><td className="py-1.5"><span className="font-mono">{e.course}</span> <span className="text-muted">{e.name}</span></td><td>{e.dateLabel}</td><td className="font-mono">{e.time}</td><td>{e.venue}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Timetable" subtitle="academics › get_timetable" action={
            <select value={day} onChange={(e) => setDay(e.target.value)} className="rounded-lg border border-line bg-bg px-2 py-1 text-xs outline-none">{["today", "tomorrow", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d) => <option key={d}>{d}</option>)}</select>
          }>
            {tt.loading && !tt.data ? <Skeleton /> : tt.error ? <ErrorNote message={tt.error} /> : (
              <ul className="space-y-1.5 text-xs">
                {tt.data?.classes.map((c, i) => <li key={i} className="flex justify-between gap-2"><span className="font-mono text-muted">{c.slot}</span><span className="flex-1 truncate">{c.courseName}</span><span className="text-muted">{c.room}{c.type === "lab" ? " · Lab" : ""}</span></li>)}
                {tt.data?.classes.length === 0 && <li className="text-muted">No classes on {tt.data.day}.</li>}
              </ul>
            )}
          </Card>
          <Card title="Academic calendar" subtitle="academics › get_academic_calendar">
            {cal.loading && !cal.data ? <Skeleton /> : cal.error ? <ErrorNote message={cal.error} /> : (
              <ul className="space-y-1.5 text-xs">
                {cal.data?.items.slice(0, 6).map((i) => <li key={i.title} className="flex justify-between gap-2"><span className="truncate">{i.title}</span><Pill tone={i.ongoing ? "accent" : i.type === "exam" ? "warn" : i.type === "holiday" ? "good" : "neutral"}>{i.ongoing ? "ongoing" : `in ${i.startsInDays}d`}</Pill></li>)}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <div className="space-y-4">
        <Card title="Attendance" subtitle="academics › get_student_profile">
          {!sid ? <p className="text-xs text-muted">Sign in to see your attendance.</p> : profile.loading && !profile.data ? <Skeleton /> : profile.error ? <ErrorNote message={profile.error} /> : profile.data?.found ? (
            <>
              <p className="mb-2 text-xs text-muted">{profile.data.program} · Sem {profile.data.semester}</p>
              <ul className="space-y-1.5">
                {profile.data.attendance!.map((a) => (
                  <li key={a.course} className="text-xs">
                    <div className="flex justify-between"><span className="font-mono">{a.course}</span><span className={a.percent >= 75 ? "text-emerald-300" : "text-rose-300"}>{a.percent}%</span></div>
                    <div className="mt-0.5 h-1.5 rounded bg-elev"><div className={`h-1.5 rounded ${a.percent >= 75 ? "bg-emerald-400" : "bg-rose-400"}`} style={{ width: `${a.percent}%` }} /></div>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="text-xs text-muted">Unknown enrollment number (try 23116048 or 23116032).</p>}
        </Card>
        <Card title="Handbook lookup" subtitle="academics › search_handbook">
          <form className="mb-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (hbInput.trim()) setHbQuery(hbInput.trim()); }}>
            <input value={hbInput} onChange={(e) => setHbInput(e.target.value)} placeholder="e.g. make-up exam, minor" className="flex-1 rounded-lg border border-line bg-bg px-2 py-1.5 text-xs outline-none focus:border-accent" />
            <button className="rounded-lg bg-accent px-3 text-xs font-medium text-white">Go</button>
          </form>
          {hb.loading && !hb.data ? <Skeleton /> : hb.error ? <ErrorNote message={hb.error} /> : (
            <ul className="space-y-2 text-xs">
              {hb.data?.sections.map((s) => <li key={s.id}><p className="font-medium">§{s.section} {s.title}</p><p className="text-muted">{s.text}</p></li>)}
              {hb.data?.sections.length === 0 && <li className="text-muted">Nothing found for “{hbQuery}”.</li>}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
