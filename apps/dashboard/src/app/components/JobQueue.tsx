"use client";

import type { Job, JobStatus } from "@/app/lib/types";

const STATUS_STYLES: Record<JobStatus, string> = {
  Open:      "bg-blue-900/60 text-blue-300 ring-1 ring-blue-700",
  Claimed:   "bg-yellow-900/60 text-yellow-300 ring-1 ring-yellow-700",
  Completed: "bg-green-900/60 text-green-300 ring-1 ring-green-700",
  Cancelled: "bg-gray-800 text-gray-400 ring-1 ring-gray-600",
};

function StatusBadge({ status }: { status: JobStatus }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>
      {status}
    </span>
  );
}

function truncate(addr: string | null): string {
  if (!addr) return "—";
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {[...Array(5)].map((_, i) => (
        <td key={i} className="px-4 py-3"><div className="h-4 rounded bg-gray-800" /></td>
      ))}
    </tr>
  );
}

interface Props { jobs: Job[]; loading: boolean; }

export default function JobQueue({ jobs, loading }: Props) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900">
      <div className="flex items-center justify-between border-b border-gray-800 px-5 py-4">
        <h2 className="text-base font-semibold text-white">Active Job Queue</h2>
        <span className="rounded-full bg-gray-800 px-2.5 py-0.5 text-xs text-gray-400">
          {loading ? "…" : `${jobs.length} jobs`}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-widest text-gray-500">
              <th className="px-4 py-3 font-medium">Job ID</th>
              <th className="px-4 py-3 font-medium">Description</th>
              <th className="px-4 py-3 font-medium text-right">Reward (SOL)</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Worker</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/60">
            {loading
              ? [...Array(4)].map((_, i) => <SkeletonRow key={i} />)
              : jobs.length === 0
              ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-gray-600">
                    No active jobs found on-chain.
                  </td>
                </tr>
              )
              : jobs.map(job => (
                <tr key={job.id} className="transition-colors hover:bg-gray-800/40">
                  <td className="px-4 py-3 font-mono text-xs text-gray-400">
                    <span title={job.id}>{truncate(job.id)}</span>
                  </td>
                  <td className="px-4 py-3 max-w-[220px] truncate text-gray-200">{job.description}</td>
                  <td className="px-4 py-3 text-right font-mono text-gray-200">
                    {(job.rewardLamports / 1e9).toFixed(4)}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={job.status} /></td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-400">
                    <span title={job.workerAddress ?? undefined}>{truncate(job.workerAddress)}</span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
