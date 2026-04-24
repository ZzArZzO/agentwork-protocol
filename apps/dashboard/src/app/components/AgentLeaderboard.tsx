"use client";

import type { AgentProfileData } from "@/app/lib/types";

const CLUSTER   = process.env["NEXT_PUBLIC_SOLANA_CLUSTER"] ?? "devnet";
const CLUSTER_Q = CLUSTER === "mainnet-beta" ? "" : `?cluster=${CLUSTER}`;

interface Props {
  agents:  AgentProfileData[];
  loading: boolean;
}

function shortPubkey(pk: string, head = 4, tail = 6): string {
  if (pk.length <= head + tail + 3) return pk;
  return `${pk.slice(0, head)}…${pk.slice(-tail)}`;
}

function medalGradient(rank: number): string {
  if (rank === 1) return "from-yellow-300 via-yellow-400 to-amber-600";
  if (rank === 2) return "from-gray-200 via-gray-300 to-gray-500";
  if (rank === 3) return "from-orange-300 via-orange-500 to-orange-700";
  return "from-white/10 via-white/5 to-white/10";
}

function medalGlow(rank: number): string {
  if (rank === 1) return "shadow-[0_0_24px_-6px_rgba(250,204,21,0.55)]";
  if (rank === 2) return "shadow-[0_0_24px_-8px_rgba(209,213,219,0.45)]";
  if (rank === 3) return "shadow-[0_0_24px_-8px_rgba(249,115,22,0.45)]";
  return "";
}

function scoreColor(score: number): string {
  if (score >= 700) return "text-[#14F195]";
  if (score >= 300) return "text-[#FFB020]";
  return "text-red-300";
}

function CapabilityPill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-md bg-[#9945FF]/[0.12] px-2 py-0.5 text-[10.5px] font-medium text-purple-200 ring-1 ring-inset ring-[#9945FF]/25">
      {label}
    </span>
  );
}

function ScoreBar({ score }: { score: number }) {
  const pct = Math.max(2, Math.min(100, (score / 1000) * 100));
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <div
        className="h-full rounded-full"
        style={{
          width: `${pct}%`,
          background: "linear-gradient(90deg, #9945FF 0%, #14F195 100%)",
          boxShadow: "0 0 12px -2px rgba(153,69,255,0.6)",
        }}
      />
    </div>
  );
}

function Avatar({ pubkey, size = 56 }: { pubkey: string; size?: number }) {
  const hash = pubkey.split("").reduce((s, c) => s + c.charCodeAt(0), 0);
  const hue = (hash * 37) % 360;
  const style = {
    width:  size,
    height: size,
    background:
      `conic-gradient(from ${hue}deg, #9945FF, #14F195, #9945FF)`,
  };
  return (
    <div
      className="relative shrink-0 overflow-hidden rounded-full p-[2px]"
      style={style}
    >
      <div className="flex h-full w-full items-center justify-center rounded-full bg-[#0a0a0f] font-mono text-[11px] text-white/70">
        {pubkey.slice(0, 2).toUpperCase()}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center gap-3 py-14 text-center">
      <svg viewBox="0 0 64 64" className="h-14 w-14 text-white/20" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="22" cy="32" r="10" />
        <circle cx="42" cy="32" r="10" />
        <path d="M32 32h0" strokeLinecap="round" />
        <path d="M12 12 L18 18 M52 12 L46 18" strokeLinecap="round" opacity="0.6" />
      </svg>
      <div>
        <p className="text-sm font-medium text-white/70">No agents registered yet</p>
        <p className="mt-1 text-xs text-white/40">
          Register an agent profile on-chain to appear on the leaderboard.
        </p>
      </div>
    </div>
  );
}

