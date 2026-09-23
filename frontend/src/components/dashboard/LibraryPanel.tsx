"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { useTool } from "@/lib/use-tool";
import { Card, ErrorNote, Pill, Skeleton, Stat } from "@/components/ui/primitives";
import type { StudentProfile } from "@/lib/student";

interface Book { id: string; title: string; author: string; subject: string; shelf: string; totalCopies: number; availableCopies: number; available: boolean; expectedReturn: string | null }
interface SearchOut { total: number; books: Book[]; hint?: string }
interface HoursOut { name: string; location: string; today: { day: string; open: string; close: string; isOpenNow: boolean }; weekly: { day: string; open: string; close: string }[]; readingRoom24x7: boolean; notes: string }
interface LoansOut { count: number; totalFine: number; loans: { bookId: string; title: string; dueOn: string; status: string; fine: number }[] }

export function LibraryPanel({ student }: { student: StudentProfile | null }) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("computer science");
  const [availableOnly, setAvailableOnly] = useState(false);
  const search = useTool<SearchOut>("library", "search_books", { query, available_only: availableOnly, limit: 12 });
  const hours = useTool<HoursOut>("library", "get_library_hours", {}, { refreshMs: 60_000 });
  const loans = useTool<LoansOut>("library", "get_student_loans", { student_id: student?.studentId ?? "" }, { enabled: !!student });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2" title="Catalogue search" subtitle="library › search_books">
        <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (input.trim()) setQuery(input.trim()); }}>
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted" />
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Title, author, subject or topic…" className="w-full rounded-xl border border-line bg-bg py-2 pl-8 pr-3 text-sm outline-none focus:border-accent" />
          </div>
          <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={availableOnly} onChange={(e) => setAvailableOnly(e.target.checked)} /> Available</label>
          <button className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white">Search</button>
        </form>
        {search.loading && !search.data ? <Skeleton lines={5} /> : search.error ? <ErrorNote message={search.error} /> : (
          <>
            <p className="mb-2 text-xs text-muted">{search.data?.total} result(s) for “{query}”</p>
            <ul className="divide-y divide-line">
              {search.data?.books.map((b) => (
                <li key={b.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div>
                    <p className="text-sm font-medium">{b.title}</p>
                    <p className="text-xs text-muted">{b.author} · {b.subject} · Shelf {b.shelf}</p>
                  </div>
                  <div className="text-right">
                    <Pill tone={b.available ? "good" : "bad"}>{b.available ? `${b.availableCopies}/${b.totalCopies} available` : "Checked out"}</Pill>
                    {b.expectedReturn && <p className="mt-1 text-[11px] text-muted">back {b.expectedReturn}</p>}
                  </div>
                </li>
              ))}
              {search.data?.books.length === 0 && <li className="py-3 text-sm text-muted">{search.data.hint}</li>}
            </ul>
          </>
        )}
      </Card>

      <div className="space-y-4">
        <Card title="Opening hours" subtitle="library › get_library_hours">
          {hours.loading && !hours.data ? <Skeleton /> : hours.error ? <ErrorNote message={hours.error} /> : hours.data && (
            <>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <Stat label="Status" value={<span className={hours.data.today.isOpenNow ? "text-emerald-300" : "text-rose-300"}>{hours.data.today.isOpenNow ? "Open" : "Closed"}</span>} hint={`${hours.data.today.open}–${hours.data.today.close} today`} />
                <Stat label="Reading room" value={hours.data.readingRoom24x7 ? "24×7" : "—"} hint={hours.data.location} />
              </div>
              <ul className="space-y-1 text-xs">
                {hours.data.weekly.map((h) => (
                  <li key={h.day} className={`flex justify-between ${h.day === hours.data!.today.day ? "text-fg font-medium" : "text-muted"}`}><span>{h.day}</span><span className="font-mono">{h.open}–{h.close}</span></li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <Card title="My issued books" subtitle="library › get_student_loans">
          {!student ? <p className="text-xs text-muted">Sign in with your enrollment number to see issued books and fines.</p>
            : loans.loading && !loans.data ? <Skeleton /> : loans.error ? <ErrorNote message={loans.error} /> : loans.data && (
            <>
              <div className="mb-2 flex gap-2"><Pill tone="accent">{loans.data.count} issued</Pill>{loans.data.totalFine > 0 && <Pill tone="bad">Fine ₹{loans.data.totalFine}</Pill>}</div>
              <ul className="space-y-2 text-xs">
                {loans.data.loans.map((l) => (
                  <li key={l.bookId} className="flex items-center justify-between gap-2"><span className="truncate">{l.title}</span><Pill tone={l.status === "OK" ? "good" : l.status === "DUE SOON" ? "warn" : "bad"}>{l.status} · {l.dueOn}</Pill></li>
                ))}
                {loans.data.count === 0 && <li className="text-muted">No books issued.</li>}
              </ul>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
