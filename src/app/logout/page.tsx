"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useLocalStore } from "@/components/local-store";
export default function LogoutPage() {
  const { ready, update } = useLocalStore();
  useEffect(() => { if (ready) update(current => current.name ? { ...current, name: "" } : current); }, [ready, update]);
  return <main id="main" className="page auth-page"><section className="auth-card centered"><h1>You’re logged out.</h1><p>Your trips are still saved in this browser.</p><Link className="button full-width" href="/">Back to LocaliTea </Link><Link className="guest-link" href="/login">Log in again</Link></section></main>;
}