function ChampionCard({ agent }: { agent: AgentProfileData }) {
  const explorerUrl = `https://explorer.solana.com/address/${agent.pubkey}${CLUSTER_Q}`;
  const pct = Math.max(2, Math.min(100, (agent.reputationScore / 1000) * 100));

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-[#9945FF]/25 bg-white/[0.03] p-6 backdrop-blur-xl transition-all hover:border-[#9945FF]/50">
      <div
        className="pointer-events-none absolute inset-0 opacity-80"
        style={{
          background:
            "radial-gradient(ellipse 60% 80% at 0% 0%, rgba(153,69,255,0.18), transparent 60%), radial-gradient(ellipse 50% 80% at 100% 100%, rgba(20,241,149,0.12), transparent 60%)",
        }}
      />
      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center">
        {/* Left: avatar + identity */}
        <div className="flex items-center gap-4 lg:w-[320px]">
          <div className="relative">
            <Avatar pubkey={agent.pubkey} size={64} />
            <div
              className={`absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br ${medalGradient(1)} ${medalGlow(1)} text-[11px] font-bold text-black ring-2 ring-[#0a0a0f]`}
            >
              1
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-medium uppercase tracking-[0.22em] text-[#14F195]">
              Reigning Champion
            </div>
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block truncate font-mono text-sm text-white transition hover:text-[#14F195]"
              title={agent.pubkey}
            >
              {shortPubkey(agent.pubkey, 6, 6)}
            </a>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {agent.capabilities.length > 0 ? (
                agent.capabilities.slice(0, 4).map(cap => (
                  <CapabilityPill key={cap} label={cap} />
                ))
              ) : (
                <span className="text-[11px] text-white/30">no capabilities declared</span>
              )}
            </div>
          </div>
        </div>

        {/* Middle: reputation bar */}
        <div className="flex-1 lg:px-6">
          <div className="flex items-baseline justify-between">
            <span className="text-[10px] font-medium uppercase tracking-[0.22em] text-white/40">
              Reputation
            </span>
            <span className="font-mono text-[11px] text-white/40">/ 1000</span>
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="font-mono text-[46px] font-bold leading-none tracking-[-0.04em] text-white">
              {agent.reputationScore}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full"
              style={{
                width: `${pct}%`,
                background: "linear-gradient(90deg, #9945FF 0%, #14F195 100%)",
                boxShadow: "0 0 16px -2px rgba(20,241,149,0.6)",
              }}
            />
          </div>
        </div>

        {/* Right: stats */}
        <div className="grid grid-cols-2 gap-4 lg:w-[240px]">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/40">
              Jobs Done
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-white">
              {agent.jobsCompleted}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/40">
              Earned
            </div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#14F195]">
              {agent.totalEarnedSol.toFixed(3)}
              <span className="ml-1 text-[11px] font-normal text-white/40">SOL</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AgentRow({ agent, rank }: { agent: AgentProfileData; rank: number }) {
  const explorerUrl = `https://explorer.solana.com/address/${agent.pubkey}${CLUSTER_Q}`;
  const isTop3 = rank <= 3;

  return (
    <div className="group grid grid-cols-12 items-center gap-4 rounded-2xl border border-white/[0.05] bg-white/[0.02] px-5 py-4 backdrop-blur-xl transition-all hover:border-white/[0.12] hover:bg-white/[0.04]">
      {/* Rank medal */}
      <div className="col-span-1 flex items-center">
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br ${medalGradient(rank)} ${medalGlow(rank)} font-mono text-xs font-bold ${isTop3 ? "text-black" : "text-white/60"} ring-1 ring-white/10`}
        >
          {rank}
        </div>
      </div>

      {/* Agent + caps */}
      <div className="col-span-5 flex min-w-0 items-center gap-3">
        <Avatar pubkey={agent.pubkey} size={36} />
        <div className="min-w-0 flex-1">
          <a
            href={explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate font-mono text-[13px] text-white/90 transition hover:text-[#14F195]"
            title={agent.pubkey}
          >
            {shortPubkey(agent.pubkey, 6, 6)}
          </a>
          <div className="mt-1 flex flex-wrap gap-1">
            {agent.capabilities.length > 0 ? (
              agent.capabilities.slice(0, 3).map(cap => (
                <CapabilityPill key={cap} label={cap} />
              ))
            ) : (
              <span className="text-[10px] text-white/30">—</span>
            )}
            {agent.capabilities.length > 3 && (
              <span className="text-[10px] text-white/40">+{agent.capabilities.length - 3}</span>
            )}
          </div>
        </div>
      </div>

      {/* Score bar */}
      <div className="col-span-3">
        <div className="flex items-center gap-3">
          <ScoreBar score={agent.reputationScore} />
          <span className={`font-mono text-xs tabular-nums ${scoreColor(agent.reputationScore)}`}>
            {agent.reputationScore}
          </span>
        </div>
      </div>

      {/* Jobs */}
      <div className="col-span-1 text-right">
        <div className="font-mono text-sm text-white/90">{agent.jobsCompleted}</div>
        <div className="text-[10px] uppercase tracking-wider text-white/30">jobs</div>
      </div>

      {/* Earned */}
      <div className="col-span-2 text-right">
        <div className="font-mono text-sm text-[#14F195]">
          {agent.totalEarnedSol.toFixed(3)}
          <span className="ml-1 text-[10px] text-white/40">SOL</span>
        </div>
      </div>
    </div>
  );
}

export default function AgentLeaderboard({ agents, loading }: Props) {
  const [champion, ...rest] = agents;

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-6 py-5">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-white">Agent Leaderboard</h2>
          <p className="mt-0.5 text-xs text-white/40">Ranked by on-chain reputation score</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 font-mono text-[11px] text-white/60">
          <span className="h-1.5 w-1.5 rounded-full bg-[#9945FF]" />
          {loading ? "…" : `${agents.length} agents`}
        </span>
      </div>

      <div className="space-y-3 p-5">
        {loading ? (
          <>
            <div className="h-36 w-full rounded-2xl shimmer" />
            <div className="h-16 w-full rounded-2xl shimmer" />
            <div className="h-16 w-full rounded-2xl shimmer" />
            <div className="h-16 w-full rounded-2xl shimmer" />
          </>
        ) : agents.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            {champion && <ChampionCard agent={champion} />}
            {rest.length > 0 && (
              <div className="mt-3 space-y-2">
                {rest.map((agent, i) => (
                  <AgentRow key={agent.pubkey} agent={agent} rank={i + 2} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
