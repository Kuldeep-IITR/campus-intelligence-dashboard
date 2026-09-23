/**
 * Registry of the independent MCP servers that make up the campus.
 *
 * Adding a new data source (e.g. hostel, transport) = deploy another MCP
 * server and add one entry here. Nothing else in the app hard-codes tools:
 * they are discovered at runtime via MCP `tools/list`.
 */
export type ServerId = "library" | "cafeteria" | "events" | "academics";

export interface ServerMeta {
  id: ServerId;
  label: string;
  description: string;
  url: string;      // base URL of the MCP server (…/mcp is appended)
  emoji: string;
  color: string;    // tailwind colour key used by the UI
}

const env = (key: string, fallback: string) => process.env[key] || fallback;

export const SERVERS: Record<ServerId, ServerMeta> = {
  library: {
    id: "library",
    label: "Library",
    description: "Catalogue search, availability, hours, issued books",
    url: env("LIBRARY_MCP_URL", "http://localhost:3001"),
    emoji: "📚",
    color: "sky",
  },
  cafeteria: {
    id: "cafeteria",
    label: "Cafeteria",
    description: "Mess menu, live status & crowd, food outlets",
    url: env("CAFETERIA_MCP_URL", "http://localhost:3002"),
    emoji: "🍽️",
    color: "amber",
  },
  events: {
    id: "events",
    label: "Events",
    description: "Club events, fests, workshops, competitions",
    url: env("EVENTS_MCP_URL", "http://localhost:3003"),
    emoji: "📅",
    color: "violet",
  },
  academics: {
    id: "academics",
    label: "Academics",
    description: "Exams, timetable, syllabus, calendar, handbook",
    url: env("ACADEMICS_MCP_URL", "http://localhost:3004"),
    emoji: "🎓",
    color: "emerald",
  },
};

export const SERVER_IDS = Object.keys(SERVERS) as ServerId[];
export const isServerId = (s: string): s is ServerId => s in SERVERS;
