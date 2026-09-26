/**
 * Library MCP Server — tool definitions.
 *
 * This file owns the *domain logic*: what tools exist, what arguments they
 * accept and what they return. It knows nothing about HTTP; that lives in
 * index.ts. Keeping the two apart means the same McpServer could be exposed
 * over stdio (for Claude Desktop / Cursor) with zero changes here.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

// ── Data source ──────────────────────────────────────────────────────────────
// In production this would be a call into the real library portal / OPAC.
// Here we read JSON seed files so the server is self-contained and deployable.
const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data");
const loadJson = <T>(file: string): T => JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));

interface Book {
  id: string; title: string; author: string; isbn: string; subject: string;
  tags: string[]; totalCopies: number; availableCopies: number; shelf: string;
  year: number; nextDueInDays?: number;
}
interface Hours {
  name: string; location: string; contact: string;
  weekly: { day: string; open: string; close: string }[];
  readingRoom24x7: boolean; notes: string;
}
type Loans = Record<string, { bookId: string; issuedDaysAgo: number; dueInDays: number }[]>;

const books = loadJson<Book[]>("books.json");
const hours = loadJson<Hours>("hours.json");
const loans = loadJson<Loans>("loans.json");

// ── Helpers ──────────────────────────────────────────────────────────────────
const isoDate = (daysFromNow: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
};

/** Shape a book for output: derive availability + expected return date. */
const presentBook = (b: Book) => ({
  id: b.id,
  title: b.title,
  author: b.author,
  isbn: b.isbn,
  subject: b.subject,
  year: b.year,
  shelf: b.shelf,
  totalCopies: b.totalCopies,
  availableCopies: b.availableCopies,
  available: b.availableCopies > 0,
  expectedReturn: b.availableCopies === 0 && b.nextDueInDays !== undefined ? isoDate(b.nextDueInDays) : null,
});

/** Relevance scoring: exact title > tag/author/subject > partial word match. */
const scoreBook = (b: Book, q: string): number => {
  if (b.title.toLowerCase().includes(q)) return 100;
  if (b.tags.includes(q)) return 70;
  if (b.author.toLowerCase().includes(q) || b.subject.toLowerCase().includes(q)) return 60;

  // Fall back to word matching, but require most of the query to land. Without this
  // a query like "operating system concepts" drags in "Database System Concepts".
  const words = q.split(/\s+/).filter((w) => w.length > 2);
  if (words.length === 0) return 0;
  const hay = `${b.title} ${b.author} ${b.subject} ${b.tags.join(" ")}`.toLowerCase();
  const hits = words.filter((w) => hay.includes(w)).length;
  if (hits / words.length < 0.6) return 0;
  return hits * 10;
};

/** Every tool returns text (for the LLM) + structuredContent (for the UI). */
const result = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  structuredContent: data as Record<string, unknown>,
});

// ── Server factory ───────────────────────────────────────────────────────────
// We create a fresh McpServer per HTTP request (stateless mode), so this is a
// factory rather than a singleton.
export function createLibraryServer(): McpServer {
  const server = new McpServer({ name: "campusiq-library", version: "1.0.0" });

  server.registerTool(
    "search_books",
    {
      title: "Search books",
      description:
        "Search the campus library catalogue by title, author, subject, ISBN or topic keyword (e.g. 'machine learning', 'dsp', 'Strang'). Returns matching books with live availability and shelf location.",
      inputSchema: {
        query: z.string().describe("Free-text search: title, author, subject, ISBN or topic"),
        available_only: z.boolean().optional().describe("Only return books with at least one copy on the shelf"),
        limit: z.number().int().min(1).max(20).optional().describe("Max results (default 8)"),
      },
    },
    async ({ query, available_only, limit }) => {
      const q = query.trim().toLowerCase();
      const found = books
        .map((b) => ({ b, s: scoreBook(b, q) }))
        .filter((x) => x.s > 0)
        .sort((a, b) => b.s - a.s)
        .map((x) => x.b);
      const matches = available_only ? found.filter((b) => b.availableCopies > 0) : found;
      // A title that exists but is fully issued must never look like "not in the catalogue",
      // so anything the availability filter removed is reported separately with its due date.
      const issued = available_only ? found.filter((b) => b.availableCopies === 0) : [];

      let hint: string | undefined;
      if (found.length === 0) hint = "No matches. Try a broader keyword or the subject name (e.g. 'Computer Science').";
      else if (issued.length > 0) hint = `${issued.length} matching title(s) are in the catalogue but fully issued — see checkedOut for expected return dates.`;

      return result({
        query,
        total: matches.length,
        books: matches.slice(0, limit ?? 8).map(presentBook),
        checkedOut: issued.length > 0 ? issued.slice(0, 5).map(presentBook) : undefined,
        hint,
      });
    },
  );

  server.registerTool(
    "get_book_details",
    {
      title: "Get book details",
      description: "Get full details and current availability of one book by its ID (e.g. LIB-004) or exact-ish title.",
      inputSchema: {
        book_id: z.string().optional().describe("Book ID like LIB-004"),
        title: z.string().optional().describe("Title to look up if ID unknown"),
      },
    },
    async ({ book_id, title }) => {
      const book =
        (book_id && books.find((b) => b.id.toLowerCase() === book_id.toLowerCase())) ||
        (title && books.find((b) => b.title.toLowerCase().includes(title.toLowerCase())));
      if (!book) return result({ found: false, message: "No such book in the catalogue." });
      return result({ found: true, book: presentBook(book) });
    },
  );

  server.registerTool(
    "get_library_hours",
    {
      title: "Library hours",
      description: "Get the library's weekly opening hours, whether it is open right now, and today's closing time.",
      inputSchema: {},
    },
    async () => {
      const now = new Date();
      const dayName = now.toLocaleDateString("en-IN", { weekday: "long", timeZone: "Asia/Kolkata" });
      const today = hours.weekly.find((h) => h.day === dayName)!;
      const hhmm = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
      const openNow = hhmm >= today.open && hhmm < today.close;
      return result({
        name: hours.name,
        location: hours.location,
        contact: hours.contact,
        today: { ...today, isOpenNow: openNow, currentTime: hhmm },
        weekly: hours.weekly,
        readingRoom24x7: hours.readingRoom24x7,
        notes: hours.notes,
      });
    },
  );

  server.registerTool(
    "get_student_loans",
    {
      title: "Student's issued books",
      description: "List the books currently issued to a student, with due dates and any overdue fine (₹5/day). Requires the student's enrollment number.",
      inputSchema: { student_id: z.string().describe("Enrollment number, e.g. 23116048") },
    },
    async ({ student_id }) => {
      const mine = loans[student_id] ?? [];
      const items = mine.map((l) => {
        const book = books.find((b) => b.id === l.bookId)!;
        const overdueDays = Math.max(0, -l.dueInDays);
        return {
          bookId: book.id,
          title: book.title,
          issuedOn: isoDate(-l.issuedDaysAgo),
          dueOn: isoDate(l.dueInDays),
          status: overdueDays > 0 ? "OVERDUE" : l.dueInDays <= 2 ? "DUE SOON" : "OK",
          fine: overdueDays * 5,
        };
      });
      return result({
        studentId: student_id,
        count: items.length,
        totalFine: items.reduce((s, i) => s + i.fine, 0),
        loans: items,
      });
    },
  );

  return server;
}
