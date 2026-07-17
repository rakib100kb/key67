import { NextResponse } from "next/server";
import { getProxyStatusSummary } from "@/lib/proxy/proxyConfig";

export async function GET() {
  return NextResponse.json(getProxyStatusSummary());
}
