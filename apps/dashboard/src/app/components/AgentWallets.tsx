"use client";

import { useEffect, useState, useCallback } from "react";
import type { AgentBalances } from "@/app/lib/types";

const REFRESH_MS = 5000;
const CLUSTER    = process.env["NEXT_PUBLIC_SOLANA_CLUSTER"] ?? "devnet";
const CLUSTER_Q  = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

function truncate(addr: string): string {
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

interface CardProps {
  label:          string;
  address:        string;
  balanceLamports: number;
  loading:        boolean;
  accent:         "purple" | "cyan";
}

function WalletCard({ label, address: addr, balanceLamports, loading, accent }: CardProps) {
  const ring  = accent === "purple" ? "from-purple-900/40 to-gray-900 ring-purple-800" : "from-cyan-900/40 to-gray-900 ring-cyan-800";
  const color = accent === "purple" ? "text-purple-300" : "text-cyan-300";
  return (
    <div className={`rounded-xl bg-gradient-to-br ${ring} ring-1 p-4 space-y-3`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-widest text-gray-400">{label}</span>
        <span className="rounded bg-gray-800 px-1.5 py-0.5 text-[10px] font-mono text-gray-500">SOL</span>
      </div>
      {loading
        ? <div className="h-7 w-24 animate-pulse rounded bg-gray-800" />
        : <p className={`text-2xl font-bold font-mono ${color}`}>{(balanceLamports / 1e9).toFixed(6)}</p>
      }
      <div className="flex items-center gap-2">
        <span className="flex-1 truncate font-mono text-xs text-gray-500" title={addr}>
          {addr ? truncate(addr) : "—"}
        </span>
        {addr && (
          <a
            href={`https://explorer.solana.com/address/${addr}${CLUSTER_Q}`}
            target="_blank" rel="noopener noreferrer"
            className="shrink-0 rounded px-2 py-0.5 text-[10px] text-gray-500 ring-1 ring-gray-700 transition hover:text-white hover:ring-gray-500"
          >
            Explorer
          </a>
        )}
      </div>
    </div>
  );
}

interface Props {
  agentBalances:       AgentBalances;
  loading:             boolean;
  coordinatorAddress:  string;
  workerAddresses:     string[];
}

export default function AgentWallets({ agentBalances, loading, coordinatorAddress, workerAddresses }: Props) {
  const [local, setLocal]       = useState<AgentBalances>(agentBalances);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  useEffect(() => { setLocal(agentBalances); }, [agentBalances]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/jobs", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setLocal(data.agentBalances);
      setLastRefresh(new Date());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900">
      <div className="flex items-center justify-between border-b border-gray-800 px-5 py-4">
        <h2 className="text-base font-semibold text-white">Agent Wallets</h2>
        <div className="flex items-center gap-2">
          {refreshing && <span className="text-xs text-gray-500 animate-pulse">Refreshing…</span>}
          {lastRefresh && <span className="text-[10px] text-gray-600">{lastRefresh.toLocaleTimeString()}</span>}
        </div>
      </div>
      <div className="space-y-4 p-5">
        <WalletCard label="Coordinator" address={coordinatorAddress} balanceLamports={local.coordinator} loading={loading} accent="purple" />
        {workerAddresses.map((addr, i) => (
          <WalletCard key={addr} label={`Worker ${i + 1}`} address={addr} balanceLamports={local.workers[i] ?? 0} loading={loading} accent="cyan" />
        ))}
        {!loading && workerAddresses.length === 0 && (
          <p className="py-4 text-center text-sm text-gray-600">No worker addresses configured.</p>
        )}
      </div>
    </div>
  );
}
