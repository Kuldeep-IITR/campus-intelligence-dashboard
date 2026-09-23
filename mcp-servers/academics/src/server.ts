/**
 * Academics MCP Server — tool definitions.
 * Simulates the academic section: exam schedule, calendar, course syllabi,
 * timetable and a searchable "handbook" (the giant PDF from the problem
 * statement, chunked into sections so the AI can look things up).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data");
const loadJson = <T>(file: string): T => JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));

interface Course {
  code: string; name: string; credits: number; dept: string; instructor: string; syllabus: string[];
  textbook: string; examDaysFromNow: number; examTime: string; examVenue: string; examType: string;
}
interface Student { name: string; program: string; semester: number; courses: string[]; attendance: Record<string, number> }
interface Slot { slot: string; course: string; room: string; type?: string }
interface CalendarItem { title: string; daysFromNow: number; durationDays: number; type: string }
interface Policy { id: string; section: string; title: string; keywords: string[]; text: string }

const courses = loadJson<Course[]>("courses.json");
const students = loadJson<Record<string, Student>>("students.json");
const timetable = loadJson<Record<string, Slot[]>>("timetable.json");
const calendar = loadJson<CalendarItem[]>("calendar.json");
const handbook = loadJson<Policy[]>("handbook.json");

const TZ = "Asia/Kolkata";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const todayName = () => new Date().toLocaleDateString("en-IN", { weekday: "long", timeZone: TZ });
const dateOffset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return { iso: d.toISOString().slice(0, 10), label: d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }) };
};
const findCourse = (code: string) => courses.find((c) => c.code.toLowerCase() === code.toLowerCase() || c.name.toLowerCase().includes(code.toLowerCase()));

const presentExam = (c: Course) => ({
  course: c.code,
  name: c.name,
  type: c.examType,
  date: dateOffset(c.examDaysFromNow).iso,
  dateLabel: dateOffset(c.examDaysFromNow).label,
  daysFromNow: c.examDaysFromNow,
  time: c.examTime,
  venue: c.examVenue,
});

const result = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  structuredContent: data as Record<string, unknown>,
});

export function createAcademicsServer(): McpServer {
  const server = new McpServer({ name: "campusiq-academics", version: "1.0.0" });

  server.registerTool(
    "get_exam_schedule",
    {
      title: "Exam schedule",
      description: "Get upcoming exam dates, times and venues. Filter by a course code/name (e.g. 'CSN-232' or 'Operating Systems') or by a student's enrollment number to get only their exams, with a countdown.",
      inputSchema: {
        course: z.string().optional().describe("Course code or name"),
        student_id: z.string().optional().describe("Enrollment number to personalise"),
      },
    },
    async ({ course, student_id }) => {
      let list = courses;
      if (student_id && students[student_id]) list = list.filter((c) => students[student_id].courses.includes(c.code));
      if (course) { const c = findCourse(course); list = c ? [c] : []; }
      const exams = list.map(presentExam).sort((a, b) => a.daysFromNow - b.daysFromNow);
      return result({ today: dateOffset(0).iso, studentId: student_id ?? null, total: exams.length, exams, nextExam: exams.find((e) => e.daysFromNow >= 0) ?? null });
    },
  );

  server.registerTool(
    "get_course_info",
    {
      title: "Course info & syllabus",
      description: "Get a course's instructor, credits, textbook and full syllabus topic list by course code or name.",
      inputSchema: { course: z.string().describe("Course code (CSN-201) or name (Data Structures)") },
    },
    async ({ course }) => {
      const c = findCourse(course);
      if (!c) return result({ found: false, message: "Course not found.", availableCourses: courses.map((x) => `${x.code} ${x.name}`) });
      return result({ found: true, course: { code: c.code, name: c.name, credits: c.credits, dept: c.dept, instructor: c.instructor, textbook: c.textbook, syllabus: c.syllabus, exam: presentExam(c) } });
    },
  );

  server.registerTool(
    "get_academic_calendar",
    {
      title: "Academic calendar",
      description: "Key academic dates: exam periods, holidays, add/drop deadlines, registration windows, semester end. Upcoming only by default.",
      inputSchema: { include_past: z.boolean().optional() },
    },
    async ({ include_past }) => {
      const items = calendar
        .filter((i) => include_past || i.daysFromNow + i.durationDays - 1 >= 0)
        .map((i) => ({
          title: i.title, type: i.type,
          startDate: dateOffset(i.daysFromNow).iso, endDate: dateOffset(i.daysFromNow + i.durationDays - 1).iso,
          startsInDays: i.daysFromNow, ongoing: i.daysFromNow <= 0 && i.daysFromNow + i.durationDays - 1 >= 0,
        }))
        .sort((a, b) => a.startsInDays - b.startsInDays);
      return result({ today: dateOffset(0).iso, items });
    },
  );

  server.registerTool(
    "get_timetable",
    {
      title: "Class timetable",
      description: "Get the class timetable for a day ('today', 'tomorrow' or weekday). Optionally pass a student's enrollment number to see only their courses.",
      inputSchema: {
        day: z.string().optional().describe("'today' (default), 'tomorrow' or weekday"),
        student_id: z.string().optional(),
      },
    },
    async ({ day, student_id }) => {
      let d = todayName();
      if (day && day.toLowerCase() === "tomorrow") d = DAYS[(DAYS.indexOf(d) + 1) % 7];
      else if (day && day.toLowerCase() !== "today") d = DAYS.find((x) => x.toLowerCase().startsWith(day.toLowerCase().slice(0, 3))) ?? d;
      let slots = timetable[d] ?? [];
      const st = student_id ? students[student_id] : undefined;
      if (st) slots = slots.filter((s) => st.courses.includes(s.course));
      const enriched = slots.map((s) => ({ ...s, courseName: courses.find((c) => c.code === s.course)?.name ?? s.course }));
      return result({ day: d, studentId: student_id ?? null, classes: enriched, note: enriched.length === 0 ? "No classes scheduled." : undefined });
    },
  );

  server.registerTool(
    "get_student_profile",
    {
      title: "Student profile & attendance",
      description: "Get a student's programme, semester, registered courses and per-course attendance %, flagging courses below the 75% requirement.",
      inputSchema: { student_id: z.string() },
    },
    async ({ student_id }) => {
      const st = students[student_id];
      if (!st) return result({ found: false, message: "Unknown enrollment number." });
      const attendance = st.courses.map((code) => ({
        course: code, name: courses.find((c) => c.code === code)?.name, percent: st.attendance[code],
        status: st.attendance[code] >= 75 ? "OK" : st.attendance[code] >= 65 ? "SHORT — condonation possible" : "DEBARRED",
      }));
      return result({ found: true, studentId: student_id, name: st.name, program: st.program, semester: st.semester, attendance, atRisk: attendance.filter((a) => a.percent < 75).map((a) => a.course) });
    },
  );

  server.registerTool(
    "search_handbook",
    {
      title: "Search academic handbook",
      description: "Search the academic rules handbook (attendance, grading, make-up exams, add/drop, plagiarism, minors, exchange, hostel/mess rules). Returns the matching sections verbatim.",
      inputSchema: { query: z.string().describe("Topic or question, e.g. 'attendance requirement', 'mess rebate'") },
    },
    async ({ query }) => {
      const words = query.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const hits = handbook
        .map((p) => ({ p, score: words.reduce((s, w) => s + (p.keywords.some((k) => k.includes(w)) ? 3 : 0) + (p.title.toLowerCase().includes(w) ? 2 : 0) + (p.text.toLowerCase().includes(w) ? 1 : 0), 0) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((x) => x.p);
      return result({ query, total: hits.length, sections: hits });
    },
  );

  return server;
}
