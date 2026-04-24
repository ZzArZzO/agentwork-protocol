/**
 * @agentwork/sdk
 * TypeScript SDK for the AgentWork Protocol on Solana.
 *
 * Program ID: 4V6TyWgskeCjSHcKQeqFiRVJaXk4M3ypCsH375st5c2M
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import {
  AnchorProvider,
  BN,
  Program,
  setProvider,
} from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  type TransactionSignature,
} from "@solana/web3.js";
// NodeWallet ships as CJS; the .js extension is required for ESM interop.
import NodeWallet from "@coral-xyz/anchor/dist/cjs/nodewallet.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** On-chain Job account (camelCase mirror of the Anchor struct). */
export interface Job {
  id: bigint;
  coordinator: PublicKey;
  worker: PublicKey | null;
  rewardLamports: bigint;
  description: string;
  status:
    | { open: Record<string, never> }
    | { claimed: Record<string, never> }
    | { completed: Record<string, never> }
    | { cancelled: Record<string, never> };
  createdAt: bigint;
  bump: number;
}

/** On-chain AgentProfile account (camelCase mirror of the Anchor struct). */
export interface AgentProfile {
  owner: PublicKey;
  capabilities: string[];
  jobsCompleted: bigint;
  jobsFailed: bigint;
  reputationScore: number;
  totalEarnedLamports: bigint;
  registeredAt: bigint;
  bump: number;
}

// IDL type — kept intentionally loose so consumers don't need the generated
// Anchor types installed separately.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AgentEscrowIDL = any;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Convert a bigint to an Anchor BN. */
function toBN(value: bigint): BN {
  return new BN(value.toString());
}

/** Convert a BN (or number) coming from Anchor to bigint. */
function fromBN(value: BN | number): bigint {
  return BigInt(value.toString());
}

/**
 * Encode a u64 job-id as 8 little-endian bytes (for PDA seed derivation).
 */
function jobIdToLeBytes(jobId: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64LE(jobId);
  return buf;
}

// ---------------------------------------------------------------------------
// AgentWorkProtocol class
// ---------------------------------------------------------------------------

export class AgentWorkProtocol {
  private program!: Program<AgentEscrowIDL>;

  constructor(
    private readonly connection: Connection,
    private readonly wallet: Keypair,
    private readonly programId: PublicKey = new PublicKey(
      "4V6TyWgskeCjSHcKQeqFiRVJaXk4M3ypCsH375st5c2M",
    ),
  ) {}

  // -------------------------------------------------------------------------
  // Initialisation
  // -------------------------------------------------------------------------

  /**
   * Load the IDL from disk and initialise the Anchor Program instance.
   * Must be called once before any other method.
   */
  async init(): Promise<void> {
    // Resolve IDL relative to this source file so it works regardless of cwd.
    // packages/sdk/src/index.ts → ../../../../target/idl/agent_escrow.json
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const idlPath = path.resolve(
      __dirname,
      "../../../../target/idl/agent_escrow.json",
    );

    if (!fs.existsSync(idlPath)) {
      throw new Error(
        `IDL not found at ${idlPath}. ` +
          "Run `anchor build` then `npm run idl:generate` first.",
      );
    }

    const idl = JSON.parse(fs.readFileSync(idlPath, "utf-8")) as AgentEscrowIDL;

    const nodeWallet = new NodeWallet(this.wallet);
    const provider = new AnchorProvider(this.connection, nodeWallet, {
      commitment: "confirmed",
      skipPreflight: false,
    });
    setProvider(provider);

    this.program = new Program<AgentEscrowIDL>(idl, provider);
  }

  // -------------------------------------------------------------------------
  // PDA derivation helpers (public so callers can derive PDAs without a tx)
  // -------------------------------------------------------------------------

