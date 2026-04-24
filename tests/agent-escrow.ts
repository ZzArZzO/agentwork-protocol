import * as anchor from "@coral-xyz/anchor";
import { Program, AnchorProvider, BN, web3 } from "@coral-xyz/anchor";
import { LiteSVM } from "litesvm";
import { assert } from "chai";
import fs from "fs";
import path from "path";

const PROGRAM_SO_PATH = path.resolve(__dirname, "../target/deploy/agent_escrow.so");
const IDL = require("../target/idl/agent_escrow.json");
const PROGRAM_ID = new web3.PublicKey(IDL.address);

const JOB_AMOUNT    = new BN(10_000_000); // 0.01 SOL
const TX_FEE_TOL    = new BN(25_000);

function deriveJobPda(coordinator: web3.PublicKey, jobId: number): [web3.PublicKey, number] {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(BigInt(jobId), 0);
  return web3.PublicKey.findProgramAddressSync(
    [Buffer.from("job"), coordinator.toBuffer(), buf],
    PROGRAM_ID
  );
}

function buildProvider(svm: LiteSVM, payer: web3.Keypair): AnchorProvider {
  const connection = svm.toConnection();
  const wallet = new anchor.Wallet(payer);
  return new AnchorProvider(connection, wallet, { commitment: "confirmed", skipPreflight: true });
}

function airdrop(svm: LiteSVM, pk: web3.PublicKey, lamports: number) {
  svm.airdrop(pk, BigInt(lamports));
}

function balance(svm: LiteSVM, pk: web3.PublicKey): BN {
  return new BN(svm.getBalance(pk).toString());
}

