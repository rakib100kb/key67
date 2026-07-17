"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessGate";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { affiliateTools, isToolHidden } from "@/lib/access/tools";
import {
  createLicenseCode,
  deleteLicenseCode,
  getLicenseDashboard,
  LicenseStats,
  updateLicenseCode,
} from "@/lib/access/licenseService";
import type {
  AccessCodeRecord,
  AccessCodeStatus,
  ActivityLogRecord,
  MemberSessionRecord,
} from "@/lib/supabase/client";

type StatusFilter = "all" | AccessCodeStatus;
type ExpiryPreset = "2" | "7" | "15" | "30" | "custom";
type LicenseAnalytics = {
  code: AccessCodeRecord;
  sessions: MemberSessionRecord[];
  activities: ActivityLogRecord[];
  loginCount: number;
  activityCount: number;
  lastActive: string;
  lastLogin: string;
  isOnline: boolean;
};
type ConfirmAction =
  | { type: "disable"; code: AccessCodeRecord }
  | { type: "delete"; code: AccessCodeRecord };

const controllableToolIds = [
  "smartlink-analyzer",
  "smartlink-creator",
  "identity-studio",
  "proxy-generator",
  "utm-builder",
  "link-shortener",
  "twofa-vault",
  "backup-center",
].filter((toolId) => !isToolHidden(toolId));
const emptyStats: LicenseStats = {
  totalLicenses: 0,
  activeLicenses: 0,
  expiredLicenses: 0,
  disabledLicenses: 0,
  onlineNow: 0,
  totalActivityLogs: 0,
};
const onlineWindowMs = 15 * 60 * 1000;
const pageShellClass =
  "min-h-screen bg-[#f3f1ec] px-4 py-6 text-slate-950 sm:px-6 lg:px-8";
const pageContainerClass = "mx-auto grid max-w-7xl gap-5";
const cardClass =
  "rounded-2xl border border-slate-300 bg-white p-5 shadow-lg shadow-slate-300/30";
const nestedCardClass =
  "rounded-xl border border-slate-200 bg-slate-50 p-3";
const inputClass =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100";
const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-black text-white shadow-md shadow-emerald-900/20 transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500";
const secondaryButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const dangerButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 text-sm font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50";
const warningButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 px-3 text-sm font-bold text-amber-700 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50";
const errorNoticeClass =
  "rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700";
const successNoticeClass =
  "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700";

