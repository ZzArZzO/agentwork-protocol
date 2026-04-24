"use client";

import { useEffect, useState, useCallback } from "react";
import JobQueue from "./components/JobQueue";
import AgentWallets from "./components/AgentWallets";
import PaymentHistory from "./components/PaymentHistory";
import AgentLeaderboard from "./components/AgentLeaderboard";
import type { ApiResponse, Job, AgentBalances } from "@/app/lib/types";

const POLL_MS = 2000;

export default function DashboardPage() {
  const [jobs,          setJobs]          = useState<Job[]>([]);
  const [agentBalances, setAgentBalances] = useState<AgentBalances>({ coordinator: 0, workers: [] });
  const [lastFetched,   setLastFetched]   = useState<Date | null>(null);
  const [error,         setError]         = useState<string | null>(null);
  const [loading,       setLoading]       = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/jobs", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ApiResponse = await res.json();
      setJobs(data.jobs);
      setAgentBalances(data.agentBalances);
      setLastFetched(new Date(data.fetchedAt));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const id = setInterval(fetchData, POLL_MS);
    return () => clearInterval(id);
  }, [fetchData]);

  const completed = jobs.filter(j => j.status === "Completed");
  const active    = jobs.filter(j => j.status !== "Completed");

  const workerAddresses = (process.env["NEXT_PUBLIC_WORKER_ADDRESSES"] ?? "").split(",").filter(Boolean);
  const coordinatorAddress = process.env["NEXT_PUBLIC_COORDINATOR_ADDRESS"] ?? "";

  return (
    <main className="min-h-screen bg-gray-950 text-gray-100 p-6">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Solana Agent Payments</h1>
          <p className="mt-1 text-sm text-gray-400">Multi-agent job queue &amp; payment dashboard</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="flex items-center gap-2 text-xs text-green-400">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
            </span>
            Live — polling every {POLL_MS / 1000}s
          </span>
          {lastFetched && (
            <span className="text-xs text-gray-500">Last update: {lastFetched.toLocaleTimeString()}</span>
          )}
        </div>
      </header>

      {error && (
        <div className="mb-6 rounded-lg border border-red-700 bg-red-900/40 px-4 py-3 text-sm text-red-300">
          RPC error: {error}
        </div>
      )}

      <section className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: "Total Jobs",   value: jobs.length,                                 color: "text-white" },
          { label: "Open",         value: jobs.filter(j => j.status === "Open").length,   color: "text-blue-400" },
          { label: "In Progress",  value: jobs.filter(j => j.status === "Claimed").length, color: "text-yellow-400" },
          { label: "Completed",    value: completed.length,                             color: "text-green-400" },
        ].map(({ label, value, color }) => (
          <div key={label} className="rounded-xl border border-gray-800 bg-gray-900 px-5 py-4">
            <p className="text-xs uppercase tracking-widest text-gray-500">{label}</p>
            <p className={`mt-1 text-3xl font-semibold ${color}`}>{loading ? "—" : value}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <JobQueue jobs={active} loading={loading} />
        </section>
        <section>
          <AgentWallets
            agentBalances={agentBalances}
            loading={loading}
            coordinatorAddress={coordinatorAddress}
            workerAddresses={workerAddresses}
          />
        </section>
      </div>

      <section className="mt-6">
        <PaymentHistory jobs={completed} loading={loading} />
      </section>

      <section className="mt-6">
        <AgentLeaderboard />
      </section>
    </main>
  );
}
