import { NextResponse } from "next/server";
import {
  markExpiredIfNeeded,
} from "@/lib/access/licenseServer";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { AccessCodeRecord, MemberSessionRecord } from "@/lib/supabase/client";

type SessionRequest = {
  accessCodeId?: unknown;
  memberSessionId?: unknown;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  console.info("[Runtime] /api/license/session started", { requestId });

  const json = (body: unknown, init?: ResponseInit) => {
    const status = init?.status || 200;
    console.info("[Runtime] /api/license/session completed", {
      requestId,
      status,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(body, init);
  };

  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return json(
      { success: false, error: "Supabase is not configured." },
      { status: 500 },
    );
  }

  let body: SessionRequest;

  try {
    body = (await request.json()) as SessionRequest;
  } catch {
    return json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const accessCodeId =
    typeof body.accessCodeId === "string" ? body.accessCodeId : "";
  const memberSessionId =
    typeof body.memberSessionId === "string" ? body.memberSessionId : "";

  if (!accessCodeId || !memberSessionId) {
    return json(
      { success: false, error: "Session is missing." },
      { status: 400 },
    );
  }

  try {
    const [{ data: rawAccessCode, error }, { data: rawMemberSession, error: sessionError }] =
      await Promise.all([
        supabase
          .from("access_codes")
          .select("*")
          .eq("id", accessCodeId)
          .maybeSingle(),
        supabase
          .from("member_sessions")
          .select("*")
          .eq("id", memberSessionId)
          .maybeSingle(),
      ]);
    const accessCode = rawAccessCode as AccessCodeRecord | null;
    const memberSession = rawMemberSession as MemberSessionRecord | null;

    if (error || sessionError) {
      return json(
        { success: false, error: error?.message || sessionError?.message },
        { status: 500 },
      );
    }

    if (!accessCode || !memberSession) {
      return json(
        { success: false, error: "License session was not found." },
        { status: 401 },
      );
    }

    const status = await markExpiredIfNeeded(accessCode);

    if (status !== "active") {
      return json(
        { success: false, error: `Access code is ${status}.` },
        { status: 401 },
      );
    }

    const now = new Date().toISOString();
    await supabase
      .from("member_sessions")
      .update({ last_active_at: now })
      .eq("id", memberSession.id);

    return json({
      success: true,
      accessCode: { ...accessCode, status },
      memberSession: { ...memberSession, last_active_at: now },
    });
  } catch {
    return json(
      { success: false, error: "License session request timed out or failed." },
      { status: 504 },
    );
  }
}
