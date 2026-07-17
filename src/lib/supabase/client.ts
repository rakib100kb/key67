export type AccessCodeStatus = "active" | "expired" | "disabled";
export type AccessCodeRole = "member" | "owner";

export type AccessCodeRecord = {
  id: string;
  code: string;
  role: AccessCodeRole;
  expires_at: string;
  status: AccessCodeStatus;
  allowed_tools: string[];
  created_at: string;
  created_by: string | null;
};

export type MemberSessionRecord = {
  id: string;
  access_code_id: string;
  member_name: string | null;
  created_at: string;
  last_active_at: string;
  expires_at: string;
  device_fingerprint: string;
};

export type ActivityLogRecord = {
  id: string;
  access_code_id: string | null;
  tool_name: string;
  action: string;
  created_at: string;
};
