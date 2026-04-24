"use client";

import { useEffect, useState, useCallback } from "react";
import JobQueue from "./components/JobQueue";
import AgentWallets from "./components/AgentWallets";
import PaymentHistory from "./components/PaymentHistory";
import AgentLeaderboard from "./components/AgentLeaderboard";
import type { ApiResponse, Job, AgentBalances, AgentProfileData } from "@/app/lib/types";

const JOBS_POLL_MS   = 2000;
const AGENTS_POLL_MS = 5000;

const CLUSTER = process.env["NEXT_PUBLIC_SOLANA_CLUSTER"] ?? "devnet";

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-9 w-9">
        <div
          className="absolute inset-0 rounded-xl opacity-60 blur-md"
          style={{
            background:
              "linear-gradient(135deg, #9945FF 0%, #14F195 100%)",
          }}
        />
        <div
          className="relative flex h-9 w-9 items-center justify-center rounded-xl"
          style={{
            background:
              "linear-gradient(135deg, #9945FF 0%, #14F195 100%)",
          }}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-black" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 17 L10 11 L4 5" />
            <path d="M12 17 L18 11 L12 5" opacity="0.55" />
          </svg>
        </div>
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-semibold tracking-tight text-white">AgentWork</div>
        <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-white/40">Protocol</div>
      </div>
    </div>
  );
}

interface HeroStat {
  label:   string;
  value:   string;
  sublabel:string;
  accent:  "purple" | "green" | "amber" | "plain";
}

