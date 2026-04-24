import type { Address } from "@solana/kit";

export enum JobStatus {
  Open      = "open",
  Claimed   = "claimed",
  Completed = "completed",
  Cancelled = "cancelled",
}

export interface JobAccount {
  id:             bigint;
  coordinator:    Address;
  worker:         Address | null;
  rewardLamports: bigint;
  description:    string;
  status:         JobStatus;
  createdAt:      bigint;
  bump:           number;
}

export interface JobPdaSeeds {
  coordinator: Address;
  jobId:       bigint;
}

export interface AgentConfig {
  rpcUrl:         string;
  wsUrl:          string;
  programId:      Address;
  rewardLamports: bigint;
  postIntervalMs: number;
  pollIntervalMs: number;
  reviewDelayMs:  number;
  maxSimDelayMs:  number;
}

export interface TrackedJob {
  id:       bigint;
  pda:      Address;
  postedAt: number;
  status:   JobStatus;
}
