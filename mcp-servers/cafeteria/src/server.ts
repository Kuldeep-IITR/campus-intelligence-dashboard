/**
 * Cafeteria MCP Server — tool definitions.
 * Simulates the mess/canteen data source: weekly menu, live open/closed status,
 * crowd estimate and the other food outlets on campus.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data");
const loadJson = <T>(file: string): T => JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));

type Meal = "breakfast" | "lunch" | "snacks" | "dinner";
const MEALS: Meal[] = ["breakfast", "lunch", "snacks", "dinner"];
interface MenuData {
  mess: string;
  mealTimings: Record<Meal, { start: string; end: string }>;
  weekly: Record<string, Record<Meal, string[]>>;
  dietaryTags: Record<string, string[]>;
}
interface Outlet { id: string; name: string; location: string; hours: string; specialities: string[]; avgPrice: number; acceptsUPI: boolean }

const menu = loadJson<MenuData>("menu.json");
const outlets = loadJson<Outlet[]>("outlets.json");

// ── Time helpers (campus is in IST) ─────────────────────────────────────────
const TZ = "Asia/Kolkata";
const nowIST = () => {
  const now = new Date();
  return {
    day: now.toLocaleDateString("en-IN", { weekday: "long", timeZone: TZ }),
    hhmm: now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ }),
    hour: Number(now.toLocaleTimeString("en-GB", { hour: "2-digit", hour12: false, timeZone: TZ })),
  };
};
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const resolveDay = (day?: string): string => {
  if (!day || day.toLowerCase() === "today") return nowIST().day;
  if (day.toLowerCase() === "tomorrow") return DAYS[(DAYS.indexOf(nowIST().day) + 1) % 7];
  const hit = DAYS.find((d) => d.toLowerCase().startsWith(day.toLowerCase().slice(0, 3)));
  return hit ?? nowIST().day;
};

/**
 * Crowd model: deterministic function of the clock so the demo is stable but
 * "feels" live — peaks 15 min into each meal window.
 */
const crowdEstimate = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = h * 60 + m;
  for (const meal of MEALS) {
    const [sh, sm] = menu.mealTimings[meal].start.split(":").map(Number);
    const [eh, em] = menu.mealTimings[meal].end.split(":").map(Number);
    const s = sh * 60 + sm, e = eh * 60 + em;
    if (t >= s && t < e) {
      const frac = (t - s) / (e - s);
      const level = frac < 0.15 ? "moderate" : frac < 0.55 ? "high" : "low";
      const waitMin = level === "high" ? 12 : level === "moderate" ? 6 : 2;
      return { currentMeal: meal, level, estimatedWaitMinutes: waitMin };
    }
  }
  return { currentMeal: null, level: "closed", estimatedWaitMinutes: 0 };
};

const withTags = (dish: string) => ({ dish, tags: menu.dietaryTags[dish] ?? ["veg"] });

const result = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  structuredContent: data as Record<string, unknown>,
});

export function createCafeteriaServer(): McpServer {
  const server = new McpServer({ name: "campusiq-cafeteria", version: "1.0.0" });

  server.registerTool(
    "get_menu",
    {
      title: "Get mess menu",
      description: "Get the mess menu for a day ('today', 'tomorrow', or a weekday name) and optionally a single meal. Includes meal timings and dietary tags (veg/non-veg/egg/jain-friendly).",
      inputSchema: {
        day: z.string().optional().describe("'today' (default), 'tomorrow' or weekday e.g. 'Friday'"),
        meal: z.enum(["breakfast", "lunch", "snacks", "dinner"]).optional().describe("Restrict to one meal"),
      },
    },
    async ({ day, meal }) => {
      const d = resolveDay(day);
      const dayMenu = menu.weekly[d];
      const meals = (meal ? [meal] : MEALS).map((m) => ({
        meal: m,
        timing: menu.mealTimings[m],
        items: dayMenu[m].map(withTags),
      }));
      return result({ mess: menu.mess, day: d, meals });
    },
  );

  server.registerTool(
    "get_cafeteria_status",
    {
      title: "Live mess status",
      description: "Is the mess open right now? Returns current meal being served, crowd level, estimated queue wait and the next meal timing.",
      inputSchema: {},
    },
    async () => {
      const { day, hhmm } = nowIST();
      const crowd = crowdEstimate(hhmm);
      const [h, m] = hhmm.split(":").map(Number);
      const t = h * 60 + m;
      const next = MEALS.find((meal) => {
        const [sh, sm] = menu.mealTimings[meal].start.split(":").map(Number);
        return sh * 60 + sm > t;
      });
      return result({
        mess: menu.mess,
        day,
        currentTime: hhmm,
        isOpen: crowd.currentMeal !== null,
        currentMeal: crowd.currentMeal,
        crowdLevel: crowd.level,
        estimatedWaitMinutes: crowd.estimatedWaitMinutes,
        nextMeal: next ? { meal: next, startsAt: menu.mealTimings[next].start, items: menu.weekly[day][next] } : { meal: "breakfast", startsAt: menu.mealTimings.breakfast.start, note: "tomorrow" },
      });
    },
  );

  server.registerTool(
    "search_menu",
    {
      title: "Search weekly menu",
      description: "Find which day(s) and meal(s) a dish or dietary tag appears in this week's menu, e.g. 'biryani', 'paneer', 'non-veg', 'jain'.",
      inputSchema: { query: z.string().describe("Dish name or dietary tag") },
    },
    async ({ query }) => {
      const q = query.toLowerCase();
      const hits: { day: string; meal: Meal; dish: string; tags: string[] }[] = [];
      for (const [day, meals] of Object.entries(menu.weekly)) {
        for (const meal of MEALS) {
          for (const dish of meals[meal]) {
            const tags = menu.dietaryTags[dish] ?? ["veg"];
            if (dish.toLowerCase().includes(q) || tags.some((t) => t.includes(q))) hits.push({ day, meal, dish, tags });
          }
        }
      }
      return result({ query, total: hits.length, matches: hits });
    },
  );

  server.registerTool(
    "list_food_outlets",
    {
      title: "Campus food outlets",
      description: "List other food outlets on campus (kiosks, night canteen, juice corner) with location, hours, specialities and whether they are open now.",
      inputSchema: { open_now: z.boolean().optional().describe("Only outlets open at this moment") },
    },
    async ({ open_now }) => {
      const { hhmm } = nowIST();
      const isOpen = (hours: string) => {
        const [a, b] = hours.split("–");
        return b < a ? hhmm >= a || hhmm < b : hhmm >= a && hhmm < b; // handles overnight ranges
      };
      let list = outlets.map((o) => ({ ...o, isOpenNow: isOpen(o.hours) }));
      if (open_now) list = list.filter((o) => o.isOpenNow);
      return result({ currentTime: hhmm, outlets: list });
    },
  );

  return server;
}
