"use client";

import { useEffect, useRef, useState } from "react";
import type { AgentBalances } from "@/app/lib/types";

const CLUSTER   = process.env["NEXT_PUBLIC_SOLANA_CLUSTER"] ?? "devnet";
const CLUSTER_Q = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

interface Props {
  agentBalances:      AgentBalances;
  loading:            boolean;
  coordinatorAddress: string;
  workerAddresses:    string[];
}

function truncate(addr: string, head = 4, tail = 4): string {
  if (!addr) return "";
  if (addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

function formatSol(lamports: number): string {
  return (lamports / 1e9).toFixed(4);
}

function deltaSol(curr: number, prev: number): string {
  const diff = (curr - prev) / 1e9;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff.toFixed(4)}`;
}

interface CardProps {
  label:           string;
  sublabel?:       string;
  address:         string;
  balanceLamports: number;
  loading:         boolean;
  variant:         "coordinator" | "worker";
}

function CopyAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* noop */
    }
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onCopy}
        className="group flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] text-white/50 transition hover:bg-white/[0.04] hover:text-white/80"
        title={address || "no address"}
      >
        <span className="truncate">{address ? truncate(address, 6, 6) : "—"}</span>
        {copied ? (
          <span className="text-[10px] font-medium text-[#14F195]">copied</span>
        ) : (
          <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0 opacity-50 transition group-hover:opacity-100" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15 V6 a1 1 0 0 1 1-1 h9" />
          </svg>
        )}
      </button>

      {address && (
        <a
          href={`https://explorer.solana.com/address/${address}${CLUSTER_Q}`}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 rounded-md border border-white/[0.08] px-2 py-0.5 text-[10px] text-white/50 transition hover:border-white/20 hover:text-white"
        >
          Explorer
        </a>
      )}
    </div>
  );
}

function WalletCard({ label, sublabel, address, balanceLamports, loading, variant }: CardProps) {
  const prev = useRef<number>(balanceLamports);
  const [delta, setDelta] = useState<number | null>(null);

  useEffect(() => {
    if (prev.current !== balanceLamports && prev.current !== 0) {
      const diff = balanceLamports - prev.current;
      if (Math.abs(diff) > 0) {
        setDelta(diff);
        const id = setTimeout(() => setDelta(null), 3500);
        return () => clearTimeout(id);
      }
    }
    prev.current = balanceLamports;
    return;
  }, [balanceLamports]);

  const isCoord = variant === "coordinator";

  return (
    <div
      className={[
        "relative overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-xl transition-all",
        "hover:border-white/[0.12] hover:bg-white/[0.035]",
        isCoord ? "shadow-[0_0_40px_-22px_rgba(153,69,255,0.6)]" : "",
      ].join(" ")}
    >
      {/* Top border accent */}
      <div
        className="h-[2px] w-full"
        style={{
          background: isCoord
            ? "linear-gradient(90deg, #9945FF 0%, #14F195 100%)"
            : "linear-gradient(90deg, rgba(153,69,255,0.45), rgba(153,69,255,0.08))",
        }}
      />

      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/50">
              {label}
            </div>
            {sublabel && (
              <div className="mt-0.5 text-[10px] text-white/30">{sublabel}</div>
            )}
          </div>
          <span className="rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-white/40">
            SOL
          </span>
        </div>

        {loading ? (
          <div className="h-8 w-28 rounded-md shimmer" />
        ) : (
          <div className="flex items-baseline gap-3">
            <p className="font-mono text-2xl font-bold leading-none tracking-[-0.02em] text-white">
              {formatSol(balanceLamports)}
            </p>
            {delta !== null && (
              <span
                className={[
                  "animate-slide-in-right font-mono text-[11px] font-medium",
                  delta > 0 ? "text-[#14F195]" : "text-red-300",
                ].join(" ")}
              >
                {deltaSol(balanceLamports, balanceLamports - delta)} SOL
              </span>
            )}
          </div>
        )}

        <CopyAddress address={address} />
      </div>
    </div>
  );
}

export default function AgentWallets({
  agentBalances,
  loading,
  coordinatorAddress,
  workerAddresses,
}: Props) {
  const totalWorkerBalance = agentBalances.workers.reduce((s, v) => s + v, 0);

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-5">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">Agent Wallets</h2>
          <p className="mt-0.5 text-xs text-white/40">Live balances on {CLUSTER}</p>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 font-mono text-[11px] text-white/60">
          {loading ? "…" : `Σ ${formatSol(agentBalances.coordinator + totalWorkerBalance)}`}
        </span>
      </div>

      <div className="space-y-3 p-5">
        <WalletCard
          label="Coordinator"
          sublabel="escrow + fee authority"
          address={coordinatorAddress}
          balanceLamports={agentBalances.coordinator}
          loading={loading}
          variant="coordinator"
        />

        {workerAddresses.length > 0 && (
          <div className="flex items-center gap-3 pt-2">
            <div className="h-px flex-1 bg-white/[0.06]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/30">
              workers · {workerAddresses.length}
            </span>
            <div className="h-px flex-1 bg-white/[0.06]" />
          </div>
        )}

        {workerAddresses.map((addr, i) => (
          <WalletCard
            key={addr}
            label={`Worker ${i + 1}`}
            address={addr}
            balanceLamports={agentBalances.workers[i] ?? 0}
            loading={loading}
            variant="worker"
          />
        ))}

        {!loading && workerAddresses.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/[0.08] py-6 text-center text-xs text-white/40">
            No worker addresses configured.
          </div>
        )}
      </div>
    </div>
  );
}
