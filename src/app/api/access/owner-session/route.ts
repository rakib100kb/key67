import { NextResponse } from "next/server";
import { requireOwnerToken } from "@/lib/access/ownerToken";

export async function GET(request: Request) {
  if (!requireOwnerToken(request)) {
    return NextResponse.json(
      { success: false, error: "Owner session expired." },
      { status: 401 },
    );
  }

  return NextResponse.json({ success: true });
}
