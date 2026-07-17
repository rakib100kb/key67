import { NextResponse } from "next/server";
import { requireOwnerToken } from "@/lib/access/ownerToken";
import {
  createAccessCode,
  normalizeAccessCodes,
} from "@/lib/access/licenseServer";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  AccessCodeRecord,
  ActivityLogRecord,
  MemberSessionRecord,
} from "@/lib/supabase/client";

type CreateRequest = {
  allowedTools?: unknown;
  expiresAt?: unknown;
};

type UpdateRequest = {
  id?: unknown;
  values?: unknown;
};

export async function GET(request: Request) {
  if (!requireOwnerToken(request)) {
    return unauthorized();
  }

  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return missingSupabase();
  }

  const [codeResult, sessionResult, activityResult, activityCountResult] =
    await Promise.all([
    supabase
      .from("access_codes")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("member_sessions")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("activity_logs")
      .select("id", { count: "exact", head: true }),
  ]);

  if (
    codeResult.error ||
    sessionResult.error ||
    activityResult.error ||
    activityCountResult.error
  ) {
    return NextResponse.json(
      {
        success: false,
        error:
          codeResult.error?.message ||
          sessionResult.error?.message ||
          activityResult.error?.message ||
          activityCountResult.error?.message,
      },
      { status: 500 },
    );
  }

  const codes = normalizeAccessCodes(
    (codeResult.data || []) as AccessCodeRecord[],
  );
  const sessions = (sessionResult.data || []) as MemberSessionRecord[];
  const activities = (activityResult.data || []) as ActivityLogRecord[];
  const onlineCutoff = Date.now() - 15 * 60 * 1000;
  const onlineCodeIds = new Set(
    sessions
      .filter(
        (session) =>
          new Date(session.last_active_at).getTime() >= onlineCutoff,
      )
      .map((session) => session.access_code_id),
  );

  return NextResponse.json({
    success: true,
    codes,
    sessions,
    activities,
    stats: {
      totalLicenses: codes.length,
      activeLicenses: codes.filter((code) => code.status === "active").length,
      expiredLicenses: codes.filter((code) => code.status === "expired").length,
      disabledLicenses: codes.filter((code) => code.status === "disabled").length,
      onlineNow: onlineCodeIds.size,
      totalActivityLogs: activityCountResult.count || 0,
    },
  });
}

export async function POST(request: Request) {
  if (!requireOwnerToken(request)) {
    return unauthorized();
  }

  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return missingSupabase();
  }

  let body: CreateRequest;

  try {
    body = (await request.json()) as CreateRequest;
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const allowedTools = Array.isArray(body.allowedTools)
    ? body.allowedTools.filter((tool): tool is string => typeof tool === "string")
    : [];
  const expiresAt = typeof body.expiresAt === "string" ? body.expiresAt : "";

  if (!allowedTools.length || !expiresAt) {
    return NextResponse.json(
      { success: false, error: "Allowed tools and expiry are required." },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from("access_codes")
    .insert({
      code: createAccessCode(),
      role: "member",
      expires_at: expiresAt,
      status: "active",
      allowed_tools: allowedTools,
      created_by: "owner",
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true, code: data as AccessCodeRecord });
}

export async function PATCH(request: Request) {
  if (!requireOwnerToken(request)) {
    return unauthorized();
  }

  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return missingSupabase();
  }

  let body: UpdateRequest;

  try {
    body = (await request.json()) as UpdateRequest;
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const id = typeof body.id === "string" ? body.id : "";
  const values =
    body.values && typeof body.values === "object"
      ? sanitizeUpdateValues(body.values as Record<string, unknown>)
      : {};

  if (!id || !Object.keys(values).length) {
    return NextResponse.json(
      { success: false, error: "Code id and update values are required." },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from("access_codes")
    .update(values)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true, code: data as AccessCodeRecord });
}

export async function DELETE(request: Request) {
  if (!requireOwnerToken(request)) {
    return unauthorized();
  }

  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return missingSupabase();
  }

  const id = new URL(request.url).searchParams.get("id") || "";

  if (!id) {
    return NextResponse.json(
      { success: false, error: "Code id is required." },
      { status: 400 },
    );
  }

  const { error } = await supabase.from("access_codes").delete().eq("id", id);

  if (error) {
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true });
}

function sanitizeUpdateValues(values: Record<string, unknown>) {
  const safeValues: Partial<
    Pick<AccessCodeRecord, "status" | "expires_at" | "allowed_tools">
  > = {};

  if (
    values.status === "active" ||
    values.status === "expired" ||
    values.status === "disabled"
  ) {
    safeValues.status = values.status;
  }

  if (typeof values.expires_at === "string") {
    safeValues.expires_at = values.expires_at;
  }

  if (Array.isArray(values.allowed_tools)) {
    safeValues.allowed_tools = values.allowed_tools.filter(
      (tool): tool is string => typeof tool === "string",
    );
  }

  return safeValues;
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: "Owner access required." },
    { status: 401 },
  );
}

function missingSupabase() {
  return NextResponse.json(
    { success: false, error: "Supabase is not configured." },
    { status: 500 },
  );
}
