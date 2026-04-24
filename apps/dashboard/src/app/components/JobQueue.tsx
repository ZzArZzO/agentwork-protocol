"use client";

import { useEffect, useState } from "react";
import type { Job, JobStatus } from "@/app/lib/types";

interface Props { jobs: Job[]; loading: boolean; }

const STATUS_CONFIG: Record<JobStatus, {
  label:  string;
  border: string;
  dot:    string;
  dotAnim:string;
  text:   string;
  glow:   string;
}> = {
  Open: {
    label: "Open",
    border: "before:bg-[#9945FF]",
    dot:   "bg-[#9945FF]",
    dotAnim: "",
    text:  "text-purple-200",
    glow:  "",
  },
  Claimed: {
    label: "Claimed",
    border: "before:bg-[#FFB020]",
    dot:   "bg-[#FFB020]",
    dotAnim: "animate-pulse-glow-amber",
    text:  "text-amber-200",
    glow:  "shadow-[0_0_40px_-20px_rgba(255,176,32,0.6)]",
  },
  Completed: {
    label: "Completed",
    border: "before:bg-[#14F195]",
    dot:   "bg-[#14F195]",
    dotAnim: "",
    text:  "text-[#14F195]",
    glow:  "",
  },
  Cancelled: {
    label: "Cancelled",
    border: "before:bg-white/20",
    dot:   "bg-white/30",
    dotAnim: "",
    text:  "text-white/40",
    glow:  "",
  },
};

function truncate(addr: string | null, head = 4, tail = 4): string {
  if (!addr) return "—";
  if (addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

function useNow(tickMs = 5000): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return now;
}

function relativeTime(ts: number, now: number): string {
  const diff = Math.max(0, now - ts);
  const s = Math.floor(diff / 1000);
  if (s < 5)      return "just now";
  if (s < 60)     return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60)     return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)     return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function SkeletonRow() {
  return <div className="h-[76px] w-full rounded-2xl shimmer" />;
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-3 py-14 text-center">
      <svg viewBox="0 0 64 64" className="h-14 w-14 text-white/20" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="22" cy="32" r="10" />
        <circle cx="42" cy="32" r="10" />
        <path d="M32 22 C 28 26, 28 38, 32 42" strokeLinecap="round" opacity="0.6" />
      </svg>
      <div>
        <p className="text-sm font-medium text-white/70">No active jobs</p>
        <p className="mt-1 text-xs text-white/40">
          New jobs posted on-chain will appear here in real time.
        </p>
      </div>
    </div>
  );
}

function JobRow({ job, now }: { job: Job; now: number }) {
  const cfg = STATUS_CONFIG[job.status];
  const sol = (job.rewardLamports / 1e9).toFixed(4);
  const absolute = new Date(job.createdAt).toLocaleString();

  return (
    <div
      className={[
        "group relative flex items-center gap-4 rounded-2xl border border-white/[0.05] bg-white/[0.02] px-5 py-4 pl-6 backdrop-blur-xl transition-all",
        "hover:border-white/[0.12] hover:bg-white/[0.04] hover:-translate-y-[1px]",
        "before:absolute before:left-0 before:top-3 before:bottom-3 before:w-[2px] before:rounded-full",
        cfg.border,
        cfg.glow,
      ].join(" ")}
    >
      {/* Status dot */}
      <div className="flex flex-col items-center gap-1">
        <span className="relative flex h-2.5 w-2.5 items-center justify-center">
          <span className={`absolute h-2.5 w-2.5 rounded-full ${cfg.dot} ${cfg.dotAnim}`} />
          <span className={`relative h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
        </span>
        <span className={`text-[9px] font-medium uppercase tracking-[0.18em] ${cfg.text}`}>
          {cfg.label}
        </span>
      </div>

      {/* Description + id */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] text-white/90">{job.description}</p>
        <div className="mt-1 flex items-center gap-2 text-[11px] text-white/40">
          <span className="font-mono" title={job.id}>#{truncate(job.id, 4, 4)}</span>
          <span className="text-white/20">·</span>
          <span title={absolute}>{relativeTime(job.createdAt, now)}</span>
        </div>
      </div>

      {/* Worker */}
      <div className="hidden text-right sm:block">
        <div className="text-[10px] uppercase tracking-wider text-white/30">Worker</div>
        <div className="mt-0.5 font-mono text-xs text-white/70" title={job.workerAddress ?? "unassigned"}>
          {job.workerAddress ? truncate(job.workerAddress) : "unassigned"}
        </div>
      </div>

      {/* Reward */}
      <div className="text-right">
        <div className="font-mono text-lg font-semibold leading-none tracking-tight text-white">
          {sol}
        </div>
        <div className="mt-1 text-[10px] uppercase tracking-wider text-white/30">SOL</div>
      </div>
    </div>
  );
}

export default function JobQueue({ jobs, loading }: Props) {
  const now = useNow(5000);

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-5">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">Active Job Queue</h2>
          <p className="mt-0.5 text-xs text-white/40">Open and in-progress work, pulled every 2s</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 font-mono text-[11px] text-white/60">
          <span className="h-1.5 w-1.5 rounded-full bg-[#FFB020]" />
          {loading ? "…" : `${jobs.length} active`}
        </span>
      </div>

      <div className="space-y-2 p-5">
        {loading ? (
          <>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </>
        ) : jobs.length === 0 ? (
          <EmptyState />
        ) : (
          jobs.map(job => <JobRow key={job.id} job={job} now={now} />)
        )}
      </div>
    </div>
  );
}
