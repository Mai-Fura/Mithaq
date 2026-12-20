import { NextResponse } from "next/server";
import { fetchRegisteredIssuers } from "@/lib/issuer-registry";
import { env } from "@/lib/env";

// Any existing account works for read-only Soroban simulation.
const SIM_ACCOUNT =
  env.NEXT_PUBLIC_ISSUER_ADDRESS ?? "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET() {
  try {
    const issuers = await fetchRegisteredIssuers(SIM_ACCOUNT);
    return NextResponse.json({ issuers }, { headers: NO_STORE_HEADERS });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message, issuers: [] },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}