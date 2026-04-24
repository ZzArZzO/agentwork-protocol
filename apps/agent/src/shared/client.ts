import fs   from "fs";
import path from "path";

import {
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  address,
  getProgramDerivedAddress,
  getAddressEncoder,
  getUtf8Encoder,
  getU64Encoder,
  createKeyPairSignerFromBytes,
  type Address,
  type KeyPairSigner,
  type Rpc,
  type SolanaRpcApi,
  type RpcSubscriptions,
  type SolanaRpcSubscriptionsApi,
} from "@solana/kit";

import {
  AnchorProvider,
  Program,
  setProvider,
} from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
} from "@solana/web3.js";
import NodeWallet from "@coral-xyz/anchor/dist/cjs/nodewallet.js";
import { SolanaAgentKit } from "solana-agent-kit";

import type { AgentConfig, JobPdaSeeds } from "./types.js";

// IDL loaded after `anchor build` + `npm run idl:generate`
// Replace the import path with the actual generated IDL once available.
// import AgentEscrowIdl from "../../../../target/idl/agent_escrow.json" assert { type: "json" };
// export type AgentEscrowIDL = typeof AgentEscrowIdl;
export type AgentEscrowIDL = any; // replaced with generated type post-build

export interface AgentClients {
  rpc:       Rpc<SolanaRpcApi>;
  rpcSubs:   RpcSubscriptions<SolanaRpcSubscriptionsApi>;
  programId: Address;
  signer:    KeyPairSigner;
  program:   Program<AgentEscrowIDL>;
  provider:  AnchorProvider;
  agentKit:  SolanaAgentKit;
}

function loadKeypairFromPath(envVar: string): Keypair {
  const keypairPath = process.env[envVar];
  if (!keypairPath) {
    throw new Error(`Environment variable ${envVar} is not set.`);
  }
  const resolved = path.resolve(keypairPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Keypair file not found: ${resolved}`);
  }
  const raw = JSON.parse(fs.readFileSync(resolved, "utf-8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

export async function buildAgentClients(
  config: AgentConfig,
  keypairEnvVar: string,
): Promise<AgentClients> {
  const web3Keypair = loadKeypairFromPath(keypairEnvVar);
  const signer = await createKeyPairSignerFromBytes(web3Keypair.secretKey);

  const rpc     = createSolanaRpc(config.rpcUrl);
  const rpcSubs = createSolanaRpcSubscriptions(config.wsUrl);
  const programId = address(config.programId);

  // Anchor boundary — web3.js types contained here
  const connection = new Connection(config.rpcUrl, "confirmed");
  const wallet     = new NodeWallet(web3Keypair);
  const provider   = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
    skipPreflight: false,
  });
  setProvider(provider);

  // Load IDL dynamically after build; placeholder until `anchor build` runs
  let program: Program<AgentEscrowIDL>;
  try {
    const idlPath = path.resolve("target/idl/agent_escrow.json");
    const idl = JSON.parse(fs.readFileSync(idlPath, "utf-8"));
    program = new Program<AgentEscrowIDL>(idl, provider);
  } catch {
    throw new Error(
      "IDL not found. Run `anchor build` then `npm run idl:generate` first."
    );
  }

  const agentKit = new SolanaAgentKit(
    Buffer.from(web3Keypair.secretKey).toString("base64"),
    config.rpcUrl,
    { OPENAI_API_KEY: process.env["OPENAI_API_KEY"] ?? "" }
  );

  return { rpc, rpcSubs, programId, signer, program, provider, agentKit };
}

export async function deriveJobPda(
  seeds:     JobPdaSeeds,
  programId: Address,
): Promise<{ pda: Address; bump: number }> {
  const [pda, bump] = await getProgramDerivedAddress({
    programAddress: programId,
    seeds: [
      getUtf8Encoder().encode("job"),
      getAddressEncoder().encode(seeds.coordinator),
      getU64Encoder().encode(seeds.jobId),
    ],
  });
  return { pda, bump };
}

export async function fetchAllJobAccounts(
  program: Program<AgentEscrowIDL>,
): Promise<Array<{ publicKey: any; account: any }>> {
  return program.account["job"].all();
}