export default function OwnerPanelPage() {
  const { session, logout } = useAccess();
  const [codes, setCodes] = useState<AccessCodeRecord[]>([]);
  const [memberSessions, setMemberSessions] = useState<MemberSessionRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [stats, setStats] = useState<LicenseStats>(emptyStats);
  const [allowedTools, setAllowedTools] = useState<string[]>([
    "smartlink-analyzer",
  ]);
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>("7");
  const [customDays, setCustomDays] = useState("7");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [auditSearch, setAuditSearch] = useState("");
  const [auditToolFilter, setAuditToolFilter] = useState("all");
  const [auditActionFilter, setAuditActionFilter] = useState("all");
  const [auditStatusFilter, setAuditStatusFilter] = useState<StatusFilter>("all");
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  useEffect(() => {
    if (session.role === "owner") {
      loadLicenseData();
    }
  }, [session.role]);

  const sessionByCodeId = useMemo(() => {
    return memberSessions.reduce<Record<string, MemberSessionRecord[]>>(
      (groups, memberSession) => {
        groups[memberSession.access_code_id] = [
          ...(groups[memberSession.access_code_id] || []),
          memberSession,
        ];
        return groups;
      },
      {},
    );
  }, [memberSessions]);

  const activityByCodeId = useMemo(() => {
    return activityLogs.reduce<Record<string, ActivityLogRecord[]>>(
      (groups, activity) => {
        if (!activity.access_code_id) {
          return groups;
        }

        groups[activity.access_code_id] = [
          ...(groups[activity.access_code_id] || []),
          activity,
        ];
        return groups;
      },
      {},
    );
  }, [activityLogs]);

  const codeById = useMemo(() => {
    return codes.reduce<Record<string, AccessCodeRecord>>((lookup, code) => {
      lookup[code.id] = code;
      return lookup;
    }, {});
  }, [codes]);

  const licenseRows = useMemo<LicenseAnalytics[]>(() => {
    const now = Date.now();

    return codes.map((code) => {
      const sessions = sessionByCodeId[code.id] || [];
      const activities = activityByCodeId[code.id] || [];
      const lastActive = getLatestSessionDate(sessions, "last_active_at");
      const lastLogin = getLatestSessionDate(sessions, "created_at");

      return {
        code,
        sessions,
        activities,
        loginCount: sessions.length,
        activityCount: activities.length,
        lastActive,
        lastLogin,
        isOnline: lastActive
          ? now - new Date(lastActive).getTime() <= onlineWindowMs
          : false,
      };
    });
  }, [activityByCodeId, codes, sessionByCodeId]);

  const filteredLicenseRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return licenseRows.filter((row) => {
      const { code } = row;
      const matchesSearch =
        !normalizedSearch ||
        `${code.code} ${code.status} ${code.allowed_tools.join(" ")} ${row.lastActive} ${row.lastLogin}`
          .toLowerCase()
          .includes(normalizedSearch);
      const matchesStatus =
        statusFilter === "all" || code.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [licenseRows, search, statusFilter]);

  const auditToolOptions = useMemo(
    () => Array.from(new Set(activityLogs.map((log) => log.tool_name))).sort(),
    [activityLogs],
  );
  const auditActionOptions = useMemo(
    () => Array.from(new Set(activityLogs.map((log) => log.action))).sort(),
    [activityLogs],
  );
  const filteredAuditLogs = useMemo(() => {
    const normalizedSearch = auditSearch.trim().toLowerCase();

    return activityLogs.filter((log) => {
      const code = log.access_code_id ? codeById[log.access_code_id] : null;
      const matchesTool =
        auditToolFilter === "all" || log.tool_name === auditToolFilter;
      const matchesAction =
        auditActionFilter === "all" || log.action === auditActionFilter;
      const matchesStatus =
        auditStatusFilter === "all" || code?.status === auditStatusFilter;
      const matchesSearch =
        !normalizedSearch ||
        `${log.tool_name} ${log.action} ${code?.code || "owner"} ${code?.allowed_tools.join(" ") || ""}`
          .toLowerCase()
          .includes(normalizedSearch);

      return matchesTool && matchesAction && matchesStatus && matchesSearch;
    });
  }, [
    activityLogs,
    auditActionFilter,
    auditSearch,
    auditStatusFilter,
    auditToolFilter,
    codeById,
  ]);

  if (session.role !== "owner") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 text-slate-950">
        <section className={`${cardClass} w-full max-w-lg p-6`}>
          <p className="text-sm font-bold uppercase tracking-[0.22em] text-rose-300">
            Owner only
          </p>
          <h1 className="mt-3 text-3xl font-black text-slate-950">
            Access denied
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            This panel is available only to owner access sessions.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={logout}
              className={primaryButtonClass}
            >
              Logout
            </button>
          </div>
        </section>
      </main>
    );
  }

  async function loadLicenseData() {
    setIsLoading(true);
    setError("");

    const result = await getLicenseDashboard();

    if (result.error || !result.data) {
      if (isLocalSupabaseUnavailable(result.error)) {
        setCodes([]);
        setMemberSessions([]);
        setActivityLogs([]);
        setStats(emptyStats);
        setIsLoading(false);
        return;
      }

      setError(result.error || "Unable to load license data.");
      setCodes([]);
      setMemberSessions([]);
      setActivityLogs([]);
      setStats(emptyStats);
      setIsLoading(false);
      return;
    }

    setCodes(result.data.codes);
    setMemberSessions(result.data.sessions);
    setActivityLogs(result.data.activities);
    setStats(result.data.stats);
    setIsLoading(false);
  }

  async function handleGenerateCode() {
    setError("");
    setMessage("");

    if (!allowedTools.length) {
      setError("Select at least one tool permission.");
      return;
    }

    setIsGenerating(true);
    const result = await createLicenseCode({
      allowedTools,
      expiresAt: getExpiryDate().toISOString(),
      createdBy: "owner",
    });
    setIsGenerating(false);

    if (result.error || !result.data) {
      setError(
        isLocalSupabaseUnavailable(result.error)
          ? "Member access storage is unavailable in this local workspace."
          : result.error || "Unable to generate code.",
      );
      return;
    }

    setCodes((current) => [result.data, ...current]);
    setStats((current) => ({
      ...current,
      totalLicenses: current.totalLicenses + 1,
      activeLicenses: current.activeLicenses + 1,
    }));
    setMessage("Access code generated.");
  }

  async function copyCode(code: string) {
    await window.navigator.clipboard.writeText(code);
    setMessage("Access code copied.");
  }

  async function disableCode(code: AccessCodeRecord) {
    setConfirmAction(null);
    await mutateCode(code.id, { status: "disabled" }, "Access code disabled.");
  }

  async function extendCode(code: AccessCodeRecord) {
    const days = window.prompt("Extend by how many days?", "7");
    const parsedDays = Number(days);

    if (!days || !Number.isFinite(parsedDays) || parsedDays <= 0) {
      return;
    }

    const currentExpiry = new Date(code.expires_at).getTime();
    const baseTime = Math.max(currentExpiry, Date.now());
    await mutateCode(
      code.id,
      {
        expires_at: new Date(
          baseTime + parsedDays * 24 * 60 * 60 * 1000,
        ).toISOString(),
        status: "active",
      },
      "Access code extended.",
    );
  }

  async function removeCode(code: AccessCodeRecord) {
    setConfirmAction(null);
    const result = await deleteLicenseCode(code.id);

    if (result.error) {
      setError(result.error);
      return;
    }

    const nextCodes = codes.filter((item) => item.id !== code.id);
    const nextSessions = memberSessions.filter(
      (item) => item.access_code_id !== code.id,
    );
    setCodes(nextCodes);
    setMemberSessions(nextSessions);
    setStats(
      buildStatsFromCodes(
        nextCodes,
        nextSessions,
        activityLogs,
        stats.totalActivityLogs,
      ),
    );
    setMessage("Access code deleted.");
  }

  async function mutateCode(
    id: string,
    values: Partial<
      Pick<AccessCodeRecord, "status" | "expires_at" | "allowed_tools">
    >,
    successMessage: string,
  ) {
    setError("");
    setMessage("");

    const result = await updateLicenseCode(id, values);

    if (result.error || !result.data) {
      setError(result.error || "Unable to update code.");
      return;
    }

    const nextCodes = codes.map((item) => (item.id === id ? result.data : item));
    setCodes(nextCodes);
    setStats(
      buildStatsFromCodes(
        nextCodes,
        memberSessions,
        activityLogs,
        stats.totalActivityLogs,
      ),
    );
    setMessage(successMessage);
  }

  function toggleTool(toolId: string) {
    setAllowedTools((current) =>
      current.includes(toolId)
        ? current.filter((item) => item !== toolId)
        : [...current, toolId],
    );
  }

  function getExpiryDate() {
    const days = expiryPreset === "custom" ? Number(customDays) : Number(expiryPreset);
    const safeDays = Number.isFinite(days) && days > 0 ? days : 7;
    return new Date(Date.now() + safeDays * 24 * 60 * 60 * 1000);
  }

  function exportLicensesCsv() {
    downloadText(
      "licenses.csv",
      toCsv([
        [
          "Code",
          "Status",
          "Expires",
          "Allowed Tools",
          "Login Count",
          "Activity Count",
          "Last Active",
          "Last Login",
          "Online",
        ],
        ...licenseRows.map((row) => [
          row.code.code,
          row.code.status,
          row.code.expires_at,
          row.code.allowed_tools.join("|"),
          String(row.loginCount),
          String(row.activityCount),
          row.lastActive,
          row.lastLogin,
          row.isOnline ? "online" : "offline",
        ]),
      ]),
      "text/csv",
    );
  }

  function exportActivityCsv() {
    downloadText(
      "activity.csv",
      toCsv([
        ["Time", "Code / Member", "Tool", "Action", "Status"],
        ...filteredAuditLogs.map((log) => {
          const code = log.access_code_id ? codeById[log.access_code_id] : null;
          return [
            log.created_at,
            code ? maskCode(code.code) : "Owner",
            log.tool_name,
            log.action,
            code?.status || "owner",
          ];
        }),
      ]),
      "text/csv",
    );
  }

  function exportAllJson() {
    downloadText(
      "license-audit.json",
      JSON.stringify({ stats, licenses: licenseRows, activityLogs }, null, 2),
      "application/json",
    );
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-950">
              Owner Panel
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Manage access codes, tool permissions, member sessions, and audit activity.
            </p>
          </div>
          <button
            type="button"
            onClick={loadLicenseData}
            disabled={isLoading}
            className={`${secondaryButtonClass} min-h-11 px-4`}
          >
            {isLoading ? "Refreshing..." : "Refresh"}
          </button>
        </header>

        {message ? (
          <p className={successNoticeClass}>{message}</p>
        ) : null}
        {error ? (
          <p className={errorNoticeClass}>{error}</p>
        ) : null}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <SettingCard label="Total Licenses" value={String(stats.totalLicenses)} />
          <SettingCard label="Active Licenses" value={String(stats.activeLicenses)} />
          <SettingCard label="Expired Licenses" value={String(stats.expiredLicenses)} />
          <SettingCard label="Disabled Licenses" value={String(stats.disabledLicenses)} />
          <SettingCard label="Online Now" value={String(stats.onlineNow)} />
          <SettingCard
            label="Total Activity Logs"
            value={String(stats.totalActivityLogs)}
          />
        </section>

        <section className={cardClass}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl font-black text-slate-950">
                Generate Member Code
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Members sign in with this code only. No PIN is required.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateCode}
              disabled={isGenerating}
              className={primaryButtonClass}
            >
              {isGenerating ? "Generating..." : "Generate Code"}
            </button>
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-[320px_1fr]">
            <div className="grid gap-4">
              <label className="grid gap-2">
                <span className="text-sm font-bold text-slate-950">Expiry</span>
                <select
                  value={expiryPreset}
                  onChange={(event) =>
                    setExpiryPreset(event.target.value as ExpiryPreset)
                  }
                  className={inputClass}
                >
                  <option value="2">2 Days</option>
                  <option value="7">7 Days</option>
                  <option value="15">15 Days</option>
                  <option value="30">30 Days</option>
                  <option value="custom">Custom Days</option>
                </select>
              </label>
              {expiryPreset === "custom" ? (
                <label className="grid gap-2">
                  <span className="text-sm font-bold text-slate-950">
                    Custom days
                  </span>
                  <input
                    value={customDays}
                    onChange={(event) => setCustomDays(event.target.value)}
                    type="number"
                    min={1}
                    className={inputClass}
                  />
                </label>
              ) : null}
            </div>

            <fieldset className="grid gap-3">
              <legend className="text-sm font-bold text-slate-950">
                Tool permissions
              </legend>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {controllableToolIds.map((toolId) => {
                  const tool = affiliateTools.find((item) => item.id === toolId);
                  return (
                    <label
                      key={toolId}
                      className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <span>
                        <span className="block text-sm font-bold text-slate-950">
                          {tool?.label ?? toolId}
                        </span>
                        <span className="text-xs text-slate-500">{toolId}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={allowedTools.includes(toolId)}
                        onChange={() => toggleTool(toolId)}
                        className="h-5 w-5 rounded border-slate-600 bg-white text-slate-500"
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </section>

        <section className={`${cardClass} overflow-hidden`}>
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="grid flex-1 gap-4 lg:grid-cols-[1fr_220px] lg:items-end">
            <label className="grid gap-2">
              <span className="text-sm font-bold text-slate-950">Search codes</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className={inputClass}
                placeholder="Search code, status, or tool id"
              />
            </label>
            <label className="grid gap-2">
              <span className="text-sm font-bold text-slate-950">Status</span>
              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as StatusFilter)
                }
                className={inputClass}
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportLicensesCsv}
                className={secondaryButtonClass}
              >
                Export Licenses CSV
              </button>
              <button
                type="button"
                onClick={exportAllJson}
                className={secondaryButtonClass}
              >
                Export All JSON
              </button>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[1420px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-black uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expires</th>
                  <th className="px-4 py-3">Login Count</th>
                  <th className="px-4 py-3">Activity Count</th>
                  <th className="px-4 py-3">Last Active</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3">Online</th>
                  <th className="px-4 py-3">Allowed Tools</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center">
                      <div className={`${nestedCardClass} p-6 text-sm font-bold text-slate-400`}>
                        Loading licenses...
                      </div>
                    </td>
                  </tr>
                ) : filteredLicenseRows.length ? (
                  filteredLicenseRows.map((row) => {
                    const { code } = row;
                    return (
                      <tr key={code.id}>
                        <td className="px-4 py-3">
                          <p className="font-mono font-bold text-slate-950">
                            {maskCode(code.code)}
                          </p>
                          <button
                            type="button"
                            onClick={() => copyCode(code.code)}
                            className={`${secondaryButtonClass} mt-2 min-h-9 px-3 py-2 text-xs`}
                          >
                            Copy code
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={code.status} />
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {formatDate(code.expires_at)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.loginCount}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.activityCount}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {formatDate(row.lastActive)}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {formatDate(row.lastLogin)}
                        </td>
                        <td className="px-4 py-3">
                          <OnlineBadge isOnline={row.isOnline} />
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          <span className="line-clamp-3">
                            {code.allowed_tools.join(", ")}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ type: "disable", code })}
                              disabled={code.status === "disabled"}
                              className={warningButtonClass}
                            >
                              Disable
                            </button>
                            <button
                              type="button"
                              onClick={() => extendCode(code)}
                              className={secondaryButtonClass}
                            >
                              Extend
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ type: "delete", code })}
                              className={dangerButtonClass}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center">
                      <div className={`${nestedCardClass} p-6`}>
                        <p className="text-lg font-black text-slate-950">
                          No access codes found
                        </p>
                        <p className="mt-2 text-sm text-slate-400">
                          Generate a member code or adjust the current filters.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${cardClass} overflow-hidden`}>
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <h2 className="text-xl font-black text-slate-950">Audit Log</h2>
              <p className="mt-1 text-sm text-slate-400">
                Latest 100 activity events.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportActivityCsv}
                className={secondaryButtonClass}
              >
                Export Activity CSV
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <FilterInput
              label="Search"
              value={auditSearch}
              onChange={setAuditSearch}
              placeholder="Code, tool, action"
            />
            <FilterSelect
              label="Tool"
              value={auditToolFilter}
              onChange={setAuditToolFilter}
              options={auditToolOptions}
            />
            <FilterSelect
              label="Action"
              value={auditActionFilter}
              onChange={setAuditActionFilter}
              options={auditActionOptions}
            />
            <label className="grid gap-2">
              <span className="text-sm font-bold text-slate-950">Status</span>
              <select
                value={auditStatusFilter}
                onChange={(event) =>
                  setAuditStatusFilter(event.target.value as StatusFilter)
                }
                className={inputClass}
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>
          </div>

          <div className="mt-5 max-h-[520px] overflow-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="sticky top-0 border-b border-slate-200 bg-white text-xs font-black uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Code / Member</th>
                  <th className="px-4 py-3">Tool</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {isLoading ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center">
                      <div className={`${nestedCardClass} p-6 text-sm font-bold text-slate-400`}>
                        Loading activity...
                      </div>
                    </td>
                  </tr>
                ) : filteredAuditLogs.length ? (
                  filteredAuditLogs.map((log) => {
                    const code = log.access_code_id
                      ? codeById[log.access_code_id]
                      : null;
                    return (
                      <tr key={log.id}>
                        <td className="px-4 py-3 text-slate-600">
                          {formatDate(log.created_at)}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">
                          {code ? maskCode(code.code) : "Owner"}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-950">
                          {log.tool_name}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {log.action}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center">
                      <div className={`${nestedCardClass} p-6`}>
                        <p className="text-lg font-black text-slate-950">
                          No activity found
                        </p>
                        <p className="mt-2 text-sm text-slate-400">
                          Activity events will appear here after members use tools.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        title={
          confirmAction?.type === "delete"
            ? "Delete access code?"
            : "Disable access code?"
        }
        message={
          confirmAction?.type === "delete"
            ? `This will delete ${confirmAction ? maskCode(confirmAction.code.code) : "this code"} and remove linked sessions.`
            : `This will disable ${confirmAction ? maskCode(confirmAction.code.code) : "this code"}. Active members will be denied on next reload.`
        }
        confirmLabel={confirmAction?.type === "delete" ? "Delete code" : "Disable code"}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!confirmAction) {
            return;
          }

          if (confirmAction.type === "delete") {
            void removeCode(confirmAction.code);
            return;
          }

          void disableCode(confirmAction.code);
        }}
      />
    </main>
  );
}

function SettingCard({ label, value }: { label: string; value: string }) {
  return (
    <article className={cardClass}>
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-3 break-words text-xl font-black text-slate-950">{value}</p>
    </article>
  );
}

function StatusBadge({ status }: { status: AccessCodeStatus }) {
  const tone =
    status === "active"
      ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-700"
      : status === "disabled"
        ? "border-amber-300/40 bg-amber-300/10 text-amber-100"
        : "border-rose-300/40 bg-rose-300/10 text-rose-100";

  return (
    <span
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-black uppercase ${tone}`}
    >
      {status}
    </span>
  );
}

