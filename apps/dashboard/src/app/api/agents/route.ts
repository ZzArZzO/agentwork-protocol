import { NextResponse } from "next/server";
import { createSolanaRpc } from "@solana/kit";
import type { Address } from "@solana/kit";
import bs58 from "bs58";
import type { AgentProfileData } from "@/app/lib/types";

const RPC_URL    = process.env["NEXT_PUBLIC_RPC_URL"] ?? "http://127.0.0.1:8899";
const PROGRAM_ID = "4V6TyWgskeCjSHcKQeqFiRVJaXk4M3ypCsH375st5c2M" as Address;

// sha256("account:AgentProfile") first 8 bytes
const AGENT_PROFILE_DISCRIMINATOR = Buffer.from([216, 176, 226, 121, 166, 67, 136, 228]);

function readVecString(buf: Buffer, offset: number): { strings: string[]; nextOffset: number } {
  const count = buf.readUInt32LE(offset);
  offset += 4;
  const strings: string[] = [];
  for (let i = 0; i < count; i++) {
    const len = buf.readUInt32LE(offset);
    offset += 4;
    strings.push(buf.slice(offset, offset + len).toString("utf8"));
    offset += len;
  }
  return { strings, nextOffset: offset };
}

function parseAgentProfile(pubkey: string, data: Buffer): AgentProfileData | null {
  try {
    let offset = 8; // skip 8-byte discriminator

    // owner: Pubkey (32 bytes)
    const ownerBytes = data.slice(offset, offset + 32);
    const owner = bs58.encode(ownerBytes);
    offset += 32;

    // capabilities: Vec<String>
    const { strings: capabilities, nextOffset } = readVecString(data, offset);
    offset = nextOffset;

    // jobs_completed: u64 (8 bytes, little-endian)
    const jobsCompletedLo = data.readUInt32LE(offset);
    const jobsCompletedHi = data.readUInt32LE(offset + 4);
    const jobsCompleted   = jobsCompletedHi * 2 ** 32 + jobsCompletedLo;
    offset += 8;

    // jobs_failed: u64 (8 bytes, little-endian)
    const jobsFailedLo = data.readUInt32LE(offset);
    const jobsFailedHi = data.readUInt32LE(offset + 4);
    const jobsFailed   = jobsFailedHi * 2 ** 32 + jobsFailedLo;
    offset += 8;

    // reputation_score: u16 (2 bytes, little-endian)
    const reputationScore = data.readUInt16LE(offset);
    offset += 2;

    // total_earned_lamports: u64 (8 bytes, little-endian)
    const totalEarnedLo  = data.readUInt32LE(offset);
    const totalEarnedHi  = data.readUInt32LE(offset + 4);
    const totalEarnedLamports = totalEarnedHi * 2 ** 32 + totalEarnedLo;
    offset += 8;

    // registered_at: i64 (8 bytes, little-endian)
    const registeredAtLo = data.readUInt32LE(offset);
    const registeredAtHi = data.readInt32LE(offset + 4);
    const registeredAt   = (registeredAtHi * 2 ** 32 + registeredAtLo) * 1000;
    offset += 8;

    // bump: u8 (1 byte) — no need to use, just skip
    // offset += 1;

    return {
      pubkey,
      owner,
      capabilities,
      jobsCompleted,
      jobsFailed,
      reputationScore,
      totalEarnedSol: totalEarnedLamports / 1e9,
      registeredAt,
    };
  } catch {
    return null;
  }
}

export async function GET(): Promise<NextResponse> {
  const rpc = createSolanaRpc(RPC_URL);

  const programAccounts = await rpc
    .getProgramAccounts(PROGRAM_ID, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [
        {
          memcmp: {
            offset: BigInt(0),
            bytes: bs58.encode(AGENT_PROFILE_DISCRIMINATOR) as Address,
            encoding: "base58",
          },
        },
      ],
    })
    .send();

  const agents: AgentProfileData[] = programAccounts
    .map(({ pubkey, account }) => {
      const raw = Buffer.from(account.data[0] as string, "base64");
      return parseAgentProfile(pubkey, raw);
    })
    .filter((a): a is AgentProfileData => a !== null)
    .sort((a, b) => b.reputationScore - a.reputationScore);

  return NextResponse.json(
    { agents, fetchedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
