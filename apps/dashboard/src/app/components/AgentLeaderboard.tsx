"use client";

import { useEffect, useState, useCallback } from "react";
import type { AgentProfileData } from "@/app/lib/types";

const POLL_MS   = 5000;
const CLUSTER   = process.env["NEXT_PUBLIC_SOLANA_CLUSTER"] ?? "devnet";
const CLUSTER_Q = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

function rankIcon(rank: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return String(rank);
}

function scoreColor(score: number): string {
  if (score >= 700) return "text-green-400";
  if (score >= 300) return "text-yellow-400";
  return "text-red-400";
}

function SkeletonRow() {
  return (
    <tr className="animate-pulse">
      {[...Array(6)].map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 rounded bg-gray-800" />
        </td>
      ))}
    </tr>
  );
}

function CapabilityPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-gray-700 px-2 py-0.5 text-[11px] font-medium text-gray-300 ring-1 ring-gray-600">
      {label}
    </span>
  );
}

export default function AgentLeaderboard() {
  const [agents,      setAgents]      = useState<AgentProfileData[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error,       setError]       = useState<string | null>(null);

  const fetchAgents = useCallback(async () => {
    try {
      const res = await fetch("/api/agents", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: { agents: AgentProfileData[]; fetchedAt: string } = await res.json();
      setAgents(data.agents);
      setLastUpdated(new Date(data.fetchedAt));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAgents();
    const id = setInterval(fetchAgents, POLL_MS);
    return () => clearInterval(id);
  }, [fetchAgents]);

  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900">
      <div className="flex items-center justify-between border-b border-gray-800 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-white">Agent Leaderboard</h2>
          <p className="mt-0.5 text-xs text-gray-500">Ranked by reputation score</p>
        </div>
        <div className="flex items-center gap-3">
          {error && (
            <span className="text-xs text-red-400">Error: {error}</span>
          )}
          {lastUpdated && (
            <span className="text-[10px] text-gray-600">
              last updated: {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <span className="rounded-full bg-gray-800 px-2.5 py-0.5 text-xs text-gray-400">
            {loading ? "…" : `${agents.length} agents`}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-800 text-left text-xs uppercase tracking-widest text-gray-500">
              <th className="px-4 py-3 font-medium w-16">Rank</th>
              <th className="px-4 py-3 font-medium">Agent</th>
              <th className="px-4 py-3 font-medium">Capabilities</th>
              <th className="px-4 py-3 font-medium text-right">Jobs Done</th>
              <th className="px-4 py-3 font-medium text-right">Score</th>
              <th className="px-4 py-3 font-medium text-right">Total Earned</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/60">
            {loading
              ? [...Array(4)].map((_, i) => <SkeletonRow key={i} />)
              : agents.length === 0
              ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-gray-600">
                    No agents registered yet.
                  </td>
                </tr>
              )
              : agents.map((agent, idx) => {
                  const rank = idx + 1;
                  const shortPubkey = agent.pubkey.slice(-8);
                  const explorerUrl = `https://explorer.solana.com/address/${agent.pubkey}${CLUSTER_Q}`;

                  return (
                    <tr key={agent.pubkey} className="transition-colors hover:bg-gray-800/40">
                      {/* Rank */}
                      <td className="px-4 py-3 text-center">
                        {rank <= 3
                          ? <span className="text-base">{rankIcon(rank)}</span>
                          : <span className="font-mono text-xs text-gray-500">{rank}</span>
                        }
                      </td>

                      {/* Agent */}
                      <td className="px-4 py-3">
                        <a
                          href={explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-xs text-blue-400 transition hover:text-blue-300 hover:underline"
                          title={agent.pubkey}
                        >
                          …{shortPubkey}
                        </a>
                      </td>

                      {/* Capabilities */}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {agent.capabilities.length > 0
                            ? agent.capabilities.map(cap => (
                                <CapabilityPill key={cap} label={cap} />
                              ))
                            : <span className="text-xs text-gray-600">—</span>
                          }
                        </div>
                      </td>

                      {/* Jobs Done */}
                      <td className="px-4 py-3 text-right font-mono text-gray-200">
                        {agent.jobsCompleted}
                      </td>

                      {/* Score */}
                      <td className={`px-4 py-3 text-right font-mono font-medium ${scoreColor(agent.reputationScore)}`}>
                        {agent.reputationScore} / 1000
                      </td>

                      {/* Total Earned */}
                      <td className="px-4 py-3 text-right font-mono text-gray-200">
                        {agent.totalEarnedSol.toFixed(4)} SOL
                      </td>
                    </tr>
                  );
                })
            }
          </tbody>
        </table>
      </div>
    </div>
  );
}
