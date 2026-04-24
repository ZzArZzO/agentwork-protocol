"use client";

import type { Job } from "@/app/lib/types";

const CLUSTER   = process.env["NEXT_PUBLIC_SOLANA_CLUSTER"] ?? "devnet";
const CLUSTER_Q = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

function truncate(str: string | null, head = 8, tail = 8): string {
  if (!str) return "—";
  if (str.length <= head + tail + 3) return str;
  return `${str.slice(0, head)}…${str.slice(-tail)}`;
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

export default function PaymentHistory({ jobs, loading }: Props) {
  const totalSol = jobs.reduce((s, j) => s + j.rewardLamports, 0) / 1e9;

  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900">
      <div className="flex items-center justify-between border-b border-gray-800 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-white">Payment History</h2>
          <p className="mt-0.5 text-xs text-gray-500">Completed &amp; settled jobs</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-gray-500">Total paid out</p>
          <p className="font-mono text-lg font-semibold text-green-400">
            {loading ? "—" : `${totalSol.toFixed(4)} SOL`}
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-widest text-gray-500">
              <th className="px-4 py-3 font-medium">Completed At</th>
              <th className="px-4 py-3 font-medium">Job ID</th>
              <th className="px-4 py-3 font-medium">Description</th>
              <th className="px-4 py-3 font-medium text-right">Amount (SOL)</th>
              <th className="px-4 py-3 font-medium">Transaction</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/60">
            {loading
              ? [...Array(3)].map((_, i) => <SkeletonRow key={i} />)
              : jobs.length === 0
              ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-gray-600">
                    No completed payments yet.
                  </td>
                </tr>
              )
              : jobs.map(job => (
                <tr key={job.id} className="transition-colors hover:bg-gray-800/40">
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                    {new Date(job.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-400">
                    <span title={job.id}>{truncate(job.id, 4, 4)}</span>
                  </td>
                  <td className="px-4 py-3 max-w-[200px] truncate text-gray-300">{job.description}</td>
                  <td className="px-4 py-3 text-right font-mono font-medium text-green-400">
                    +{(job.rewardLamports / 1e9).toFixed(4)}
                  </td>
                  <td className="px-4 py-3">
                    {job.txSignature
                      ? (
                        <a
                          href={`https://explorer.solana.com/tx/${job.txSignature}${CLUSTER_Q}`}
                          target="_blank" rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-blue-400 ring-1 ring-blue-800 transition hover:bg-blue-900/40"
                          title={job.txSignature}
                        >
                          {truncate(job.txSignature, 6, 4)}
                          <svg className="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                          </svg>
                        </a>
                      )
                      : <span className="text-xs text-gray-600">—</span>
                    }
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