describe("agent-escrow", () => {
  let svm: LiteSVM;

  before(() => {
    const bytes = fs.readFileSync(PROGRAM_SO_PATH);
    svm = new LiteSVM();
    svm.addProgram(PROGRAM_ID, bytes);
  });

  it("happy path: post → claim → complete, SOL balances correct", async () => {
    const coordinator = web3.Keypair.generate();
    const worker      = web3.Keypair.generate();
    airdrop(svm, coordinator.publicKey, 100_000_000);
    airdrop(svm, worker.publicKey,       10_000_000);

    const coordProgram  = new Program(IDL, buildProvider(svm, coordinator));
    const workerProgram = new Program(IDL, buildProvider(svm, worker));

    const JOB_ID = 1;
    const [jobPda] = deriveJobPda(coordinator.publicKey, JOB_ID);

    const coordBefore  = balance(svm, coordinator.publicKey);
    const workerBefore = balance(svm, worker.publicKey);

    await coordProgram.methods
      .postJob(new BN(JOB_ID), JOB_AMOUNT, "Test task")
      .accounts({ job: jobPda, coordinator: coordinator.publicKey, systemProgram: web3.SystemProgram.programId })
      .signers([coordinator])
      .rpc();

    await workerProgram.methods
      .claimJob()
      .accounts({ job: jobPda, worker: worker.publicKey })
      .signers([worker])
      .rpc();

    const jobAccount = await coordProgram.account["job"].fetch(jobPda);
    assert.strictEqual(jobAccount.worker.toBase58(), worker.publicKey.toBase58());

    await coordProgram.methods
      .completeJob()
      .accounts({ job: jobPda, coordinator: coordinator.publicKey, worker: worker.publicKey, systemProgram: web3.SystemProgram.programId })
      .signers([coordinator])
      .rpc();

    const workerGain = balance(svm, worker.publicKey).sub(workerBefore);
    assert.isTrue(workerGain.gte(JOB_AMOUNT.sub(TX_FEE_TOL)), `Worker gain: ${workerGain}`);

    const coordSpend = coordBefore.sub(balance(svm, coordinator.publicKey));
    assert.isTrue(coordSpend.gte(JOB_AMOUNT), `Coord spend: ${coordSpend}`);
    assert.isTrue(coordSpend.lte(JOB_AMOUNT.add(TX_FEE_TOL)), `Coord over-spent: ${coordSpend}`);
  });

  it("cancel path: post → cancel, SOL returned to coordinator", async () => {
    const coordinator = web3.Keypair.generate();
    airdrop(svm, coordinator.publicKey, 100_000_000);
    const program = new Program(IDL, buildProvider(svm, coordinator));

    const JOB_ID = 2;
    const [jobPda] = deriveJobPda(coordinator.publicKey, JOB_ID);

    const before = balance(svm, coordinator.publicKey);

    await program.methods
      .postJob(new BN(JOB_ID), JOB_AMOUNT, "Cancel me")
      .accounts({ job: jobPda, coordinator: coordinator.publicKey, systemProgram: web3.SystemProgram.programId })
      .signers([coordinator])
      .rpc();

    await program.methods
      .cancelJob()
      .accounts({ job: jobPda, coordinator: coordinator.publicKey, systemProgram: web3.SystemProgram.programId })
      .signers([coordinator])
      .rpc();

    const netLoss = before.sub(balance(svm, coordinator.publicKey));
    assert.isTrue(netLoss.gte(new BN(0)));
    assert.isTrue(netLoss.lte(TX_FEE_TOL), `Should only lose tx fees, lost: ${netLoss}`);
  });

  it("guard: worker cannot call complete_job (ConstraintHasOne)", async () => {
    const coordinator = web3.Keypair.generate();
    const worker      = web3.Keypair.generate();
    airdrop(svm, coordinator.publicKey, 100_000_000);
    airdrop(svm, worker.publicKey,       10_000_000);

    const coordProgram  = new Program(IDL, buildProvider(svm, coordinator));
    const workerProgram = new Program(IDL, buildProvider(svm, worker));

    const JOB_ID = 3;
    const [jobPda] = deriveJobPda(coordinator.publicKey, JOB_ID);

    await coordProgram.methods
      .postJob(new BN(JOB_ID), JOB_AMOUNT, "Guard test")
      .accounts({ job: jobPda, coordinator: coordinator.publicKey, systemProgram: web3.SystemProgram.programId })
      .signers([coordinator])
      .rpc();

    await workerProgram.methods
      .claimJob()
      .accounts({ job: jobPda, worker: worker.publicKey })
      .signers([worker])
      .rpc();

    try {
      await workerProgram.methods
        .completeJob()
        .accounts({ job: jobPda, coordinator: worker.publicKey, worker: worker.publicKey, systemProgram: web3.SystemProgram.programId })
        .signers([worker])
        .rpc();
      assert.fail("Expected ConstraintHasOne rejection");
    } catch (err: any) {
      const msg: string = err?.message ?? err?.toString() ?? "";
      assert.isTrue(
        msg.includes("ConstraintHasOne") || msg.includes("2001") || msg.includes("has one constraint"),
        `Expected ConstraintHasOne, got: ${msg}`
      );
    }

    const job = await coordProgram.account["job"].fetch(jobPda);
    assert.deepEqual(job.status, { claimed: {} }, "Job should still be Claimed");
  });

  // ── New tests ────────────────────────────────────────────────────────────────

  function deriveAgentProfilePda(owner: web3.PublicKey): [web3.PublicKey, number] {
    return web3.PublicKey.findProgramAddressSync(
      [Buffer.from("agent-profile"), owner.toBuffer()],
      PROGRAM_ID
    );
  }

  it("register_agent: creates profile with capabilities", async () => {
    const agent = web3.Keypair.generate();
    airdrop(svm, agent.publicKey, 100_000_000);

    const agentProgram = new Program(IDL, buildProvider(svm, agent));
    const [agentProfilePda] = deriveAgentProfilePda(agent.publicKey);

    await agentProgram.methods
      .registerAgent(["data-analysis", "summarization"])
      .accounts({
        owner: agent.publicKey,
        agentProfile: agentProfilePda,
        systemProgram: web3.SystemProgram.programId,
      })
      .signers([agent])
      .rpc();

    const profile = await agentProgram.account["agentProfile"].fetch(agentProfilePda);

    assert.strictEqual(
      profile.owner.toBase58(),
      agent.publicKey.toBase58(),
      "profile.owner should match agent pubkey"
    );
    assert.deepEqual(
      profile.capabilities,
      ["data-analysis", "summarization"],
      "capabilities should match"
    );
    assert.isTrue(
      profile.jobsCompleted.eq(new BN(0)),
      `jobsCompleted should be 0, got: ${profile.jobsCompleted}`
    );
    assert.strictEqual(profile.reputationScore, 0, "reputationScore should be 0");
  });

  it("update_reputation: increments score after job completion", async () => {
    const coordinator = web3.Keypair.generate();
    const worker      = web3.Keypair.generate();
    airdrop(svm, coordinator.publicKey, 100_000_000);
    airdrop(svm, worker.publicKey,       100_000_000);

    const coordProgram  = new Program(IDL, buildProvider(svm, coordinator));
    const workerProgram = new Program(IDL, buildProvider(svm, worker));

    // Register worker as an agent
    const [agentProfilePda] = deriveAgentProfilePda(worker.publicKey);
    await workerProgram.methods
      .registerAgent(["testing"])
      .accounts({
        owner: worker.publicKey,
        agentProfile: agentProfilePda,
        systemProgram: web3.SystemProgram.programId,
      })
      .signers([worker])
      .rpc();

    // Post → claim → complete job ID 10
    const JOB_ID = 10;
    const [jobPda] = deriveJobPda(coordinator.publicKey, JOB_ID);

    await coordProgram.methods
      .postJob(new BN(JOB_ID), JOB_AMOUNT, "Reputation test job")
      .accounts({ job: jobPda, coordinator: coordinator.publicKey, systemProgram: web3.SystemProgram.programId })
      .signers([coordinator])
      .rpc();

    await workerProgram.methods
      .claimJob()
      .accounts({ job: jobPda, worker: worker.publicKey })
      .signers([worker])
      .rpc();

    await coordProgram.methods
      .completeJob()
      .accounts({ job: jobPda, coordinator: coordinator.publicKey, worker: worker.publicKey, systemProgram: web3.SystemProgram.programId })
      .signers([coordinator])
      .rpc();

    // Update reputation
    await coordProgram.methods
      .updateReputation(JOB_AMOUNT)
      .accounts({
        coordinator: coordinator.publicKey,
        worker: worker.publicKey,
        agentProfile: agentProfilePda,
        job: jobPda,
      })
      .signers([coordinator])
      .rpc();

    const profile = await coordProgram.account["agentProfile"].fetch(agentProfilePda);

    assert.isTrue(
      profile.jobsCompleted.eq(new BN(1)),
      `jobsCompleted should be 1, got: ${profile.jobsCompleted}`
    );
    assert.strictEqual(
      profile.reputationScore,
      10,
      `reputationScore should be 10 (1 * 10 - 0 * 25), got: ${profile.reputationScore}`
    );
    assert.isTrue(
      profile.totalEarnedLamports.eq(JOB_AMOUNT),
      `totalEarnedLamports should be ${JOB_AMOUNT}, got: ${profile.totalEarnedLamports}`
    );
  });

  it("register_agent: rejects too many capabilities (> 10)", async () => {
    const agent = web3.Keypair.generate();
    airdrop(svm, agent.publicKey, 100_000_000);

    const agentProgram = new Program(IDL, buildProvider(svm, agent));
    const [agentProfilePda] = deriveAgentProfilePda(agent.publicKey);

    const tooMany = Array.from({ length: 11 }, (_, i) => `capability-${i}`);

    try {
      await agentProgram.methods
        .registerAgent(tooMany)
        .accounts({
          owner: agent.publicKey,
          agentProfile: agentProfilePda,
          systemProgram: web3.SystemProgram.programId,
        })
        .signers([agent])
        .rpc();
      assert.fail("Expected TooManyCapabilities rejection");
    } catch (err: any) {
      const msg: string = err?.message ?? err?.toString() ?? "";
      assert.isTrue(
        msg.includes("TooManyCapabilities") || msg.includes("6008"),
        `Expected TooManyCapabilities error, got: ${msg}`
      );
    }
  });
});
