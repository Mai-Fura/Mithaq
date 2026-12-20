import { NextRequest, NextResponse } from "next/server";
import { fetchRegisteredIssuers } from "@/lib/issuer-registry";
import { env } from "@/lib/env";

// Any existing account works for read-only Soroban simulation.
const SIM_ACCOUNT =
  env.NEXT_PUBLIC_ISSUER_ADDRESS ?? "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(req?: NextRequest) {
  const requestId = req?.headers.get("x-request-id");
  try {
    const issuers = await fetchRegisteredIssuers(SIM_ACCOUNT);
    const headers = new Headers();
    if (requestId) {
      headers.set("x-request-id", requestId);
    }
    return NextResponse.json({ issuers }, { headers });
  } catch (e) {
    return NextResponse.json(
      { error: (e as Error).message, issuers: [] },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}