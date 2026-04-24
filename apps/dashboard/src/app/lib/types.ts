export type JobStatus = "Open" | "Claimed" | "Completed" | "Cancelled";

export interface Job {
  id:             string;
  description:    string;
  rewardLamports: number;
  status:         JobStatus;
  workerAddress:  string | null;
  txSignature:    string | null;
  createdAt:      number;
}

export interface AgentBalances {
  coordinator: number;
  workers:     number[];
}

export interface ApiResponse {
  jobs:          Job[];
  agentBalances: AgentBalances;
  fetchedAt:     number;
}

export interface AgentProfileData {
  pubkey:           string;
  owner:            string;
  capabilities:     string[];
  jobsCompleted:    number;
  jobsFailed:       number;
  reputationScore:  number;
  totalEarnedSol:   number;
  registeredAt:     number;
}
