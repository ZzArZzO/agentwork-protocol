"use client";

import { useEffect, useState } from "react";
import type { Job } from "@/app/lib/types";

const CLUSTER   = process.env["NEXT_PUBLIC_SOLANA_CLUSTER"] ?? "devnet";
const CLUSTER_Q = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

interface Props { jobs: Job[]; loading: boolean; }

function truncate(str: string | null, head = 6, tail = 6): string {
  if (!str) return "—";
  if (str.length <= head + tail + 3) return str;
  return `${str.slice(0, head)}…${str.slice(-tail)}`;
}

function useNow(tickMs = 10_000): number {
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
  if (s < 5)   return "just now";
  if (s < 60)  return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function dateKey(ts: number): string {
  return new Date(ts).toDateString();
}

function prettyDateLabel(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString())     return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function SkeletonRow() {
  return <div className="h-[64px] w-full rounded-2xl shimmer" />;
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-3 py-14 text-center">
      <svg viewBox="0 0 64 64" className="h-14 w-14 text-white/20" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="22" cy="32" r="10" />
        <circle cx="42" cy="32" r="10" />
        <path d="M22 32 L42 32" strokeLinecap="round" opacity="0.6" />
      </svg>
      <div>
        <p className="text-sm font-medium text-white/70">No payments settled yet</p>
        <p className="mt-1 text-xs text-white/40">
          Completed jobs pay workers automatically. They will appear here once confirmed.
        </p>
      </div>
    </div>
  );
}

function PaymentRow({
  job,
  now,
  isLast,
}: {
  job:    Job;
  now:    number;
  isLast: boolean;
}) {
  const sol = (job.rewardLamports / 1e9).toFixed(4);
  const absolute = new Date(job.createdAt).toLocaleString();

  return (
    <div className="relative flex gap-5 pl-2">
      {/* Timeline */}
      <div className="relative flex w-5 flex-col items-center">
        <span className="relative mt-4 flex h-3 w-3 items-center justify-center">
          <span className="absolute h-3 w-3 rounded-full bg-[#14F195]/30" />
          <span
            className="relative h-2 w-2 rounded-full bg-[#14F195]"
            style={{ boxShadow: "0 0 10px rgba(20,241,149,0.6)" }}
          />
        </span>
        {!isLast && (
          <span className="mt-1 w-px flex-1 bg-gradient-to-b from-[#14F195]/25 to-white/[0.04]" />
        )}
      </div>

      {/* Content */}
      <div className="group flex flex-1 items-center gap-4 rounded-2xl border border-white/[0.05] bg-white/[0.02] px-5 py-3 backdrop-blur-xl transition-all animate-fade-in-up hover:border-white/[0.12] hover:bg-white/[0.04]">
        {/* Timestamp */}
        <div className="hidden w-[90px] shrink-0 sm:block">
          <div className="font-mono text-[11px] text-white/70" title={absolute}>
            {new Date(job.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
          <div className="mt-0.5 text-[10px] text-white/35">{relativeTime(job.createdAt, now)}</div>
        </div>

        {/* Description + job id */}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] text-white/90">{job.description}</p>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-white/40">
            <span className="font-mono" title={job.id}>#{truncate(job.id, 4, 4)}</span>
            {job.workerAddress && (
              <>
                <span className="text-white/20">·</span>
                <span className="font-mono" title={job.workerAddress}>
                  paid {truncate(job.workerAddress, 4, 4)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Reward */}
        <div className="text-right">
          <div
            className="font-mono text-lg font-semibold tracking-tight text-[#14F195]"
            style={{ textShadow: "0 0 18px rgba(20,241,149,0.25)" }}
          >
            +{sol}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-white/30">SOL</div>
        </div>

        {/* Tx link */}
        <div className="hidden sm:block">
          {job.txSignature ? (
            <a
              href={`https://explorer.solana.com/tx/${job.txSignature}${CLUSTER_Q}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] px-2.5 py-1 font-mono text-[10.5px] text-white/60 transition hover:border-[#14F195]/40 hover:text-[#14F195]"
              title={job.txSignature}
            >
              {truncate(job.txSignature, 4, 4)}
              <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          ) : (
            <span className="text-[10px] text-white/30">—</span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PaymentHistory({ jobs, loading }: Props) {
  const now = useNow();
  const totalSol = jobs.reduce((s, j) => s + j.rewardLamports, 0) / 1e9;

  // Group by date when we have more than 10 entries
  const sortedJobs = [...jobs].sort((a, b) => b.createdAt - a.createdAt);
  const shouldGroup = sortedJobs.length > 10;

  const grouped: Array<{ key: string; label: string; jobs: Job[] }> = [];
  if (shouldGroup) {
    const map = new Map<string, Job[]>();
    for (const job of sortedJobs) {
      const k = dateKey(job.createdAt);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(job);
    }
    for (const [k, js] of map) {
      grouped.push({ key: k, label: prettyDateLabel(js[0]!.createdAt), jobs: js });
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-5">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">Payment History</h2>
          <p className="mt-0.5 text-xs text-white/40">Completed &amp; settled jobs, in chronological order</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/40">
            Total paid out
          </p>
          {loading ? (
            <div className="mt-2 h-8 w-28 rounded-md shimmer" />
          ) : (
            <p
              className="mt-1 font-mono text-3xl font-bold leading-none tracking-[-0.03em]"
              style={{
                backgroundImage: "linear-gradient(135deg, #14F195 0%, #9945FF 100%)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              {totalSol.toFixed(4)}
              <span className="ml-1 text-xs font-normal text-white/40">SOL</span>
            </p>
          )}
        </div>
      </div>

      <div className="space-y-3 p-5">
        {loading ? (
          <>
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </>
        ) : sortedJobs.length === 0 ? (
          <EmptyState />
        ) : shouldGroup ? (
          grouped.map((group) => (
            <div key={group.key} className="space-y-2">
              <div className="sticky top-0 z-10 -mx-1 flex items-center gap-3 bg-[#0a0a0f]/40 py-1 backdrop-blur">
                <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/40">
                  {group.label}
                </span>
                <div className="h-px flex-1 bg-white/[0.06]" />
                <span className="font-mono text-[10px] text-white/30">{group.jobs.length} payments</span>
              </div>
              <div className="space-y-2">
                {group.jobs.map((job, i) => (
                  <PaymentRow
                    key={job.id}
                    job={job}
                    now={now}
                    isLast={i === group.jobs.length - 1}
                  />
                ))}
              </div>
            </div>
          ))
        ) : (
          <div className="space-y-2">
            {sortedJobs.map((job, i) => (
              <PaymentRow
                key={job.id}
                job={job}
                now={now}
                isLast={i === sortedJobs.length - 1}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
