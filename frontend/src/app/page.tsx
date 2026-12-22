"use client";

import { useEffect, useState } from "react";

type HelloResponse = {
  message: string;
  phase: string;
  database: {
    connected: boolean;
    database?: string;
    version?: string;
    serverTime?: string;
    tableCount?: number;
    error?: string;
  };
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function HomePage() {
  const [data, setData] = useState<HelloResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function checkApi() {
      try {
        const res = await fetch(`${API_URL}/api/hello`, { cache: "no-store" });
        const json: HelloResponse = await res.json();
        if (active) {
          setData(json);
          setFetchError(null);
        }
      } catch (err) {
        if (active) {
          setFetchError(err instanceof Error ? err.message : "Failed to reach backend API");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    checkApi();
    return () => {
      active = false;
    };
  }, []);

  const dbConnected = Boolean(data?.database?.connected);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Phase 0 — Planning &amp; Design
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            Hello World — Tinuon
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            PWA-ready Next.js frontend connected to the Express + MySQL backend.
          </p>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-700">API Status</span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                loading
                  ? "bg-slate-200 text-slate-700"
                  : fetchError
                  ? "bg-red-100 text-red-700"
                  : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {loading ? "Checking..." : fetchError ? "Unreachable" : "Connected"}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-700">MySQL Database</span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                loading
                  ? "bg-slate-200 text-slate-700"
                  : dbConnected
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {loading ? "Checking..." : dbConnected ? "Connected" : "Disconnected"}
            </span>
          </div>

          {data?.database?.connected && (
            <dl className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-xs text-slate-600">
              <div className="flex justify-between">
                <dt>Database</dt>
                <dd className="font-mono text-slate-900">{data.database.database}</dd>
              </div>
              <div className="flex justify-between">
                <dt>MySQL Version</dt>
                <dd className="font-mono text-slate-900">{data.database.version}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Schema Tables</dt>
                <dd className="font-mono text-slate-900">{data.database.tableCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Server Time</dt>
                <dd className="font-mono text-slate-900">{data.database.serverTime}</dd>
              </div>
            </dl>
          )}

          {(fetchError || data?.database?.error) && (
            <p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">
              {fetchError ?? data?.database?.error}
            </p>
          )}
        </div>

        <p className="mt-6 text-xs text-slate-500">
          Core academic features (Login, Dashboard, Attendance, Score Sheet, Class Record,
          Settings) are intentionally deferred until Phase 1+.
        </p>
      </section>
    </main>
  );
}