  /**
   * Derive the Job PDA for a given coordinator + job-id pair.
   * Seeds: ["job", coordinator_pubkey_bytes, job_id_le_bytes_u64]
   */
  deriveJobPda(
    coordinatorPubkey: PublicKey,
    jobId: bigint,
  ): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [
        Buffer.from("job"),
        coordinatorPubkey.toBuffer(),
        jobIdToLeBytes(jobId),
      ],
      this.programId,
    );
  }

  /**
   * Derive the AgentProfile PDA for a given owner.
   * Seeds: ["agent-profile", owner_pubkey_bytes]
   */
  deriveAgentProfilePda(ownerPubkey: PublicKey): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("agent-profile"), ownerPubkey.toBuffer()],
      this.programId,
    );
  }

  // -------------------------------------------------------------------------
  // Agent registration
  // -------------------------------------------------------------------------

  /**
   * Register the wallet keypair as an on-chain agent with the given
   * capabilities list.
   */
  async registerAgent(opts: {
    capabilities: string[];
  }): Promise<TransactionSignature> {
    this.assertInitialised();

    const [agentProfilePda] = this.deriveAgentProfilePda(
      this.wallet.publicKey,
    );

    const sig = await this.program.methods
      .registerAgent(opts.capabilities)
      .accounts({
        agentProfile: agentProfilePda,
        owner: this.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    return sig;
  }

  // -------------------------------------------------------------------------
  // Job lifecycle
  // -------------------------------------------------------------------------

  /**
   * Post a new job to the program. The wallet acts as coordinator.
   * Funds (rewardLamports) are escrowed into the job PDA.
   */
  async postJob(opts: {
    description: string;
    rewardLamports: bigint;
    jobId: bigint;
  }): Promise<{ jobId: bigint; sig: TransactionSignature }> {
    this.assertInitialised();

    const [jobPda] = this.deriveJobPda(this.wallet.publicKey, opts.jobId);

    const sig = await this.program.methods
      .postJob(
        toBN(opts.jobId),
        toBN(opts.rewardLamports),
        opts.description,
      )
      .accounts({
        coordinator: this.wallet.publicKey,
        job: jobPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    return { jobId: opts.jobId, sig };
  }

  /**
   * Fetch all Job accounts, optionally filtered by status.
   */
  async findJobs(opts?: {
    status?: "open" | "claimed" | "completed" | "cancelled";
  }): Promise<Array<{ publicKey: PublicKey; account: Job }>> {
    this.assertInitialised();

    const raw: Array<{ publicKey: PublicKey; account: AgentEscrowIDL }> =
      await this.program.account["job"].all();

    const mapped = raw.map(({ publicKey, account }) => ({
      publicKey,
      account: this.mapJob(account),
    }));

    if (!opts?.status) {
      return mapped;
    }

    const statusKey = opts.status; // narrowed string
    return mapped.filter((entry) => statusKey in entry.account.status);
  }

  /**
   * Claim an open job. The wallet keypair is the worker.
   */
  async claimJob(
    jobId: bigint,
    coordinatorPubkey: PublicKey,
  ): Promise<TransactionSignature> {
    this.assertInitialised();

    const [jobPda] = this.deriveJobPda(coordinatorPubkey, jobId);

    const sig = await this.program.methods
      .claimJob()
      .accounts({
        worker: this.wallet.publicKey,
        job: jobPda,
      })
      .rpc();

    return sig;
  }

  /**
   * Mark a claimed job as completed. The wallet keypair is the coordinator.
   * Reward lamports are transferred to `workerPubkey`.
   */
  async completeJob(
    jobId: bigint,
    workerPubkey: PublicKey,
  ): Promise<TransactionSignature> {
    this.assertInitialised();

    const [jobPda] = this.deriveJobPda(this.wallet.publicKey, jobId);

    const sig = await this.program.methods
      .completeJob()
      .accounts({
        coordinator: this.wallet.publicKey,
        worker: workerPubkey,
        job: jobPda,
      })
      .rpc();

    return sig;
  }

  /**
   * Cancel an open job, refunding escrowed lamports to the coordinator.
   * The wallet keypair must be the coordinator.
   */
  async cancelJob(jobId: bigint): Promise<TransactionSignature> {
    this.assertInitialised();

    const [jobPda] = this.deriveJobPda(this.wallet.publicKey, jobId);

    const sig = await this.program.methods
      .cancelJob()
      .accounts({
        coordinator: this.wallet.publicKey,
        job: jobPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    return sig;
  }

  // -------------------------------------------------------------------------
  // Reputation
  // -------------------------------------------------------------------------

  /**
   * Update the reputation of a worker after a job completes.
   * The wallet keypair is the coordinator.
   */
  async updateReputation(opts: {
    workerPubkey: PublicKey;
    jobId: bigint;
    coordinatorPubkey: PublicKey;
    rewardLamports: bigint;
  }): Promise<TransactionSignature> {
    this.assertInitialised();

    const [agentProfilePda] = this.deriveAgentProfilePda(opts.workerPubkey);
    const [jobPda] = this.deriveJobPda(opts.coordinatorPubkey, opts.jobId);

    const sig = await this.program.methods
      .updateReputation(toBN(opts.rewardLamports))
      .accounts({
        agentProfile: agentProfilePda,
        coordinator: opts.coordinatorPubkey,
        worker: opts.workerPubkey,
        job: jobPda,
      })
      .rpc();

    return sig;
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  /**
   * Fetch an AgentProfile by the owner's public key.
   * Returns `null` when the account does not exist.
   */
  async getAgentProfile(pubkey: PublicKey): Promise<AgentProfile | null> {
    this.assertInitialised();

    const [agentProfilePda] = this.deriveAgentProfilePda(pubkey);

    try {
      const raw = await this.program.account["agentProfile"].fetch(
        agentProfilePda,
      );
      return this.mapAgentProfile(raw);
    } catch {
      // Anchor throws when the account doesn't exist.
      return null;
    }
  }

  /**
   * Fetch all AgentProfile accounts sorted by reputationScore descending.
   * Optionally trim to the top `limit` entries.
   */
  async getLeaderboard(
    limit?: number,
  ): Promise<Array<{ publicKey: PublicKey; account: AgentProfile }>> {
    this.assertInitialised();

    const raw: Array<{ publicKey: PublicKey; account: AgentEscrowIDL }> =
      await this.program.account["agentProfile"].all();

    const sorted = raw
      .map(({ publicKey, account }) => ({
        publicKey,
        account: this.mapAgentProfile(account),
      }))
      .sort((a, b) => b.account.reputationScore - a.account.reputationScore);

    return limit !== undefined ? sorted.slice(0, limit) : sorted;
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private assertInitialised(): void {
    if (!this.program) {
      throw new Error(
        "AgentWorkProtocol is not initialised. Call `await instance.init()` first.",
      );
    }
  }

  /**
   * Map raw Anchor account data to the typed `Job` interface.
   * Anchor returns BN for u64/i64 and the raw enum variant object.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private mapJob(raw: any): Job {
    return {
      id: fromBN(raw.id as BN),
      coordinator: raw.coordinator as PublicKey,
      worker: (raw.worker as PublicKey | null) ?? null,
      rewardLamports: fromBN(raw.rewardLamports as BN),
      description: raw.description as string,
      status: raw.status as Job["status"],
      createdAt: fromBN(raw.createdAt as BN),
      bump: raw.bump as number,
    };
  }

  /**
   * Map raw Anchor account data to the typed `AgentProfile` interface.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private mapAgentProfile(raw: any): AgentProfile {
    return {
      owner: raw.owner as PublicKey,
      capabilities: raw.capabilities as string[],
      jobsCompleted: fromBN(raw.jobsCompleted as BN),
      jobsFailed: fromBN(raw.jobsFailed as BN),
      reputationScore: raw.reputationScore as number,
      totalEarnedLamports: fromBN(raw.totalEarnedLamports as BN),
      registeredAt: fromBN(raw.registeredAt as BN),
      bump: raw.bump as number,
    };
  }
}

// ---------------------------------------------------------------------------
// Factory function
// ---------------------------------------------------------------------------

/**
 * Create and initialise an `AgentWorkProtocol` instance.
 *
 * @param rpcUrl    - Solana RPC endpoint (e.g. "http://127.0.0.1:8899")
 * @param wallet    - Keypair used to sign transactions
 * @param programId - Override the default program ID (optional)
 */
export async function createAgentWorkProtocol(
  rpcUrl: string,
  wallet: Keypair,
  programId?: PublicKey,
): Promise<AgentWorkProtocol> {
  const connection = new Connection(rpcUrl, "confirmed");
  const instance = new AgentWorkProtocol(connection, wallet, programId);
  await instance.init();
  return instance;
}
