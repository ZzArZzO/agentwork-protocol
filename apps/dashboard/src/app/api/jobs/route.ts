import { NextResponse } from "next/server";
import { createSolanaRpc } from "@solana/kit";
import type { Address } from "@solana/kit";
import bs58 from "bs58";
import type { ApiResponse, Job, JobStatus } from "@/app/lib/types";

const RPC_URL            = process.env["SOLANA_RPC_URL"]       ?? "http://127.0.0.1:8899";
const PROGRAM_ID         = process.env["JOB_PROGRAM_ID"]       as Address;
const COORDINATOR_ADDR   = process.env["COORDINATOR_ADDRESS"]  as Address;
const WORKER_ADDRS: Address[] = (process.env["WORKER_ADDRESSES"] ?? "")
  .split(",").filter(Boolean).map(a => a.trim() as Address);

// sha256("account:Job")[0..8] — discriminator for the Job account
const JOB_DISCRIMINATOR = Buffer.from([75, 124, 80, 203, 161, 180, 202, 80]);
const JOB_DISCRIMINATOR_B58 = bs58.encode(JOB_DISCRIMINATOR);

function statusFromByte(b: number): JobStatus {
  switch (b) {
    case 0:  return "Open";
    case 1:  return "Claimed";
    case 2:  return "Completed";
    case 3:  return "Cancelled";
    default: return "Open";
  }
}

function parseJobAccount(pubkey: string, data: Uint8Array): Job | null {
  try {
    const view = new DataView(data.buffer, data.byteOffset);
    let offset = 8; // skip 8-byte discriminator

    offset += 8; // id: u64 — not needed for UI

    offset += 32; // coordinator pubkey

    const hasWorker = data[offset] === 1;
    const workerBytes = data.slice(offset + 1, offset + 33);
    const workerAddress = hasWorker ? bs58.encode(workerBytes) : null;
    offset += 33;

    const rewardLo = view.getUint32(offset, true);
    const rewardHi = view.getUint32(offset + 4, true);
    const rewardLamports = rewardHi * 2 ** 32 + rewardLo;
    offset += 8;

    const descLen = view.getUint32(offset, true);
    offset += 4;
    const description = new TextDecoder().decode(data.slice(offset, offset + descLen));
    offset += descLen;

    const status = statusFromByte(data[offset]);
    offset += 1;

    const createdAtLo = view.getUint32(offset, true);
    const createdAtHi = view.getInt32(offset + 4, true);
    const createdAt = (createdAtHi * 2 ** 32 + createdAtLo) * 1000;

    return {
      id: pubkey,
      description,
      rewardLamports,
      status,
      workerAddress,
      txSignature: null,
      createdAt,
    };
  } catch {
    return null;
  }
}

export async function GET(): Promise<NextResponse<ApiResponse>> {
  const rpc = createSolanaRpc(RPC_URL);

  const programAccounts = await rpc
    .getProgramAccounts(PROGRAM_ID, {
      encoding: "base64",
      commitment: "confirmed",
      filters: [{ memcmp: { offset: 0n, bytes: JOB_DISCRIMINATOR_B58 as string & { readonly __brand: unique symbol } } } as never],
    } as never)
    .send();

  const jobs: Job[] = (programAccounts as Array<{ pubkey: string; account: { data: [string, string] } }>)
    .map(({ pubkey, account }) => {
      const raw = Buffer.from(account.data[0], "base64");
      return parseJobAccount(pubkey, new Uint8Array(raw));
    })
    .filter((j): j is Job => j !== null)
    .sort((a, b) => b.createdAt - a.createdAt);

  let coordinatorBalance = 0;
  if (COORDINATOR_ADDR) {
    const coordBalRes = await rpc.getBalance(COORDINATOR_ADDR, { commitment: "confirmed" }).send();
    coordinatorBalance = Number(coordBalRes.value);
  }

  const workerBalances = await Promise.all(
    WORKER_ADDRS.map(async addr => {
      const res = await rpc.getBalance(addr, { commitment: "confirmed" }).send();
      return Number(res.value);
    })
  );

  return NextResponse.json(
    { jobs, agentBalances: { coordinator: coordinatorBalance, workers: workerBalances }, fetchedAt: Date.now() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
