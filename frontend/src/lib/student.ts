"use client";
/**
 * Lightweight "sign in": the student's enrollment number + name live in
 * localStorage and are sent along with every chat request so the AI can
 * personalise ("my exams", "my books") without an auth backend.
 * Implemented as an external store so it hydrates safely (server snapshot = null).
 */
import { useSyncExternalStore } from "react";

export interface StudentProfile { studentId: string; name: string }
const KEY = "campusiq.student";
const listeners = new Set<() => void>();
let cached: string | null | undefined; // undefined = not read yet

const read = () => {
  if (cached === undefined) { try { cached = localStorage.getItem(KEY); } catch { cached = null; } }
  return cached;
};
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

export function saveStudent(p: StudentProfile | null) {
  cached = p ? JSON.stringify(p) : null;
  try { if (p) localStorage.setItem(KEY, cached!); else localStorage.removeItem(KEY); } catch {}
  listeners.forEach((l) => l());
}

export function useStudent() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  let student: StudentProfile | null = null;
  if (raw) { try { student = JSON.parse(raw); } catch {} }
  return { student, save: saveStudent };
}
