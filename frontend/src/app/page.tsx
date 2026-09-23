"use client";
import { useRef, useState } from "react";
import { Sidebar, type View } from "@/components/dashboard/Sidebar";
import { Header } from "@/components/dashboard/Header";
import { Overview } from "@/components/dashboard/Overview";
import { LibraryPanel } from "@/components/dashboard/LibraryPanel";
import { CafeteriaPanel } from "@/components/dashboard/CafeteriaPanel";
import { EventsPanel } from "@/components/dashboard/EventsPanel";
import { AcademicsPanel } from "@/components/dashboard/AcademicsPanel";
import { ServersPanel } from "@/components/dashboard/ServersPanel";
import { ChatPanel, type ChatHandle } from "@/components/chat/ChatPanel";
import { useStudent } from "@/lib/student";

const TITLES: Record<View, string> = {
  overview: "Overview", library: "Library", cafeteria: "Cafeteria & Mess", events: "Events & Clubs", academics: "Academics", servers: "MCP Servers",
};

export default function Dashboard() {
  const [view, setView] = useState<View>("overview");
  const [chatOpen, setChatOpen] = useState(true);
  const chat = useRef<ChatHandle>(null);
  const { student, save } = useStudent();

  const ask = (q: string) => { setChatOpen(true); setTimeout(() => chat.current?.ask(q), 50); };

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:flex-row">
      <Sidebar view={view} onChange={setView} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header title={TITLES[view]} student={student} onSaveStudent={save} onToggleChat={() => setChatOpen((o) => !o)} chatOpen={chatOpen} />
        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {view === "overview" && <Overview student={student} onNavigate={setView} onAsk={ask} />}
            {view === "library" && <LibraryPanel student={student} />}
            {view === "cafeteria" && <CafeteriaPanel />}
            {view === "events" && <EventsPanel />}
            {view === "academics" && <AcademicsPanel student={student} />}
            {view === "servers" && <ServersPanel />}
          </main>
          {chatOpen && (
            <aside className="fixed inset-0 z-20 lg:static lg:z-auto lg:w-[400px] lg:shrink-0 lg:border-l lg:border-line xl:w-[440px]">
              <ChatPanel ref={chat} student={student} onClose={() => setChatOpen(false)} />
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
