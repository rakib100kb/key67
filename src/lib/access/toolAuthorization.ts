import { requireOwnerToken } from "@/lib/access/ownerToken";
import { isToolAllowed } from "@/lib/access/tools";
import { markExpiredIfNeeded } from "@/lib/access/licenseServer";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { AccessCodeRecord, MemberSessionRecord } from "@/lib/supabase/client";

export type ToolAccessContext = {
  role: "owner" | "member";
  accessCodeId: string | null;
};

export async function requireToolAccess(request: Request, toolId: string) {
  return Boolean(await requireToolAccessContext(request, toolId));
}

export async function requireToolAccessContext(
  request: Request,
  toolId: string,
): Promise<ToolAccessContext | null> {
  if (requireOwnerToken(request)) {
    return { role: "owner", accessCodeId: null };
  }

  const accessCodeId = request.headers.get("x-access-code-id") || "";
  const memberSessionId = request.headers.get("x-member-session-id") || "";

  if (!accessCodeId || !memberSessionId) {
    return null;
  }

  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return null;
  }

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
        .eq("access_code_id", accessCodeId)
        .maybeSingle(),
    ]);

  if (error || sessionError || !rawAccessCode || !rawMemberSession) {
    return null;
  }

  const accessCode = rawAccessCode as AccessCodeRecord;
  const memberSession = rawMemberSession as MemberSessionRecord;
  const status = await markExpiredIfNeeded(accessCode);

  if (status !== "active") {
    return null;
  }

  if (new Date(memberSession.expires_at).getTime() <= Date.now()) {
    return null;
  }

  if (!isToolAllowed(accessCode.allowed_tools, toolId)) {
    return null;
  }

  return { role: "member", accessCodeId: accessCode.id };
}
