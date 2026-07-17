import { NextResponse } from "next/server";
import {
  logServerActivity,
  markExpiredIfNeeded,
} from "@/lib/access/licenseServer";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { AccessCodeRecord, MemberSessionRecord } from "@/lib/supabase/client";

type LoginRequest = {
  code?: unknown;
  deviceFingerprint?: unknown;
};

export async function POST(request: Request) {
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json(
      { success: false, error: "Supabase is not configured." },
      { status: 500 },
    );
  }

  let body: LoginRequest;

  try {
    body = (await request.json()) as LoginRequest;
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const code = typeof body.code === "string" ? body.code.trim() : "";
  const deviceFingerprint =
    typeof body.deviceFingerprint === "string" && body.deviceFingerprint.trim()
      ? body.deviceFingerprint.trim()
      : "device_unavailable";

  if (!code) {
    return NextResponse.json(
      { success: false, error: "Access code is required." },
      { status: 400 },
    );
  }

  const { data: rawAccessCode, error } = await supabase
    .from("access_codes")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  const accessCode = rawAccessCode as AccessCodeRecord | null;

  if (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }

  if (!accessCode) {
    return NextResponse.json(
      { success: false, error: "Invalid access code." },
      { status: 401 },
    );
  }

  const status = await markExpiredIfNeeded(accessCode);

  if (status !== "active") {
    return NextResponse.json(
      { success: false, error: `Access code is ${status}.` },
      { status: 401 },
    );
  }

  const now = new Date().toISOString();
  const { data: rawMemberSession, error: sessionError } = await supabase
    .from("member_sessions")
    .insert({
      access_code_id: accessCode.id,
      member_name: "Member",
      last_active_at: now,
      expires_at: accessCode.expires_at,
      device_fingerprint: deviceFingerprint,
    })
    .select("*")
    .single();
  const memberSession = rawMemberSession as MemberSessionRecord | null;

  if (sessionError || !memberSession) {
    return NextResponse.json(
      {
        success: false,
        error: sessionError?.message || "Unable to create member session.",
      },
      { status: 500 },
    );
  }

  await logServerActivity(accessCode.id, "Access", "login");

  return NextResponse.json({
    success: true,
    accessCode: { ...accessCode, status },
    memberSession,
  });
}
