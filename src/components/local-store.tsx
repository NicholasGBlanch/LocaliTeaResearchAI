"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Trip, Post } from "@/lib/data";

type LocalData = { name: string; trips: Trip[]; posts: Post[]; packed: Record<string, string[]> };
const empty: LocalData = { name: "", trips: [], posts: [], packed: {} };
const STORAGE_KEY = "localitea-demo-v1";
const Context = createContext<{ data: LocalData; ready: boolean; storageError: string; update: (fn: (current: LocalData) => LocalData) => void } | null>(null);
function readData(): LocalData {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return empty;
  const parsed = JSON.parse(raw);
  return {
    name: typeof parsed.name === "string" ? parsed.name : "",
    trips: Array.isArray(parsed.trips) ? parsed.trips.filter((trip: Trip) => trip && typeof trip.id === "string" && typeof trip.destination === "string" && Array.isArray(trip.interests) && Array.isArray(trip.activities) && Array.isArray(trip.allergies) && Array.isArray(trip.safety) && /^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(trip.endDate)) : [],
    posts: Array.isArray(parsed.posts) ? parsed.posts.filter((post: Post) => post && typeof post.id === "string" && typeof post.text === "string" && typeof post.name === "string" && typeof post.destination === "string" && /^\d{4}-\d{2}-\d{2}$/.test(post.date)) : [],
    packed: parsed.packed && typeof parsed.packed === "object" && !Array.isArray(parsed.packed) ? Object.fromEntries(Object.entries(parsed.packed).filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every(item => typeof item === "string"))) : {},
  };
}
export function LocalStore({ children }: { children: ReactNode }) {
  const [data, setData] = useState<LocalData>(empty);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (!active) return; try { setData(readData()); } catch { setStorageError("Browser storage is unavailable. Your changes will last for this visit only."); } setReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (ready) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { queueMicrotask(() => setStorageError("Your browser couldn’t save these changes. They will last for this visit only.")); } } }, [data, ready]);
  return <Context.Provider value={{ data, ready, storageError, update: setData }}>{storageError && <div className="storage-warning" role="status">{storageError}</div>}{children}</Context.Provider>;
}
export function useLocalStore() { const context = useContext(Context); if (!context) throw new Error("LocalStore is required"); return context; }
