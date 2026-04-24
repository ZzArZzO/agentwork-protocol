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

function parseJobStatus(data: Uint8Array): JobStatus {
  // Single-byte status field — offset 8 (discriminator) + 8 (id) + 32 (coordinator) + 33 (worker)
  const statusByte = data[8 + 8 + 32 + 33 + 8];
  switch (statusByte) {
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

    const idLo = view.getUint32(offset, true);
    const idHi = view.getUint32(offset + 4, true);
    offset += 8;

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

    const status = parseJobStatus(data);

    const createdAtLo = view.getUint32(offset + 1, true);
    const createdAtHi = view.getInt32(offset + 5, true);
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
    .getProgramAccounts(PROGRAM_ID, { encoding: "base64", commitment: "confirmed" })
    .send();

  const jobs: Job[] = programAccounts
    .map(({ pubkey, account }) => {
      const raw = Buffer.from(account.data[0] as string, "base64");
      return parseJobAccount(pubkey, new Uint8Array(raw));
    })
    .filter((j): j is Job => j !== null)
    .sort((a, b) => b.createdAt - a.createdAt);

  const coordBalRes = await rpc.getBalance(COORDINATOR_ADDR, { commitment: "confirmed" }).send();
  const coordinatorBalance = Number(coordBalRes.value);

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
