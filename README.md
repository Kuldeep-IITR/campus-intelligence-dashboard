# CampusIQ — Unified Campus Intelligence Dashboard with AI Assistant

> **MARS Open Projects 2026 · Web Development · Problem Statement 1**

One dashboard for the library, mess, club events and academics — plus an AI assistant that answers natural-language questions by querying **independent MCP (Model Context Protocol) servers in real time**. No scrapers, no central database: every answer is fetched live from the system that owns the data.

**Live demo:** _add your Vercel URL here_ · **Demo video:** _add your YouTube/Drive link here_

---

## Table of contents
1. [The problem](#1-the-problem)
2. [The solution](#2-the-solution)
3. [Architecture](#3-architecture)
4. [How a question is answered (the agent loop)](#4-how-a-question-is-answered)
5. [Tech stack — and why](#5-tech-stack--and-why)
6. [Features](#6-features)
7. [MCP servers & tool catalogue](#7-mcp-servers--tool-catalogue)
8. [Project structure](#8-project-structure)
9. [Run locally](#9-run-locally)
10. [Deploy (Render + Vercel)](#10-deploy)
11. [Sample queries](#11-sample-queries)
12. [Adding a new campus data source](#12-adding-a-new-campus-data-source)
13. [Design decisions & trade-offs](#13-design-decisions--trade-offs)

---

## 1. The problem

Campus data is scattered: the library has its own portal, the mess menu is a PDF, club events live on Google Calendar, and academic rules are buried in a 200-page handbook. A student who wants to know *"is the OS textbook available, and what's for dinner?"* has to visit five different systems.

## 2. The solution

**CampusIQ** puts every system behind a common interface — the **Model Context Protocol** — and puts an LLM in front of them:

* Each campus system is wrapped as an **independent MCP server** that exposes *tools* (e.g. `search_books`, `get_menu`, `list_upcoming_events`, `search_handbook`).
* The **AI assistant (Gemini)** discovers those tools at runtime, decides which ones a question needs, calls them, and composes an answer — often across several servers in one go.
* The **dashboard** shows the same live data as panels, and a **tool trace** in the chat shows exactly which server answered what.

Because each server is independent, one system going down only affects its own panel; the rest of the dashboard and the assistant keep working.

## 3. Architecture

```
                         ┌──────────────────────────────────────────────┐
                         │      Next.js 16 app  (Vercel)                │
   Browser ───────────►  │  ┌──────────────┐    ┌──────────────────┐   │
   dashboard + chat      │  │ Dashboard UI │    │ /api/chat        │   │
                         │  │ (React 19)   │    │ Gemini agent loop│   │
                         │  └──────┬───────┘    └────────┬─────────┘   │
                         │         │ /api/mcp/call         │ MCP client │
                         │         ▼                       ▼            │
                         │      ┌──────────────────────────────┐        │
                         │      │  MCP client (Streamable HTTP)│        │
                         │      └───┬───────┬────────┬────────┬┘        │
                         └──────────┼───────┼────────┼────────┼─────────┘
                                    │       │        │        │   JSON-RPC over HTTP
                        ┌───────────▼┐ ┌────▼─────┐ ┌▼───────┐ ┌▼──────────┐
                        │ Library    │ │Cafeteria │ │ Events │ │ Academics │   4 independent
                        │ MCP server │ │MCP server│ │MCP srv │ │ MCP server│   Node processes
                        │ :3001      │ │ :3002    │ │ :3003  │ │ :3004     │   (Render)
                        └────────────┘ └──────────┘ └────────┘ └───────────┘
                          catalogue,     menu, live    calendar,   exams, timetable,
                          hours, loans   status, outlets clubs      syllabus, handbook
```

Three layers, cleanly separated:

| Layer | Responsibility | Talks to |
|---|---|---|
| **MCP servers** (`mcp-servers/*`) | Own one data source each. Expose tools with typed input schemas. Know nothing about the UI or the AI. | Their own data (JSON seed here; a real portal/DB/Google Calendar in production) |
| **Orchestrator** (`frontend/src/lib`) | MCP client + Gemini agent loop. Discovers tools, routes calls, streams progress. | All MCP servers, Gemini API |
| **Dashboard UI** (`frontend/src/components`) | Panels per domain + chat. Every panel is just a view over MCP tools. | `/api/mcp/call`, `/api/chat`, `/api/servers` |

## 4. How a question is answered

Example: *"I have an OS exam tomorrow — what topics does it cover and is the textbook available?"*

```
 1. POST /api/chat  { messages, student }
 2. discoverTools()   → tools/list on all 4 servers (cached 60 s)   18 tools found
 3. Gemini ← system prompt + tools as function declarations + conversation
 4. Gemini → functionCall academics__get_course_info {course:"Operating Systems"}
            functionCall library__search_books      {query:"Operating System Concepts"}
 5. Both calls executed IN PARALLEL via MCP tools/call  (UI shows them live)
 6. Results → Gemini (functionResponse parts)
 7. Gemini → final Markdown answer  ("Your OS mid-term covers … The textbook has 0 of 5 copies, expected back on …")
 8. Stream events to the browser as NDJSON: status / tool_call / tool_result / text / done
```

Key points about the loop (`frontend/src/lib/ai/agent.ts`):

* **Tools are never hard-coded in the frontend.** They are discovered via MCP `tools/list`, namespaced as `<server>__<tool>`, and their JSON Schema is passed straight to Gemini (`parametersJsonSchema`). Add a tool to a server → the AI can use it immediately.
* **Multi-step, multi-server.** The loop runs until Gemini stops requesting tools (max 6 steps). Several calls in one step run in parallel.
* **Graceful degradation.** A server that is down is reported to the model in the system prompt and any failed call returns `{error}` — the assistant says so and answers what it can.
* **Model fallback.** On `429`/`404` it falls through `GEMINI_MODEL` (e.g. `gemini-2.5-flash → gemini-2.5-flash-lite → gemini-2.0-flash`) so a free-tier key keeps working.
* **Personalisation.** If the student is "signed in" (enrollment number stored in the browser), the ID is injected into the system prompt so *"my exams"* / *"my books"* just work.

## 5. Tech stack — and why

| Layer | Technology | Why this choice |
|---|---|---|
| Frontend framework | **Next.js 16** (App Router) + **React 19** + **TypeScript** | One deployable that serves the UI *and* hosts the orchestrator as Route Handlers, so API keys never reach the browser. Vercel-native. |
| Styling | **Tailwind CSS v4** | Utility-first, design tokens via `@theme`, tiny CSS output, no runtime. |
| Icons / Markdown | `lucide-react`, `react-markdown` | Lightweight, tree-shakeable icons; render the assistant's Markdown answers safely. |
| MCP protocol | **`@modelcontextprotocol/sdk`** (official TypeScript SDK) | Real MCP — `initialize`, `tools/list`, `tools/call` over **Streamable HTTP**. The same servers plug into Claude Desktop, Cursor or any MCP host. |
| MCP server hosting | **Node.js 20+** + **Express 5** | Small, fast, one process per server. Stateless transport = trivial to scale/redeploy. |
| Tool input validation | **Zod 4** | Schemas are written once in TypeScript; the SDK converts them to JSON Schema for the LLM and validates incoming arguments at runtime. |
| LLM | **Google Gemini** via `@google/genai` | Free tier, strong native function calling, accepts JSON Schema for tools directly. Model list is configurable. |
| Streaming | NDJSON over `ReadableStream` | Simple, framework-free way to show tool activity live in the chat. |
| Hosting | **Vercel** (frontend) + **Render** (4 MCP services, via `render.yaml` blueprint) | Both free tiers; independent deploy per server matches the "independent MCP servers" requirement. |

### A note on "real" MCP

MCP is a JSON-RPC 2.0 protocol. A client first sends `initialize` (capability negotiation), then can call `tools/list` to discover tools (name, description, input JSON Schema) and `tools/call` to execute one. Our servers implement the **Streamable HTTP** transport: a single `POST /mcp` endpoint that accepts JSON-RPC requests and returns either JSON or an SSE stream. Running in *stateless* mode means no session bookkeeping is needed, which is ideal for free-tier hosting that may cold-start.

## 6. Features

* **Unified dashboard** — Overview, Library, Cafeteria, Events, Academics and an MCP Servers page, all reading live from the servers.
* **AI assistant** — natural-language questions, multi-server answers, Markdown formatting, conversation memory.
* **Tool transparency** — every answer shows which server/tool fired, with arguments, latency and a result preview.
* **Live status** — the MCP Servers page performs a full MCP handshake on each server and shows latency + advertised tools.
* **Personalisation (optional feature from the PS)** — "sign in" with an enrollment number to get *your* exams, attendance and issued books; the AI uses it automatically.
* **Resilience** — servers fail independently; the assistant explains outages instead of hallucinating.
* **Live-feeling data** — mess status/crowd derived from the clock, event and exam dates relative to today, library "open now" from real hours.

## 7. MCP servers & tool catalogue

| Server | Port | Tools |
|---|---|---|
| 📚 **Library** | 3001 | `search_books`, `get_book_details`, `get_library_hours`, `get_student_loans` |
| 🍽️ **Cafeteria** | 3002 | `get_menu`, `get_cafeteria_status`, `search_menu`, `list_food_outlets` |
| 📅 **Events** | 3003 | `list_upcoming_events`, `search_events`, `get_event_details`, `list_clubs` |
| 🎓 **Academics** | 3004 | `get_exam_schedule`, `get_course_info`, `get_academic_calendar`, `get_timetable`, `get_student_profile`, `search_handbook` |

Every server also exposes `GET /health` for uptime checks. Each tool returns both `content` (text for the LLM) and `structuredContent` (typed JSON for the UI).

Demo student IDs: `23116048` (ECE) and `23116032` (CSE).

## 8. Project structure

```
campusiq/
├── frontend/                          Next.js 16 app (UI + orchestrator)
│   ├── src/app/
│   │   ├── page.tsx                   Dashboard shell (sidebar, header, panels, chat drawer)
│   │   ├── layout.tsx · globals.css   Root layout, fonts, design tokens
│   │   └── api/
│   │       ├── chat/route.ts          POST — streams the agent loop as NDJSON
│   │       ├── mcp/call/route.ts      POST — generic MCP tool proxy for panels
│   │       └── servers/route.ts       GET  — health of every MCP server
│   ├── src/lib/
│   │   ├── mcp/registry.ts            The 4 servers (URLs from env)
│   │   ├── mcp/client.ts              discoverTools / callTool / probeServer
│   │   ├── ai/agent.ts                Gemini agentic loop (async generator)
│   │   ├── use-tool.ts                React hook: call an MCP tool from a panel
│   │   └── student.ts                 Enrollment "sign-in" store (localStorage)
│   ├── src/components/
│   │   ├── dashboard/                 Overview, Library, Cafeteria, Events, Academics, Servers, Sidebar, Header
│   │   ├── chat/ChatPanel.tsx         Streaming chat + tool trace
│   │   └── ui/primitives.tsx          Card, Pill, Stat, Skeleton…
│   └── .env.example
├── mcp-servers/
│   ├── library/     ├── src/index.ts   HTTP host (Express + StreamableHTTPServerTransport)
│   ├── cafeteria/   ├── src/server.ts  McpServer + registerTool(...) — the domain logic
│   ├── events/      └── data/*.json    Seed data (stand-in for the real system)
│   └── academics/
├── scripts/mcp-smoke-test.mjs         Talks to all servers with the official MCP client
├── render.yaml                        Render blueprint: 4 independent web services
└── package.json                       Root scripts: install:all, dev, build, test:mcp
```

## 9. Run locally

**Prerequisites:** Node.js ≥ 20, npm, a free Gemini API key from <https://aistudio.google.com/app/apikey>.

```bash
git clone <your-repo-url> campusiq && cd campusiq

# 1. install everything (root + 4 servers + frontend)
npm install && npm run install:all

# 2. configure the frontend
cp frontend/.env.example frontend/.env.local
#    → open frontend/.env.local and paste your GEMINI_API_KEY

# 3. run all 5 processes with one command
npm run dev
```

Open **http://localhost:3000**. The MCP servers listen on `:3001–:3004`.

Useful extras:

```bash
npm run dev:servers   # only the 4 MCP servers
npm run test:mcp      # smoke-test every server with the official MCP client
npm run build         # compile servers (tsc) + build the Next.js app
```

You can also point any MCP-compatible host at a server, e.g. in Claude Desktop / Cursor add `http://localhost:3001/mcp` as a Streamable HTTP server and it will list the library tools.

## 10. Deploy

### A. MCP servers → Render (free)

1. Push the repo to GitHub.
2. Render dashboard → **New + → Blueprint** → select the repo. `render.yaml` creates four services (`campusiq-library-mcp`, `…-cafeteria-mcp`, `…-events-mcp`, `…-academics-mcp`).
3. Note the four URLs, e.g. `https://campusiq-library-mcp.onrender.com`.

> Free Render services sleep after 15 min idle and take ~30 s to wake. The dashboard tolerates this (12 s timeouts, "offline" badges); for the demo video, hit `/health` on each URL first or use a free uptime pinger.

### B. Frontend → Vercel (free)

1. Vercel → **Add New Project** → import the repo → **Root Directory: `frontend`** (Next.js is auto-detected).
2. Environment variables:

| Key | Value |
|---|---|
| `GEMINI_API_KEY` | your key |
| `GEMINI_MODEL` | `gemini-2.5-flash,gemini-2.5-flash-lite,gemini-flash-latest` |
| `LIBRARY_MCP_URL` | `https://campusiq-library-mcp.onrender.com` |
| `CAFETERIA_MCP_URL` | `https://campusiq-cafeteria-mcp.onrender.com` |
| `EVENTS_MCP_URL` | `https://campusiq-events-mcp.onrender.com` |
| `ACADEMICS_MCP_URL` | `https://campusiq-academics-mcp.onrender.com` |

3. Deploy. Only the server needs the MCP URLs and the API key — nothing sensitive is shipped to the browser.

> **Free-tier rate limits.** `gemini-2.5-flash` has a low requests-per-minute cap on a free key. When it returns `429`, the agent automatically falls back down the `GEMINI_MODEL` list and the answer still comes back — you'll see a brief "Switching to …" line in the chat and a `[agent] … falling back to …` line in the server log. Nothing is broken; it's the fallback doing its job.

## 11. Sample queries

* "Is *Deep Learning* by Goodfellow available? If not, when is it back?"
* "What's for dinner tonight and how crowded is the mess right now?"
* "Which workshops are happening this week and how do I register?"
* "I have an OS exam tomorrow — what topics does it cover and is the textbook in the library?"
* "What's the minimum attendance rule and what happens below 65%?"
* "Show my exams and my attendance" *(after signing in with 23116048)*
* "Where can I get coffee after 11 pm?"
* "When is the last date to drop a course?"

## 12. Adding a new campus data source

1. Copy `mcp-servers/library` to `mcp-servers/hostel`, change the name/port, and write tools in `src/server.ts` with `server.registerTool(name, { description, inputSchema }, handler)`.
2. Add one entry to `frontend/src/lib/mcp/registry.ts` (id, label, URL env var).
3. Done — the assistant discovers the tools automatically; optionally add a panel.

## 13. Design decisions & trade-offs

* **Real MCP instead of ad-hoc REST.** It costs a little more setup, but tool discovery, typed schemas and interoperability with other MCP hosts come for free, and it matches the problem statement precisely.
* **Stateless Streamable HTTP.** Simpler than stateful sessions and robust on free hosting that cold-starts; the cost is no server-initiated notifications (not needed here).
* **Orchestrator inside Next.js Route Handlers** rather than a fifth backend — one less deployment, and secrets stay server-side.
* **JSON seed data with time-relative fields.** Real integrations (OPAC APIs, Google Calendar, an ERP) would replace `data/*.json` inside each server without touching anything else. Relative dates keep the demo alive on any day.
* **Panels use the same tools as the AI.** One source of truth; if a tool changes, both the panel and the assistant change with it.
* **What I'd add next:** real auth (OAuth/JWT), MCP *resources* for static docs, response streaming token-by-token, and caching per tool with short TTLs.

---

Built for MARS Open Projects 2026 · MIT License
