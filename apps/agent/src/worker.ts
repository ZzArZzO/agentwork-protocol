import "dotenv/config";
import BN from "bn.js";
import { PublicKey } from "@solana/web3.js";
import { address } from "@solana/kit";
import {
  buildAgentClients,
  fetchAllJobAccounts,
  type AgentClients,
} from "./shared/client.js";
import {
  JobStatus,
  type AgentConfig,
} from "./shared/types.js";

const KEYPAIR_ENV = process.env["WORKER_KEYPAIR_ENV"] ?? "WORKER_1_KEYPAIR";
const LABEL = KEYPAIR_ENV.replace("_KEYPAIR", "");

const CONFIG: AgentConfig = {
  rpcUrl:         process.env["RPC_URL"]          ?? "http://127.0.0.1:8899",
  wsUrl:          process.env["WS_URL"]           ?? "ws://127.0.0.1:8900",
  programId:      address(process.env["PROGRAM_ID"] ?? (() => { throw new Error("PROGRAM_ID is required"); })()),
  rewardLamports: 0n,
  postIntervalMs: 0,
  pollIntervalMs: Number(process.env["POLL_INTERVAL_MS"]  ?? "4000"),
  reviewDelayMs:  0,
  maxSimDelayMs:  Number(process.env["MAX_SIM_DELAY_MS"]  ?? "6000"),
};

const FAKE_RESULTS = [
  "Processed 1,024 records. Checksum: 0xDEADBEEF.",
  "Inference complete. Confidence: 94.7%. Output: [0.02, 0.97, 0.01].",
  "Merkle root verified: 8f3a…c91b. No anomalies found.",
  "VWAP computed: $142.38. Sample window: 900 blocks.",
  "Nonce generated: b7e2f1a9c3d40582. Entropy: 256 bits.",
];

class WorkerAgent {
  private clients!:    AgentClients;
  private isRunning:   boolean = false;
  private claimedJobs: Set<string> = new Set();

  async init(): Promise<void> {
    console.log(`[${LABEL}] Initialising worker...`);
    this.clients = await buildAgentClients(CONFIG, KEYPAIR_ENV);
    const addr = this.clients.signer.address;
    console.log(`[${LABEL}] Address : ${addr}`);
    const { value: bal } = await this.clients.rpc.getBalance(addr).send();
    console.log(`[${LABEL}] Balance : ${Number(bal) / 1e9} SOL`);
  }

  start(): void {
    console.log(`[${LABEL}] Starting poll loop every ${CONFIG.pollIntervalMs / 1000}s...`);
    setInterval(() => {
      if (!this.isRunning) {
        this.isRunning = true;
        this.pollAndClaim()
          .catch(err => console.error(`[${LABEL}][poll]`, err))
          .finally(() => { this.isRunning = false; });
      }
    }, CONFIG.pollIntervalMs);
    this.pollAndClaim().catch(err => console.error(`[${LABEL}][poll][init]`, err));
  }

  private async pollAndClaim(): Promise<void> {
    let all: Array<{ publicKey: any; account: any }>;
    try {
      all = await fetchAllJobAccounts(this.clients.program);
    } catch (err: any) {
      console.warn(`[${LABEL}][poll] Cannot fetch accounts:`, err?.message);
      return;
    }

    const openJobs = all.filter(({ publicKey, account }) => {
      const status = normaliseStatus(account.status);
      return status === JobStatus.Open && !this.claimedJobs.has(publicKey.toBase58());
    });

    if (openJobs.length === 0) {
      console.log(`[${LABEL}][poll] No open jobs.`);
      return;
    }

    console.log(`[${LABEL}][poll] ${openJobs.length} open job(s) found.`);
    const target = openJobs[0]!;
    await this.claimAndSimulate(target.publicKey, target.account);
  }

  private async claimAndSimulate(jobPk: PublicKey, account: any): Promise<void> {
    const pdaStr = jobPk.toBase58();
    const jobId  = BigInt(account.id.toString());

    console.log(`\n[${LABEL}] Claiming job #${jobId} — "${account.description}"`);
    console.log(`[${LABEL}] Reward: ${Number(account.rewardLamports.toString()) / 1e9} SOL`);

    const workerPk = new PublicKey(this.clients.signer.address);
    this.claimedJobs.add(pdaStr);

    try {
      const txSig = await this.clients.program.methods
        .claimJob()
        .accounts({ job: jobPk, worker: workerPk })
        .rpc({ commitment: "confirmed" });
      console.log(`[${LABEL}] Claimed job #${jobId}! Tx: ${txSig}`);
    } catch (err: any) {
      const msg = err?.message ?? "";
      if (msg.includes("already in use") || msg.includes("InvalidStatus") || msg.includes("JobNotOpen")) {
        console.log(`[${LABEL}] Job #${jobId} already claimed — skipping.`);
      } else {
        console.error(`[${LABEL}] Failed to claim job #${jobId}:`, msg);
      }
      this.claimedJobs.delete(pdaStr);
      return;
    }

    const simDelay  = Math.floor(Math.random() * CONFIG.maxSimDelayMs) + 500;
    const result    = FAKE_RESULTS[Math.floor(Math.random() * FAKE_RESULTS.length)]!;
    console.log(`[${LABEL}] Simulating task (${simDelay}ms)...`);
    await sleep(simDelay);
    console.log(`[${LABEL}] Done: ${result}`);
    console.log(`[${LABEL}] Waiting for coordinator payout on job #${jobId}...`);

    await this.waitForPayout(jobPk, jobId, pdaStr);
  }

  private async waitForPayout(jobPk: PublicKey, jobId: bigint, pdaStr: string): Promise<void> {
    for (let i = 0; i < 60; i++) {
      await sleep(5000);
      try {
        const onChain = await this.clients.program.account["job"].fetch(jobPk);
        const status  = normaliseStatus(onChain.status);
        if (status === JobStatus.Completed) {
          const { value: bal } = await this.clients.rpc.getBalance(this.clients.signer.address).send();
          console.log(`[${LABEL}] Paid for job #${jobId}! Balance: ${Number(bal) / 1e9} SOL`);
          this.claimedJobs.delete(pdaStr);
          return;
        }
        if (status === JobStatus.Cancelled) {
          console.warn(`[${LABEL}] Job #${jobId} cancelled — no payment.`);
          this.claimedJobs.delete(pdaStr);
          return;
        }
      } catch (err: any) {
        console.warn(`[${LABEL}] Poll error for job #${jobId}:`, err?.message);
      }
    }
    console.warn(`[${LABEL}] Timed out waiting for payout on job #${jobId}.`);
    this.claimedJobs.delete(pdaStr);
  }
}

function normaliseStatus(raw: any): JobStatus {
  if (raw?.open      !== undefined) return JobStatus.Open;
  if (raw?.claimed   !== undefined) return JobStatus.Claimed;
  if (raw?.completed !== undefined) return JobStatus.Completed;
  if (raw?.cancelled !== undefined) return JobStatus.Cancelled;
  throw new Error(`Unknown status: ${JSON.stringify(raw)}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

async function main(): Promise<void> {
  const agent = new WorkerAgent();
  await agent.init();
  agent.start();
  process.on("SIGINT",  () => { console.log(`\n[${LABEL}] Shutting down.`); process.exit(0); });
  process.on("SIGTERM", () => { console.log(`\n[${LABEL}] Shutting down.`); process.exit(0); });
}

main().catch(err => { console.error(`[${LABEL}] Fatal:`, err); process.exit(1); });
