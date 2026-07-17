import { NextResponse } from "next/server";
import { createOwnerToken } from "@/lib/access/ownerToken";

type AccessRequest = {
  code?: unknown;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  console.info("[Runtime] /api/access/verify started", { requestId });

  const json = (body: unknown, init?: ResponseInit) => {
    const status = init?.status || 200;
    console.info("[Runtime] /api/access/verify completed", {
      requestId,
      status,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(body, init);
  };

  let body: AccessRequest;

  try {
    body = (await request.json()) as AccessRequest;
  } catch {
    return json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const code = typeof body.code === "string" ? body.code.trim() : "";

  if (!code) {
    return json(
      { success: false, error: "Access code is required." },
      { status: 400 },
    );
  }

  if (process.env.OWNER_ACCESS_CODE && code === process.env.OWNER_ACCESS_CODE) {
    return json({
      success: true,
      role: "owner",
      allowedTools: ["all"],
      ownerToken: createOwnerToken(),
    });
  }

  return json(
    { success: false, error: "Invalid access code." },
    { status: 401 },
  );
}
