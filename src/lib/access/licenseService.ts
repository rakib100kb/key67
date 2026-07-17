"use client";

import type {
  AccessCodeRecord,
  ActivityLogRecord,
  MemberSessionRecord,
} from "@/lib/supabase/client";

export type LicenseLoginResult = {
  accessCode: AccessCodeRecord;
  memberSession: MemberSessionRecord;
};

export type LicenseMutationResult<T> =
  | { data: T; error: null }
  | { data: null; error: string };

export type LicenseStats = {
  totalLicenses: number;
  activeLicenses: number;
  expiredLicenses: number;
  disabledLicenses: number;
  onlineNow: number;
  totalActivityLogs: number;
};

export type LicenseDashboardData = {
  codes: AccessCodeRecord[];
  sessions: MemberSessionRecord[];
  activities: ActivityLogRecord[];
  stats: LicenseStats;
};

const deviceFingerprintKey = "affiliate_toolkit_device_fingerprint";
const sessionStorageKey = "affiliate_toolkit_session";
const requestTimeoutMs = 10_000;

export function getDeviceFingerprint() {
  try {
    const existing = window.localStorage.getItem(deviceFingerprintKey);

    if (existing) {
      return existing;
    }

    const fingerprint = `device_${crypto.randomUUID()}`;
    window.localStorage.setItem(deviceFingerprintKey, fingerprint);
    return fingerprint;
  } catch {
    return "device_unavailable";
  }
}

export async function validateLicenseCode(
  code: string,
): Promise<LicenseMutationResult<LicenseLoginResult>> {
  const result = await postJson<{
    success: boolean;
    error?: string;
    accessCode?: AccessCodeRecord;
    memberSession?: MemberSessionRecord;
  }>("/api/license/login", {
    code,
    deviceFingerprint: getDeviceFingerprint(),
  });

  if (result.error || !result.data?.success) {
    return {
      data: null,
      error: result.error || result.data?.error || "Invalid access code.",
    };
  }

  if (!result.data.accessCode || !result.data.memberSession) {
    return { data: null, error: "Login response was incomplete." };
  }

  return {
    data: {
      accessCode: result.data.accessCode,
      memberSession: result.data.memberSession,
    },
    error: null,
  };
}

export async function refreshLicenseSession(params: {
  accessCodeId?: string;
  memberSessionId?: string;
}): Promise<LicenseMutationResult<LicenseLoginResult>> {
  const result = await postJson<{
    success: boolean;
    error?: string;
    accessCode?: AccessCodeRecord;
    memberSession?: MemberSessionRecord;
  }>("/api/license/session", params);

  if (result.error || !result.data?.success) {
    return {
      data: null,
      error: result.error || result.data?.error || "Session expired.",
    };
  }

  if (!result.data.accessCode || !result.data.memberSession) {
    return { data: null, error: "Session response was incomplete." };
  }

  return {
    data: {
      accessCode: result.data.accessCode,
      memberSession: result.data.memberSession,
    },
    error: null,
  };
}

export async function listLicenseCodes(): Promise<
  LicenseMutationResult<AccessCodeRecord[]>
> {
  const result = await fetchLicenseDashboard();

  if (result.error || !result.data) {
    return { data: null, error: result.error || "Unable to load licenses." };
  }

  return { data: result.data.codes, error: null };
}

export async function getLicenseDashboard(): Promise<
  LicenseMutationResult<LicenseDashboardData>
> {
  return fetchLicenseDashboard();
}

export async function listMemberSessions(): Promise<
  LicenseMutationResult<MemberSessionRecord[]>
> {
  const result = await fetchLicenseDashboard();

  if (result.error || !result.data) {
    return { data: null, error: result.error || "Unable to load sessions." };
  }

  return { data: result.data.sessions, error: null };
}

export async function listActivityLogs(): Promise<
  LicenseMutationResult<ActivityLogRecord[]>
> {
  const result = await fetchLicenseDashboard();

  if (result.error || !result.data) {
    return { data: null, error: result.error || "Unable to load activity." };
  }

  return { data: result.data.activities, error: null };
}

