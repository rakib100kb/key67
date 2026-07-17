import { getSupabaseServerClient } from "@/lib/supabase/server";
import { randomBytes } from "crypto";
import type {
  AccessCodeRecord,
  ActivityLogRecord,
  MemberSessionRecord,
} from "@/lib/supabase/client";

export function getEffectiveStatus(
  accessCode: AccessCodeRecord,
): AccessCodeRecord["status"] {
  if (accessCode.status === "disabled") {
    return "disabled";
  }

  if (new Date(accessCode.expires_at).getTime() <= Date.now()) {
    return "expired";
  }

  return accessCode.status;
}

export async function markExpiredIfNeeded(accessCode: AccessCodeRecord) {
  const status = getEffectiveStatus(accessCode);

  if (status === "expired" && accessCode.status !== "expired") {
    const supabase = getSupabaseServerClient();
    await supabase
      ?.from("access_codes")
      .update({ status: "expired" })
      .eq("id", accessCode.id);
  }

  return status;
}

export async function logServerActivity(
  accessCodeId: string | null,
  toolName: string,
  action: string,
) {
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return;
  }

  await supabase.from("activity_logs").insert({
    access_code_id: accessCodeId,
    tool_name: toolName,
    action,
  });
}

export function createAccessCode() {
  const bytes = randomBytes(16);
  const token = Array.from(bytes)
    .map((byte) => byte.toString(36).padStart(2, "0"))
    .join("")
    .replace(/[^a-z0-9]/gi, "")
    .slice(0, 20)
    .toUpperCase();
  return `SL-${token}`;
}

export function normalizeAccessCodes(codes: AccessCodeRecord[]) {
  return codes.map((code) => ({
    ...code,
    status: getEffectiveStatus(code),
  }));
}

export type LicenseLoginResult = {
  accessCode: AccessCodeRecord;
  memberSession: MemberSessionRecord;
};

export type LicenseDashboardResult = {
  codes: AccessCodeRecord[];
  sessions: MemberSessionRecord[];
  activities: ActivityLogRecord[];
};
