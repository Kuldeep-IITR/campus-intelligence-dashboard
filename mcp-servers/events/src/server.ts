/**
 * Events MCP Server — tool definitions.
 * Simulates the club/fest calendar (in real life: a Google Calendar feed).
 * Event dates are stored as offsets from "today" so the demo data is always
 * current when the server starts.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data");
const loadJson = <T>(file: string): T => JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));

const CATEGORIES = ["workshop", "fest", "competition", "talk", "sports", "cultural", "social"] as const;
type Category = (typeof CATEGORIES)[number];
interface RawEvent {
  id: string; title: string; club: string; category: Category; daysFromNow: number; time: string;
  venue: string; description: string; registrationUrl: string | null; tags: string[]; featured?: boolean;
}
interface Club { id: string; name: string; fullName: string; domain: string; contact: string; meets: string }

const rawEvents = loadJson<RawEvent[]>("events.json");
const clubs = loadJson<Club[]>("clubs.json");

const TZ = "Asia/Kolkata";
const dateOffset = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return {
    iso: d.toISOString().slice(0, 10),
    label: d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: TZ }),
  };
};

/** Materialise an event: convert day offset to a real date + human label. */
const present = (e: RawEvent) => {
  const { iso, label } = dateOffset(e.daysFromNow);
  const when = e.daysFromNow === 0 ? "today" : e.daysFromNow === 1 ? "tomorrow" : e.daysFromNow < 0 ? "past" : `in ${e.daysFromNow} days`;
  const { daysFromNow, ...rest } = e;
  return { ...rest, date: iso, dateLabel: label, when, daysFromNow, isPast: daysFromNow < 0, featured: e.featured ?? false };
};

const result = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  structuredContent: data as Record<string, unknown>,
});

export function createEventsServer(): McpServer {
  const server = new McpServer({ name: "campusiq-events", version: "1.0.0" });

  server.registerTool(
    "list_upcoming_events",
    {
      title: "Upcoming events",
      description:
        "List upcoming campus events sorted by date. Omit 'category' to get events of ALL categories in one call — only pass it when the user asks for one specific kind. Can also filter by club or by a window of days ahead (default 14).",
      inputSchema: {
        category: z.enum(CATEGORIES).optional().describe("Optional. Leave unset for all categories."),
        club: z.string().optional().describe("Organising club/society name, e.g. 'MARS'"),
        days_ahead: z.number().int().min(0).max(60).optional().describe("Only events within N days from today (default 14)"),
        featured_only: z.boolean().optional(),
      },
    },
    async ({ category, club, days_ahead, featured_only }) => {
      const horizon = days_ahead ?? 14;
      let list = rawEvents.filter((e) => e.daysFromNow >= 0 && e.daysFromNow <= horizon);
      if (category) list = list.filter((e) => e.category === category);
      if (club) list = list.filter((e) => e.club.toLowerCase().includes(club.toLowerCase()));
      if (featured_only) list = list.filter((e) => e.featured);
      list.sort((a, b) => a.daysFromNow - b.daysFromNow);
      return result({ today: dateOffset(0).iso, horizonDays: horizon, total: list.length, events: list.map(present) });
    },
  );

  server.registerTool(
    "search_events",
    {
      title: "Search events",
      description: "Full-text search over event titles, descriptions, tags and clubs — e.g. 'hackathon', 'robotics', 'placement'. Includes past events (flagged).",
      inputSchema: { query: z.string().describe("Keyword to search for") },
    },
    async ({ query }) => {
      const q = query.toLowerCase();
      const hits = rawEvents
        .filter((e) => [e.title, e.description, e.club, ...e.tags].some((s) => s.toLowerCase().includes(q)))
        .sort((a, b) => a.daysFromNow - b.daysFromNow);
      return result({ query, total: hits.length, events: hits.map(present) });
    },
  );

  server.registerTool(
    "get_event_details",
    {
      title: "Event details",
      description: "Get full details of one event by its ID (e.g. EVT-103), including venue, time and registration link.",
      inputSchema: { event_id: z.string() },
    },
    async ({ event_id }) => {
      const e = rawEvents.find((x) => x.id.toLowerCase() === event_id.toLowerCase());
      return result(e ? { found: true, event: present(e) } : { found: false, message: "No event with that ID." });
    },
  );

  server.registerTool(
    "list_clubs",
    {
      title: "Clubs & societies",
      description: "List student clubs and societies with their domain (Tech/Cultural/Sports/Social/Business), contact and meeting schedule.",
      inputSchema: { domain: z.string().optional().describe("Filter by domain, e.g. 'Tech'") },
    },
    async ({ domain }) => {
      const list = domain ? clubs.filter((c) => c.domain.toLowerCase() === domain.toLowerCase()) : clubs;
      return result({ total: list.length, clubs: list });
    },
  );

  return server;
}
