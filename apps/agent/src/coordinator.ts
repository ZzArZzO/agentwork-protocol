import "dotenv/config";
import BN from "bn.js";
import { PublicKey } from "@solana/web3.js";
import { address } from "@solana/kit";
import {
  buildAgentClients,
  deriveJobPda,
  fetchAllJobAccounts,
  type AgentClients,
} from "./shared/client.js";
import {
  JobStatus,
  type AgentConfig,
  type TrackedJob,
} from "./shared/types.js";

const CONFIG: AgentConfig = {
  rpcUrl:         process.env["RPC_URL"]           ?? "http://127.0.0.1:8899",
  wsUrl:          process.env["WS_URL"]            ?? "ws://127.0.0.1:8900",
  programId:      address(process.env["PROGRAM_ID"] ?? (() => { throw new Error("PROGRAM_ID is required"); })()),
  rewardLamports: BigInt(process.env["REWARD_LAMPORTS"] ?? "10000000"),
  postIntervalMs: Number(process.env["POST_INTERVAL_MS"] ?? "15000"),
  pollIntervalMs: Number(process.env["POLL_INTERVAL_MS"] ?? "5000"),
  reviewDelayMs:  Number(process.env["REVIEW_DELAY_MS"]  ?? "8000"),
  maxSimDelayMs:  0,
};

const JOB_DESCRIPTIONS = [
  "Fetch and summarise on-chain token price data",
  "Validate merkle proof for batch #42",
  "Generate cryptographic nonce for oracle round",
  "Compress and archive transaction log segment",
  "Run inference on attached ONNX model snapshot",
  "Cross-reference NFT metadata with off-chain registry",
  "Compute rolling VWAP for SOL/USDC pair",
  "Audit recent program CPI call graph",
];

class CoordinatorAgent {
  private clients!:    AgentClients;
  private trackedJobs: Map<bigint, TrackedJob> = new Map();
  private nextJobId:   bigint = 1n;
  private isPosting:   boolean = false;
  private isPolling:   boolean = false;

  async init(): Promise<void> {
    console.log("[Coordinator] Initialising...");
    this.clients = await buildAgentClients(CONFIG, "COORDINATOR_KEYPAIR");
    const addr = this.clients.signer.address;
    console.log(`[Coordinator] Address : ${addr}`);
    const { value: bal } = await this.clients.rpc.getBalance(addr).send();
    console.log(`[Coordinator] Balance : ${Number(bal) / 1e9} SOL`);
    await this.syncNextJobId();
  }

  private async syncNextJobId(): Promise<void> {
    try {
      const all = await fetchAllJobAccounts(this.clients.program);
      for (const { account } of all) {
        if (account.coordinator.toBase58() === this.clients.signer.address) {
          const id = BigInt(account.id.toString());
          if (id >= this.nextJobId) this.nextJobId = id + 1n;
        }
      }
      console.log(`[Coordinator] Resuming from jobId=${this.nextJobId}`);
    } catch {
      console.warn("[Coordinator] No existing jobs found — starting from 1.");
    }
  }

  start(): void {
    console.log(`[Coordinator] Starting — post/${CONFIG.postIntervalMs}ms poll/${CONFIG.pollIntervalMs}ms`);

    setInterval(() => {
      if (!this.isPosting) {
        this.isPosting = true;
        this.postNewJob()
          .catch(err => console.error("[Coordinator][post]", err))
          .finally(() => { this.isPosting = false; });
      }
    }, CONFIG.postIntervalMs);

    setInterval(() => {
      if (!this.isPolling) {
        this.isPolling = true;
        this.pollAndComplete()
          .catch(err => console.error("[Coordinator][poll]", err))
          .finally(() => { this.isPolling = false; });
      }
    }, CONFIG.pollIntervalMs);

    this.postNewJob().catch(err => console.error("[Coordinator][post][init]", err));
  }

