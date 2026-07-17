import { NextResponse } from "next/server";
import { logServerActivity } from "@/lib/access/licenseServer";

type ActivityRequest = {
  accessCodeId?: unknown;
  toolName?: unknown;
  action?: unknown;
};

export async function POST(request: Request) {
  let body: ActivityRequest;

  try {
    body = (await request.json()) as ActivityRequest;
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const accessCodeId =
    typeof body.accessCodeId === "string" ? body.accessCodeId : null;
  const toolName =
    typeof body.toolName === "string" && body.toolName.trim()
      ? body.toolName.trim()
      : "Toolkit";
  const action =
    typeof body.action === "string" && body.action.trim()
      ? body.action.trim()
      : "open";

  await logServerActivity(accessCodeId, toolName, action);

  return NextResponse.json({ success: true });
}