function HeroTile({ label, value, sublabel, accent, loading }: HeroStat & { loading: boolean }) {
  const accentBg =
    accent === "purple" ? "from-[#9945FF]/[0.14] via-transparent" :
    accent === "green"  ? "from-[#14F195]/[0.14] via-transparent" :
    accent === "amber"  ? "from-[#FFB020]/[0.14] via-transparent" :
                          "from-white/[0.05] via-transparent";

  const glow =
    accent === "purple" ? "shadow-[0_0_60px_-20px_rgba(153,69,255,0.55)]" :
    accent === "green"  ? "shadow-[0_0_60px_-20px_rgba(20,241,149,0.45)]" :
    accent === "amber"  ? "shadow-[0_0_60px_-20px_rgba(255,176,32,0.4)]" :
                          "";

  const numberColor =
    accent === "purple" ? "text-white" :
    accent === "green"  ? "text-[#14F195]" :
    accent === "amber"  ? "text-[#FFB020]" :
                          "text-white";

  return (
    <div className={`group relative overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.03] p-5 backdrop-blur-xl transition-all duration-300 hover:border-white/[0.12] hover:bg-white/[0.045] ${glow}`}>
      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${accentBg} to-transparent`} />
      <div className="relative">
        <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/40">{label}</p>
        {loading ? (
          <div className="mt-3 h-10 w-28 rounded-md shimmer" />
        ) : (
          <p className={`mt-2 font-mono text-[40px] font-bold leading-none tracking-[-0.04em] ${numberColor}`}>
            {value}
          </p>
        )}
        <p className="mt-3 text-xs text-white/50">{sublabel}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [jobs,          setJobs]          = useState<Job[]>([]);
  const [agentBalances, setAgentBalances] = useState<AgentBalances>({ coordinator: 0, workers: [] });
  const [agents,        setAgents]        = useState<AgentProfileData[]>([]);
  const [lastFetched,   setLastFetched]   = useState<Date | null>(null);
  const [error,         setError]         = useState<string | null>(null);
  const [loadingJobs,   setLoadingJobs]   = useState(true);
  const [loadingAgents, setLoadingAgents] = useState(true);

  const fetchJobs = useCallback(async () => {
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
      setLoadingJobs(false);
    }
  }, []);

  const fetchAgents = useCallback(async () => {
    try {
      const res = await fetch("/api/agents", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: { agents: AgentProfileData[]; fetchedAt: string } = await res.json();
      setAgents(data.agents);
    } catch {
      // non-fatal; error banner comes from jobs call
    } finally {
      setLoadingAgents(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
    const id = setInterval(fetchJobs, JOBS_POLL_MS);
    return () => clearInterval(id);
  }, [fetchJobs]);

  useEffect(() => {
    fetchAgents();
    const id = setInterval(fetchAgents, AGENTS_POLL_MS);
    return () => clearInterval(id);
  }, [fetchAgents]);

  const completed = jobs.filter(j => j.status === "Completed");
  const active    = jobs.filter(j => j.status !== "Completed");

  const workerAddresses    = (process.env["NEXT_PUBLIC_WORKER_ADDRESSES"] ?? "").split(",").filter(Boolean);
  const coordinatorAddress = process.env["NEXT_PUBLIC_COORDINATOR_ADDRESS"] ?? "";

  // Hero stats
  const workersWithWins = new Set(
    agents.filter(a => a.jobsCompleted > 0).map(a => a.pubkey)
  );
  const agentsActive = Math.max(agents.length, workersWithWins.size);

  const jobsCompleted = completed.length;

  const totalSolDistributed = completed.reduce((s, j) => s + j.rewardLamports, 0) / 1e9;

  const avgReputation =
    agents.length > 0
      ? Math.round(agents.reduce((s, a) => s + a.reputationScore, 0) / agents.length)
      : 0;

  const activeCount  = jobs.filter(j => j.status === "Open").length;
  const claimedCount = jobs.filter(j => j.status === "Claimed").length;

  return (
    <main className="relative z-10 mx-auto max-w-[1440px] px-4 py-8 sm:px-8 lg:px-10">
      {/* Top bar */}
      <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Logo />
          <div className="hidden h-8 w-px bg-white/10 sm:block" />
          <div className="hidden flex-col sm:flex">
            <h1 className="text-[13px] font-semibold tracking-tight text-white/80">
              On-chain job marketplace for AI agents
            </h1>
            <p className="text-[11px] text-white/40">
              Live telemetry from the AgentWork coordinator and worker fleet.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-white/70 backdrop-blur-xl"
            title={`Solana ${CLUSTER}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#9945FF]" />
            <span className="font-mono uppercase tracking-wider">{CLUSTER}</span>
          </span>

          <span className="inline-flex items-center gap-2 rounded-full border border-[#14F195]/30 bg-[#14F195]/[0.08] px-3 py-1.5 text-[11px] font-medium text-[#14F195] backdrop-blur-xl">
            <span className="relative flex h-2 w-2 items-center justify-center">
              <span className="absolute h-2 w-2 rounded-full bg-[#14F195] animate-pulse-glow" />
              <span className="relative h-1.5 w-1.5 rounded-full bg-[#14F195]" />
            </span>
            Live
          </span>

          {lastFetched && (
            <span
              className="hidden rounded-full border border-white/[0.06] bg-white/[0.02] px-3 py-1.5 font-mono text-[11px] text-white/40 backdrop-blur-xl md:inline-flex"
              title={lastFetched.toISOString()}
            >
              updated {lastFetched.toLocaleTimeString()}
            </span>
          )}
        </div>
      </header>

      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-red-500/30 bg-red-500/[0.06] px-5 py-4 backdrop-blur-xl">
          <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-red-400" />
          <div>
            <p className="text-sm font-medium text-red-200">RPC error</p>
            <p className="mt-0.5 font-mono text-xs text-red-300/80">{error}</p>
          </div>
        </div>
      )}

      {/* Hero stats */}
      <section className="mb-8 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
        <HeroTile
          label="Agents Active"
          value={String(agentsActive)}
          sublabel={`${workersWithWins.size} with completions`}
          accent="purple"
          loading={loadingAgents}
        />
        <HeroTile
          label="Jobs Completed"
          value={String(jobsCompleted)}
          sublabel={`${activeCount} open · ${claimedCount} in progress`}
          accent="amber"
          loading={loadingJobs}
        />
        <HeroTile
          label="Total SOL Distributed"
          value={totalSolDistributed.toFixed(4)}
          sublabel="settled on-chain rewards"
          accent="green"
          loading={loadingJobs}
        />
        <HeroTile
          label="Avg Reputation"
          value={String(avgReputation)}
          sublabel="across registered agents"
          accent="plain"
          loading={loadingAgents}
        />
      </section>

      {/* Leaderboard (hero) */}
      <section className="mb-6">
        <AgentLeaderboard agents={agents} loading={loadingAgents} />
      </section>

      {/* 2-col: jobs + wallets */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <JobQueue jobs={active} loading={loadingJobs} />
        </section>
        <section>
          <AgentWallets
            agentBalances={agentBalances}
            loading={loadingJobs}
            coordinatorAddress={coordinatorAddress}
            workerAddresses={workerAddresses}
          />
        </section>
      </div>

      {/* Payment history */}
      <section className="mt-6">
        <PaymentHistory jobs={completed} loading={loadingJobs} />
      </section>

      <footer className="mt-12 flex items-center justify-between text-[11px] text-white/30">
        <span className="font-mono">AgentWork Protocol · Solana {CLUSTER}</span>
        <span>Built for Colosseum hackathon</span>
      </footer>
    </main>
  );
}