  private async postNewJob(): Promise<void> {
    const jobId = this.nextJobId;
    const description = JOB_DESCRIPTIONS[Math.floor(Math.random() * JOB_DESCRIPTIONS.length)]!;
    console.log(`\n[Coordinator] Posting job #${jobId}: "${description}"`);

    const coordinatorAddr = this.clients.signer.address;
    const { pda } = await deriveJobPda({ coordinator: coordinatorAddr, jobId }, CONFIG.programId);

    const coordinatorPk = new PublicKey(coordinatorAddr);
    const jobPk         = new PublicKey(pda);

    try {
      const txSig = await this.clients.program.methods
        .postJob(new BN(jobId.toString()), new BN(CONFIG.rewardLamports.toString()), description)
        .accounts({
          job:          jobPk,
          coordinator:  coordinatorPk,
          systemProgram: new PublicKey("11111111111111111111111111111111"),
        })
        .rpc({ commitment: "confirmed" });

      console.log(`[Coordinator] Job #${jobId} posted. Tx: ${txSig}`);
      this.trackedJobs.set(jobId, { id: jobId, pda, postedAt: Date.now(), status: JobStatus.Open });
      this.nextJobId = jobId + 1n;
    } catch (err: any) {
      if (err?.message?.includes("already in use")) {
        console.warn(`[Coordinator] Job #${jobId} PDA already exists, skipping.`);
        this.nextJobId = jobId + 1n;
      } else {
        console.error(`[Coordinator] Failed to post job #${jobId}:`, err?.message);
      }
    }
  }

  private async pollAndComplete(): Promise<void> {
    const now = Date.now();
    const pending = [...this.trackedJobs.values()].filter(
      t => t.status === JobStatus.Open || t.status === JobStatus.Claimed
    );
    if (pending.length === 0) return;

    for (const tracked of pending) {
      try {
        const jobPk = new PublicKey(tracked.pda);
        const onChain = await this.clients.program.account["job"].fetch(jobPk);
        const status = normaliseStatus(onChain.status);
        tracked.status = status;

        if (status === JobStatus.Completed || status === JobStatus.Cancelled) {
          this.trackedJobs.delete(tracked.id);
          continue;
        }

        if (status === JobStatus.Claimed && (now - tracked.postedAt) >= CONFIG.reviewDelayMs) {
          await this.completeJob(tracked, onChain);
        }
      } catch (err: any) {
        if (!err?.message?.includes("Account does not exist")) {
          console.error(`[Coordinator][poll] Job #${tracked.id}:`, err?.message);
        }
      }
    }
  }

  private async completeJob(tracked: TrackedJob, onChain: any): Promise<void> {
    console.log(`\n[Coordinator] Completing job #${tracked.id}...`);
    const coordinatorPk = new PublicKey(this.clients.signer.address);
    const jobPk         = new PublicKey(tracked.pda);
    const workerPk: PublicKey | null = onChain.worker ?? null;

    if (!workerPk) {
      console.warn(`[Coordinator] Job #${tracked.id} has no worker — cannot complete.`);
      return;
    }

    try {
      const txSig = await this.clients.program.methods
        .completeJob()
        .accounts({
          job:          jobPk,
          coordinator:  coordinatorPk,
          worker:       workerPk,
          systemProgram: new PublicKey("11111111111111111111111111111111"),
        })
        .rpc({ commitment: "confirmed" });

      console.log(`[Coordinator] Job #${tracked.id} completed! Tx: ${txSig}`);
      tracked.status = JobStatus.Completed;
      this.trackedJobs.delete(tracked.id);

      const { value: bal } = await this.clients.rpc.getBalance(this.clients.signer.address).send();
      console.log(`[Coordinator] Balance: ${Number(bal) / 1e9} SOL`);
    } catch (err: any) {
      console.error(`[Coordinator] Failed to complete job #${tracked.id}:`, err?.message);
    }
  }
}

function normaliseStatus(raw: any): JobStatus {
  if (raw?.open      !== undefined) return JobStatus.Open;
  if (raw?.claimed   !== undefined) return JobStatus.Claimed;
  if (raw?.completed !== undefined) return JobStatus.Completed;
  if (raw?.cancelled !== undefined) return JobStatus.Cancelled;
  throw new Error(`Unknown status: ${JSON.stringify(raw)}`);
}

async function main(): Promise<void> {
  const agent = new CoordinatorAgent();
  await agent.init();
  agent.start();
  process.on("SIGINT",  () => { console.log("\n[Coordinator] Shutting down."); process.exit(0); });
  process.on("SIGTERM", () => { console.log("\n[Coordinator] Shutting down."); process.exit(0); });
}

main().catch(err => { console.error("[Coordinator] Fatal:", err); process.exit(1); });
