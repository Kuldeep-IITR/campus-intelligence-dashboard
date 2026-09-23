"use client";
import { useState } from "react";
import { MessageSquare, UserCircle2, LogOut } from "lucide-react";
import type { StudentProfile } from "@/lib/student";

export function Header({ title, student, onSaveStudent, onToggleChat, chatOpen }: {
  title: string; student: StudentProfile | null; onSaveStudent: (p: StudentProfile | null) => void; onToggleChat: () => void; chatOpen: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [id, setId] = useState(student?.studentId ?? "");
  const [name, setName] = useState(student?.name ?? "");
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-elev/40 px-4 py-3 sm:px-6">
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-xs text-muted">{today}</p>
      </div>
      <div className="flex items-center gap-2">
        {editing ? (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => { e.preventDefault(); if (id.trim()) { onSaveStudent({ studentId: id.trim(), name: name.trim() || "Student" }); setEditing(false); } }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="w-24 rounded-lg border border-line bg-bg px-2 py-1.5 text-xs outline-none focus:border-accent" />
            <input value={id} onChange={(e) => setId(e.target.value)} placeholder="Enrollment no." className="w-32 rounded-lg border border-line bg-bg px-2 py-1.5 text-xs outline-none focus:border-accent" required />
            <button className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white">Save</button>
            <button type="button" onClick={() => setEditing(false)} className="px-2 text-xs text-muted">Cancel</button>
          </form>
        ) : student ? (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-card px-3 py-1.5 text-xs">
            <UserCircle2 className="h-4 w-4 text-accent" />
            <span className="font-medium">{student.name}</span>
            <span className="font-mono text-muted">{student.studentId}</span>
            <button title="Sign out" onClick={() => onSaveStudent(null)} className="ml-1 text-muted hover:text-fg"><LogOut className="h-3.5 w-3.5" /></button>
          </div>
        ) : (
          <button onClick={() => setEditing(true)} className="flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-1.5 text-xs text-muted hover:text-fg">
            <UserCircle2 className="h-4 w-4" /> Sign in (enrollment no.)
          </button>
        )}
        <button onClick={onToggleChat} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ${chatOpen ? "bg-accent text-white" : "border border-line bg-card text-fg hover:border-accent"}`}>
          <MessageSquare className="h-4 w-4" /> AI Assistant
        </button>
      </div>
    </header>
  );
}