export async function createLicenseCode(params: {
  allowedTools: string[];
  expiresAt: string;
  createdBy: string;
}): Promise<LicenseMutationResult<AccessCodeRecord>> {
  const result = await postJson<{
    success: boolean;
    error?: string;
    code?: AccessCodeRecord;
  }>(
    "/api/admin/licenses",
    {
      allowedTools: params.allowedTools,
      expiresAt: params.expiresAt,
      createdBy: params.createdBy,
    },
    getOwnerHeaders(),
  );

  if (result.error || !result.data?.success || !result.data.code) {
    return {
      data: null,
      error: result.error || result.data?.error || "Unable to generate code.",
    };
  }

  return { data: result.data.code, error: null };
}

export async function updateLicenseCode(
  id: string,
  values: Partial<Pick<AccessCodeRecord, "status" | "expires_at" | "allowed_tools">>,
): Promise<LicenseMutationResult<AccessCodeRecord>> {
  const result = await postJson<{
    success: boolean;
    error?: string;
    code?: AccessCodeRecord;
  }>("/api/admin/licenses", { id, values }, getOwnerHeaders(), "PATCH");

  if (result.error || !result.data?.success || !result.data.code) {
    return {
      data: null,
      error: result.error || result.data?.error || "Unable to update code.",
    };
  }

  return { data: result.data.code, error: null };
}

export async function deleteLicenseCode(
  id: string,
): Promise<LicenseMutationResult<boolean>> {
  const response = await fetchWithTimeout(
    `/api/admin/licenses?id=${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers: getOwnerHeaders(),
    },
  ).catch(() => null);

  if (!response) {
    return { data: null, error: getRequestErrorMessage() };
  }

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    error?: string;
  } | null;

  if (!response.ok || !payload?.success) {
    return {
      data: null,
      error: payload?.error || "Unable to delete code.",
    };
  }

  return { data: true, error: null };
}

export async function logLicenseActivity(
  accessCodeId: string | null,
  toolName: string,
  action: string,
) {
  await postJson("/api/license/activity", {
    accessCodeId,
    toolName,
    action,
  });
}

async function fetchLicenseDashboard(): Promise<
  LicenseMutationResult<LicenseDashboardData>
> {
  const response = await fetchWithTimeout("/api/admin/licenses", {
    headers: getOwnerHeaders(),
  }).catch(() => null);

  if (!response) {
    return { data: null, error: getRequestErrorMessage() };
  }

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean;
    error?: string;
    codes?: AccessCodeRecord[];
    sessions?: MemberSessionRecord[];
    activities?: ActivityLogRecord[];
    stats?: LicenseStats;
  } | null;

  if (!response.ok || !payload?.success) {
    return {
      data: null,
      error: payload?.error || "Unable to load licenses.",
    };
  }

  return {
    data: {
      codes: payload.codes || [],
      sessions: payload.sessions || [],
      activities: payload.activities || [],
      stats:
        payload.stats ||
        {
          totalLicenses: payload.codes?.length || 0,
          activeLicenses: 0,
          expiredLicenses: 0,
          disabledLicenses: 0,
          onlineNow: 0,
          totalActivityLogs: payload.activities?.length || 0,
        },
    },
    error: null,
  };
}

async function postJson<T>(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
  method = "POST",
) {
  const response = await fetchWithTimeout(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  }).catch(() => null);

  if (!response) {
    return { data: null, error: getRequestErrorMessage() };
  }

  const data = (await response.json().catch(() => null)) as T | null;

  if (!response.ok) {
    return {
      data,
      error:
        data && typeof data === "object" && "error" in data
          ? String((data as { error?: unknown }).error)
          : "Request failed.",
    };
  }

  return { data, error: null };
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function getRequestErrorMessage() {
  return "Request timed out or failed before the server responded.";
}

function getOwnerHeaders(): Record<string, string> {
  const ownerToken = getStoredOwnerToken();

  return ownerToken ? { Authorization: `Bearer ${ownerToken}` } : {};
}

function getStoredOwnerToken() {
  try {
    const session = JSON.parse(
      window.localStorage.getItem(sessionStorageKey) || "{}",
    ) as { ownerToken?: string };

    return session.ownerToken || "";
  } catch {
    return "";
  }
}