function OnlineBadge({ isOnline }: { isOnline: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-black uppercase ${
        isOnline
          ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-700"
          : "border-slate-200 bg-white text-slate-400"
      }`}
    >
      {isOnline ? "Online" : "Offline"}
    </span>
  );
}

function FilterInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-bold text-slate-950">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
        placeholder={placeholder}
      />
    </label>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-bold text-slate-950">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      >
        <option value="all">All</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function getLatestSessionDate(
  sessions: MemberSessionRecord[],
  key: "created_at" | "last_active_at",
) {
  if (!sessions.length) {
    return "";
  }

  return sessions
    .map((session) => session[key])
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];
}

function buildStatsFromCodes(
  codes: AccessCodeRecord[],
  sessions: MemberSessionRecord[],
  logs: ActivityLogRecord[],
  totalActivityLogs = logs.length,
): LicenseStats {
  const onlineCutoff = Date.now() - onlineWindowMs;
  const onlineCodeIds = new Set(
    sessions
      .filter(
        (session) =>
          new Date(session.last_active_at).getTime() >= onlineCutoff,
      )
      .map((session) => session.access_code_id),
  );

  return {
    totalLicenses: codes.length,
    activeLicenses: codes.filter((code) => code.status === "active").length,
    expiredLicenses: codes.filter((code) => code.status === "expired").length,
    disabledLicenses: codes.filter((code) => code.status === "disabled").length,
    onlineNow: onlineCodeIds.size,
    totalActivityLogs,
  };
}

function maskCode(value: string) {
  if (!value) {
    return "********";
  }

  return `${value.slice(0, 5)}${"*".repeat(Math.max(value.length - 10, 4))}${value.slice(-5)}`;
}

function isLocalSupabaseUnavailable(error?: string | null) {
  return (
    process.env.NODE_ENV !== "production" &&
    Boolean(error) &&
    error!.toLowerCase().includes("supabase") &&
    (error!.toLowerCase().includes("configured") ||
      error!.toLowerCase().includes("required"))
  );
}

function formatDate(value: string) {
  if (!value) {
    return "Never";
  }

  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function toCsv(rows: string[][]) {
  return rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell).replaceAll('"', '""')}"`)
        .join(","),
    )
    .join("\n");
}

function downloadText(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
