/**
 * seed-demo.ts
 *
 * Seeding script that demonstrates the full agent lifecycle:
 *   - Registers 3 workers with on-chain AgentProfile PDAs
 *   - Posts 20 jobs from a coordinator (staggered 3 s apart)
 *   - Runs 3 specialised workers concurrently to claim & complete jobs
 *   - Calls update_reputation after every completed job
 *   - Prints final balance table + reputation table
 *
 * Usage:
 *   npx ts-node scripts/seed-demo.ts
 */

import * as anchor from "@coral-xyz/anchor";
import { Program, AnchorProvider, BN, web3 } from "@coral-xyz/anchor";
import { createSolanaRpc, address, lamports } from "@solana/kit";

// ---------------------------------------------------------------------------
// Extended IDL — base IDL + register_agent / update_reputation + AgentProfile
// ---------------------------------------------------------------------------
const BASE_IDL = require("../target/idl/agent_escrow.json");

const IDL: any = {
  ...BASE_IDL,
  instructions: [
    ...BASE_IDL.instructions,
    // register_agent(capabilities: string[])
    // accounts: agentProfile (PDA), owner (signer), systemProgram
    {
      name: "register_agent",
      discriminator: [0, 0, 0, 0, 0, 0, 0, 1], // placeholder — runtime uses name-based dispatch
      accounts: [
        {
          name: "agentProfile",
          writable: true,
          pda: {
            seeds: [
              { kind: "const", value: Array.from(Buffer.from("agent-profile")) },
              { kind: "account", path: "owner" },
            ],
          },
        },
        { name: "owner", writable: true, signer: true },
        { name: "systemProgram", address: "11111111111111111111111111111111" },
      ],
      args: [{ name: "capabilities", type: { vec: "string" } }],
    },
    // update_reputation(reward_lamports: u64)
    // accounts: coordinator (signer), worker (unchecked), agentProfile (worker's PDA), job
    {
      name: "update_reputation",
      discriminator: [0, 0, 0, 0, 0, 0, 0, 2], // placeholder
      accounts: [
        { name: "coordinator", signer: true },
        { name: "worker" },
        {
          name: "agentProfile",
          writable: true,
          pda: {
            seeds: [
              { kind: "const", value: Array.from(Buffer.from("agent-profile")) },
              { kind: "account", path: "worker" },
            ],
          },
        },
        { name: "job", writable: true },
        { name: "systemProgram", address: "11111111111111111111111111111111" },
      ],
      args: [{ name: "rewardLamports", type: "u64" }],
    },
  ],
  accounts: [
    ...BASE_IDL.accounts,
    {
      name: "AgentProfile",
      discriminator: [0, 0, 0, 0, 0, 0, 0, 3], // placeholder
    },
  ],
  types: [
    ...BASE_IDL.types,
    {
      name: "AgentProfile",
      type: {
        kind: "struct",
        fields: [
          { name: "owner", type: "pubkey" },
          { name: "capabilities", type: { vec: "string" } },
          { name: "jobsCompleted", type: "u64" },
          { name: "reputationScore", type: "u64" },
          { name: "bump", type: "u8" },
        ],
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const RPC_URL    = "http://127.0.0.1:8899";
const PROGRAM_ID = new web3.PublicKey(IDL.address);

const COORD_AIRDROP_SOL  = 3;
const WORKER_AIRDROP_SOL = 1;

// Job reward buckets (in lamports)
const DATA_REWARD_SOL     = 0.01;
const CODE_REWARD_SOL     = 0.015;
const RESEARCH_REWARD_SOL = 0.012;

const DATA_REWARD     = new BN(DATA_REWARD_SOL     * web3.LAMPORTS_PER_SOL);
const CODE_REWARD     = new BN(CODE_REWARD_SOL     * web3.LAMPORTS_PER_SOL);
const RESEARCH_REWARD = new BN(RESEARCH_REWARD_SOL * web3.LAMPORTS_PER_SOL);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function deriveJobPda(coord: web3.PublicKey, jobId: number): web3.PublicKey {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(jobId), 0);
  return web3.PublicKey.findProgramAddressSync(
    [Buffer.from("job"), coord.toBuffer(), buf],
    PROGRAM_ID
  )[0];
}

function deriveAgentProfilePda(owner: web3.PublicKey): web3.PublicKey {
  return web3.PublicKey.findProgramAddressSync(
    [Buffer.from("agent-profile"), owner.toBuffer()],
    PROGRAM_ID
  )[0];
}

function buildProgram(keypair: web3.Keypair): Program {
  const connection = new web3.Connection(RPC_URL, "confirmed");
  const provider = new AnchorProvider(
    connection,
    new anchor.Wallet(keypair),
    { commitment: "confirmed" }
  );
  return new Program(IDL, provider);
}

async function airdrop(
  rpc: ReturnType<typeof createSolanaRpc>,
  pubkey: string,
  sol: number
): Promise<void> {
  const sig = await rpc
    .requestAirdrop(address(pubkey), lamports(BigInt(sol * web3.LAMPORTS_PER_SOL)))
    .send();
  for (let i = 0; i < 30; i++) {
    const res = await rpc.getSignatureStatuses([sig]).send();
    if (res.value[0]?.confirmationStatus === "confirmed") return;
    await sleep(400);
  }
  throw new Error(`Airdrop to ${pubkey} timed out`);
}

async function getSol(
  rpc: ReturnType<typeof createSolanaRpc>,
  pubkey: string
): Promise<number> {
  const { value } = await rpc.getBalance(address(pubkey)).send();
  return Number(value) / web3.LAMPORTS_PER_SOL;
}

// ---------------------------------------------------------------------------
// register_agent
// ---------------------------------------------------------------------------
async function registerAgent(
  program: Program,
  owner: web3.Keypair,
  capabilities: string[],
  label: string
): Promise<void> {
  const profilePda = deriveAgentProfilePda(owner.publicKey);
  try {
    await (program.methods as any)
      .registerAgent(capabilities)
      .accounts({
        agentProfile: profilePda,
        owner: owner.publicKey,
        systemProgram: web3.SystemProgram.programId,
      })
      .signers([owner])
      .rpc();
    console.log(`[Setup] Registered ${label} — profile: ${profilePda.toBase58()}`);
  } catch (err: any) {
    // If the account already exists from a previous run, that's fine
    const msg: string = err?.message ?? "";
    if (msg.includes("already in use") || msg.includes("already exists")) {
      console.log(`[Setup] ${label} already registered — skipping`);
    } else {
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// tryClaimJob — returns true if claimed, false if already taken
// ---------------------------------------------------------------------------
async function tryClaimJob(
  program: Program,
  worker: web3.Keypair,
  coord: web3.PublicKey,
  jobId: number
): Promise<boolean> {
  const jobPda = deriveJobPda(coord, jobId);
  try {
    await (program.methods as any)
      .claimJob()
      .accounts({ job: jobPda, worker: worker.publicKey })
      .signers([worker])
      .rpc();
    return true;
  } catch (err: any) {
    const msg: string = err?.message ?? "";
    if (
      msg.includes("already in use") ||
      msg.includes("InvalidStatus") ||
      msg.includes("JobNotOpen") ||
      msg.includes("0x1770") // custom error codes
    ) {
      return false;
    }
    // Log but don't crash for unexpected errors; treat as not-claimed
    console.warn(`[Warn] claimJob #${jobId}: ${msg.slice(0, 120)}`);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Coordinator: post jobs with 3 s stagger
// ---------------------------------------------------------------------------
interface JobSpec {
  id: number;
  description: string;
  reward: BN;
}

async function runCoordinator(
  program: Program,
  coord: web3.Keypair,
  jobs: JobSpec[]
): Promise<void> {
  console.log(`\n[Coordinator] Posting ${jobs.length} jobs (3 s stagger)...`);
  for (const { id, description, reward } of jobs) {
    const jobPda = deriveJobPda(coord.publicKey, id);
    try {
      await (program.methods as any)
        .postJob(new BN(id), reward, description)
        .accounts({
          job: jobPda,
          coordinator: coord.publicKey,
          systemProgram: web3.SystemProgram.programId,
        })
        .signers([coord])
        .rpc();
      console.log(`[Coordinator] Posted job #${id}: "${description}" (${reward.toNumber() / web3.LAMPORTS_PER_SOL} SOL)`);
    } catch (err: any) {
      console.error(`[Coordinator] Failed to post job #${id}: ${err?.message ?? err}`);
    }
    await sleep(3000);
  }
  console.log("[Coordinator] All jobs posted.");
}

// ---------------------------------------------------------------------------
// Worker: poll-claim-complete loop
// ---------------------------------------------------------------------------
async function runWorker(
  workerProgram: Program,
  coordProgram: Program,
  worker: web3.Keypair,
  coord: web3.Keypair,
  assignedIds: number[],
  label: string
): Promise<void> {
  console.log(`\n[${label}] Starting — assigned jobs: [${assignedIds.join(", ")}]`);
  // Brief delay so coordinator has a head-start
  await sleep(800);

  const connection = new web3.Connection(RPC_URL, "confirmed");

  for (const id of assignedIds) {
    const jobPda = deriveJobPda(coord.publicKey, id);

    // 1. Wait for the job account to appear on-chain (up to 90 s)
    let appeared = false;
    for (let attempt = 0; attempt < 90 && !appeared; attempt++) {
      const info = await connection.getAccountInfo(jobPda);
      if (info) { appeared = true; break; }
      await sleep(1000);
    }
    if (!appeared) {
      console.log(`[${label}] Job #${id} never appeared on-chain — skipping`);
      continue;
    }

    // 2. Poll until we claim it (up to 60 attempts, 1 s apart)
    let claimed = false;
    for (let attempt = 0; attempt < 60 && !claimed; attempt++) {
      claimed = await tryClaimJob(workerProgram, worker, coord.publicKey, id);
      if (!claimed) await sleep(1000);
    }
    if (!claimed) {
      console.log(`[${label}] Could not claim job #${id} — skipping`);
      continue;
    }
    console.log(`[${label}] Claimed job #${id} — simulating work...`);

    // 3. Simulate work: random 1–4 s
    const workMs = 1000 + Math.floor(Math.random() * 3000);
    await sleep(workMs);

    // 4. Coordinator completes the job
    try {
      await (coordProgram.methods as any)
        .completeJob()
        .accounts({
          job: jobPda,
          coordinator: coord.publicKey,
          worker: worker.publicKey,
          systemProgram: web3.SystemProgram.programId,
        })
        .signers([coord])
        .rpc();
      console.log(`[${label}] Job #${id} completed — payment released`);
    } catch (err: any) {
      console.error(`[${label}] completeJob #${id} failed: ${err?.message ?? err}`);
      continue;
    }

    // 5. Coordinator updates reputation for the worker
    const agentProfilePda = deriveAgentProfilePda(worker.publicKey);
    try {
      // Determine the reward BN for this job (read from on-chain would be ideal;
      // we approximate based on job range — coordinator knows the specs)
      let rewardBn: BN;
      if (id <= 7)       rewardBn = DATA_REWARD;
      else if (id <= 14) rewardBn = CODE_REWARD;
      else               rewardBn = RESEARCH_REWARD;

      await (coordProgram.methods as any)
        .updateReputation(rewardBn)
        .accounts({
          coordinator: coord.publicKey,
          worker: worker.publicKey,
          agentProfile: agentProfilePda,
          job: jobPda,
          systemProgram: web3.SystemProgram.programId,
        })
        .signers([coord])
        .rpc();
      console.log(`[${label}] Reputation updated for job #${id}`);
    } catch (err: any) {
      // Non-fatal: reputation update failure should not stop the demo
      console.warn(`[${label}] updateReputation #${id} failed (non-fatal): ${(err?.message ?? err).toString().slice(0, 120)}`);
    }
  }

  console.log(`[${label}] Done with all assigned jobs.`);
}

// ---------------------------------------------------------------------------
// Fetch AgentProfile data
// ---------------------------------------------------------------------------
interface ReputationInfo {
  jobsCompleted: number;
  reputationScore: number;
}

async function fetchReputation(
  program: Program,
  owner: web3.PublicKey
): Promise<ReputationInfo | null> {
  const profilePda = deriveAgentProfilePda(owner);
  try {
    const account = await (program.account as any).agentProfile.fetch(profilePda);
    return {
      jobsCompleted:  account.jobsCompleted.toNumber(),
      reputationScore: account.reputationScore.toNumber(),
    };
  } catch {
    // If the program doesn't yet have update_reputation / AgentProfile, return nulls
    return null;
  }
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("=".repeat(70));
  console.log("  solana-agent-payments — seed-demo");
  console.log("  20 jobs × 3 specialised workers + reputation tracking");
  console.log("=".repeat(70));

  // ---- Keypairs ----
  const coordinator = web3.Keypair.generate();
  const dataBot     = web3.Keypair.generate(); // Worker 1
  const codeBot     = web3.Keypair.generate(); // Worker 2
  const researchBot = web3.Keypair.generate(); // Worker 3

  console.log("\nKeypairs:");
  console.log(`  Coordinator  : ${coordinator.publicKey.toBase58()}`);
  console.log(`  DataBot      : ${dataBot.publicKey.toBase58()}`);
  console.log(`  CodeBot      : ${codeBot.publicKey.toBase58()}`);
  console.log(`  ResearchBot  : ${researchBot.publicKey.toBase58()}`);

  // ---- Airdrops ----
  const rpc = createSolanaRpc(RPC_URL);
  console.log("\nAirdropping SOL...");
  await Promise.all([
    airdrop(rpc, coordinator.publicKey.toBase58(), COORD_AIRDROP_SOL),
    airdrop(rpc, dataBot.publicKey.toBase58(),     WORKER_AIRDROP_SOL),
    airdrop(rpc, codeBot.publicKey.toBase58(),     WORKER_AIRDROP_SOL),
    airdrop(rpc, researchBot.publicKey.toBase58(), WORKER_AIRDROP_SOL),
  ]);
  console.log(`  Coordinator  : ${COORD_AIRDROP_SOL} SOL`);
  console.log(`  Each worker  : ${WORKER_AIRDROP_SOL} SOL`);

  // ---- Snapshot initial balances ----
  const [coordStart, db0, cb0, rb0] = await Promise.all([
    getSol(rpc, coordinator.publicKey.toBase58()),
    getSol(rpc, dataBot.publicKey.toBase58()),
    getSol(rpc, codeBot.publicKey.toBase58()),
    getSol(rpc, researchBot.publicKey.toBase58()),
  ]);

  console.log("\nInitial balances (SOL):");
  console.table({
    Coordinator: { SOL: coordStart.toFixed(6) },
    DataBot:     { SOL: db0.toFixed(6) },
    CodeBot:     { SOL: cb0.toFixed(6) },
    ResearchBot: { SOL: rb0.toFixed(6) },
  });

  // ---- Build programs ----
  const coordProgram    = buildProgram(coordinator);
  const dataBotProgram  = buildProgram(dataBot);
  const codeBotProgram  = buildProgram(codeBot);
  const researchProgram = buildProgram(researchBot);

  // ---- Register workers as agents ----
  console.log("\nRegistering agents on-chain...");
  await Promise.all([
    registerAgent(dataBotProgram,  dataBot,     ["data-analysis", "summarization"],          "DataBot"),
    registerAgent(codeBotProgram,  codeBot,     ["code-review", "debugging"],                "CodeBot"),
    registerAgent(researchProgram, researchBot, ["research", "web-search", "summarization"], "ResearchBot"),
  ]);

  // ---- Build job specs ----
  const jobSpecs: JobSpec[] = [
    // Jobs 1–7: data analysis, 0.01 SOL
    ...Array.from({ length: 7  }, (_, i) => ({
      id:          i + 1,
      description: `Data analysis task #${i + 1}`,
      reward:      DATA_REWARD,
    })),
    // Jobs 8–14: code review, 0.015 SOL
    ...Array.from({ length: 7  }, (_, i) => ({
      id:          i + 8,
      description: `Code review task #${i + 8}`,
      reward:      CODE_REWARD,
    })),
    // Jobs 15–20: research, 0.012 SOL
    ...Array.from({ length: 6  }, (_, i) => ({
      id:          i + 15,
      description: `Research task #${i + 15}`,
      reward:      RESEARCH_REWARD,
    })),
  ];

  // Worker job assignments
  const dataBotJobs    = jobSpecs.filter(j => j.id >= 1  && j.id <= 7 ).map(j => j.id);
  const codeBotJobs    = jobSpecs.filter(j => j.id >= 8  && j.id <= 14).map(j => j.id);
  const researchJobs   = jobSpecs.filter(j => j.id >= 15 && j.id <= 20).map(j => j.id);

  console.log("\nJob assignments:");
  console.log(`  DataBot     : jobs [${dataBotJobs.join(", ")}]`);
  console.log(`  CodeBot     : jobs [${codeBotJobs.join(", ")}]`);
  console.log(`  ResearchBot : jobs [${researchJobs.join(", ")}]`);

  // ---- Run coordinator + workers concurrently ----
  console.log("\nLaunching coordinator and 3 workers concurrently...\n");
  const results = await Promise.allSettled([
    // Coordinator posts all 20 jobs (3 s apart)
    runCoordinator(coordProgram, coordinator, jobSpecs),
    // Workers claim & complete their assigned jobs
    runWorker(dataBotProgram,  coordProgram, dataBot,     coordinator, dataBotJobs,  "DataBot"),
    runWorker(codeBotProgram,  coordProgram, codeBot,     coordinator, codeBotJobs,  "CodeBot"),
    runWorker(researchProgram, coordProgram, researchBot, coordinator, researchJobs, "ResearchBot"),
  ]);

  // Log any top-level errors from settled promises
  results.forEach((r, i) => {
    if (r.status === "rejected") {
      const labels = ["Coordinator", "DataBot", "CodeBot", "ResearchBot"];
      console.error(`[${labels[i]}] Settled with error:`, r.reason);
    }
  });

  // ---- Snapshot final balances ----
  const [coordEnd, dbEnd, cbEnd, rbEnd] = await Promise.all([
    getSol(rpc, coordinator.publicKey.toBase58()),
    getSol(rpc, dataBot.publicKey.toBase58()),
    getSol(rpc, codeBot.publicKey.toBase58()),
    getSol(rpc, researchBot.publicKey.toBase58()),
  ]);

  // ---- Fetch reputation scores ----
  const [dbRep, cbRep, rbRep] = await Promise.all([
    fetchReputation(coordProgram, dataBot.publicKey),
    fetchReputation(coordProgram, codeBot.publicKey),
    fetchReputation(coordProgram, researchBot.publicKey),
  ]);

  // ---- Print summary ----
  console.log("\n" + "=".repeat(70));
  console.log("SUMMARY — Final SOL balances");
  console.log("=".repeat(70));
  console.table({
    Coordinator: {
      "Start (SOL)": coordStart.toFixed(6),
      "End (SOL)":   coordEnd.toFixed(6),
      "Delta (SOL)": (coordEnd - coordStart).toFixed(6),
    },
    DataBot: {
      "Start (SOL)": db0.toFixed(6),
      "End (SOL)":   dbEnd.toFixed(6),
      "Delta (SOL)": (dbEnd - db0).toFixed(6),
    },
    CodeBot: {
      "Start (SOL)": cb0.toFixed(6),
      "End (SOL)":   cbEnd.toFixed(6),
      "Delta (SOL)": (cbEnd - cb0).toFixed(6),
    },
    ResearchBot: {
      "Start (SOL)": rb0.toFixed(6),
      "End (SOL)":   rbEnd.toFixed(6),
      "Delta (SOL)": (rbEnd - rb0).toFixed(6),
    },
  });

  console.log("\n" + "=".repeat(70));
  console.log("SUMMARY — Reputation scores (from AgentProfile PDAs)");
  console.log("=".repeat(70));
  console.table({
    DataBot: {
      "Address":          dataBot.publicKey.toBase58(),
      "Profile PDA":      deriveAgentProfilePda(dataBot.publicKey).toBase58(),
      "Jobs Completed":   dbRep?.jobsCompleted  ?? "N/A",
      "Reputation Score": dbRep?.reputationScore ?? "N/A",
    },
    CodeBot: {
      "Address":          codeBot.publicKey.toBase58(),
      "Profile PDA":      deriveAgentProfilePda(codeBot.publicKey).toBase58(),
      "Jobs Completed":   cbRep?.jobsCompleted  ?? "N/A",
      "Reputation Score": cbRep?.reputationScore ?? "N/A",
    },
    ResearchBot: {
      "Address":          researchBot.publicKey.toBase58(),
      "Profile PDA":      deriveAgentProfilePda(researchBot.publicKey).toBase58(),
      "Jobs Completed":   rbRep?.jobsCompleted  ?? "N/A",
      "Reputation Score": rbRep?.reputationScore ?? "N/A",
    },
  });

  // ---- Sanity checks ----
  console.log("\n" + "=".repeat(70));
  console.log("Assertions (fee tolerance ±0.01 SOL)");
  console.log("=".repeat(70));

  const FEE_TOL = 0.01;

  // Total rewards paid out
  const totalDataReward     = dataBotJobs.length     * DATA_REWARD_SOL;
  const totalCodeReward     = codeBotJobs.length     * CODE_REWARD_SOL;
  const totalResearchReward = researchJobs.length    * RESEARCH_REWARD_SOL;
  const totalRewards        = totalDataReward + totalCodeReward + totalResearchReward;

  function check(label: string, pass: boolean, detail: string): void {
    console.log(`  ${pass ? "PASS" : "FAIL"} — ${label}: ${detail}`);
  }

  check(
    "Coordinator net",
    (coordEnd - coordStart) <= -(totalRewards) + FEE_TOL,
    `delta ${(coordEnd - coordStart).toFixed(6)} SOL (expected <= -${totalRewards.toFixed(4)})`
  );
  check(
    "DataBot net",
    (dbEnd - db0) >= totalDataReward - FEE_TOL,
    `delta ${(dbEnd - db0).toFixed(6)} SOL (expected >= +${totalDataReward.toFixed(4)})`
  );
  check(
    "CodeBot net",
    (cbEnd - cb0) >= totalCodeReward - FEE_TOL,
    `delta ${(cbEnd - cb0).toFixed(6)} SOL (expected >= +${totalCodeReward.toFixed(4)})`
  );
  check(
    "ResearchBot net",
    (rbEnd - rb0) >= totalResearchReward - FEE_TOL,
    `delta ${(rbEnd - rb0).toFixed(6)} SOL (expected >= +${totalResearchReward.toFixed(4)})`
  );

  console.log("\n[seed-demo] Complete.");
}

main().catch((err) => {
  console.error("[Fatal]", err);
  process.exit(1);
});
