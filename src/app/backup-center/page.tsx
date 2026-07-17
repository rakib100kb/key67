"use client";

import { ChangeEvent, useEffect, useState } from "react";
import { useAccess } from "@/components/AccessGate";
import { recordActivity } from "@/lib/activity/localActivity";

type BackupPayload = {
  version: 1;
  exportedAt: string;
  data: Record<string, unknown>;
};

type ToolStore = {
  label: string;
  key: string;
};

const lastBackupKey = "backup-center-last-backup";
const toolStores: ToolStore[] = [
  { label: "Smartlink Analyzer", key: "smartlink-analyzer-history" },
  { label: "Identity Studio", key: "identity-studio-history" },
  { label: "Proxy Generator", key: "proxy-generator-history" },
  { label: "UTM Builder", key: "utm-builder-history" },
  { label: "Link Shortener", key: "link-shortener-links" },
];
const extraStores: ToolStore[] = [
  { label: "Pinned Tools", key: "affiliate_toolkit_favorites" },
  { label: "Activities", key: "affiliate_toolkit_activity" },
  { label: "Members", key: "affiliate_toolkit_members" },
  { label: "Session", key: "affiliate_toolkit_session" },
];
const allStores = [...toolStores, ...extraStores];
const pageShellClass =
  "min-h-screen bg-[#f3f1ec] px-4 py-6 text-slate-950 sm:px-6 lg:px-8";
const pageContainerClass = "mx-auto grid max-w-7xl gap-5";
const cardClass =
  "rounded-2xl border border-slate-300 bg-white p-5 shadow-lg shadow-slate-300/30";
const nestedCardClass =
  "rounded-xl border border-slate-200 bg-slate-50 p-4";
const inputClass =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-rose-500 focus:ring-4 focus:ring-rose-100";
const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-700 px-5 text-sm font-black text-white shadow-md shadow-emerald-900/20 transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500";
const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const dangerButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 text-sm font-bold text-rose-700 transition hover:bg-rose-100";
const destructiveButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-600 px-5 text-sm font-black text-white shadow-md shadow-rose-900/20 transition hover:bg-rose-700";
const errorNoticeClass =
  "rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700";
const successNoticeClass =
  "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700";

export default function BackupCenterPage() {
  const { isAllowed, logout } = useAccess();
  const [summary, setSummary] = useState({
    totalRecords: 0,
    backupSize: "0 B",
    lastBackupDate: "Never",
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmFullReset, setConfirmFullReset] = useState("");

  useEffect(() => {
    refreshSummary();
  }, []);

  const storeCounts = toolStores.map((store) => ({
    ...store,
    count: countStoredRecords(store.key),
  }));

  if (!isAllowed("backup-center")) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f3f1ec] px-4 py-8 text-slate-950">
        <section className={`${cardClass} w-full max-w-lg p-6`}>
          <p className="text-sm font-bold uppercase tracking-[0.22em] text-rose-600">
            Access denied
          </p>
          <h1 className="mt-3 text-3xl font-black text-slate-950">
            Access denied
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Your access code does not allow the backup-center tool.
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

  function refreshSummary() {
    const payload = buildBackupPayload();
    const serialized = JSON.stringify(payload);
    setSummary({
      totalRecords: countBackupRecords(payload),
      backupSize: formatBytes(new Blob([serialized]).size),
      lastBackupDate: window.localStorage.getItem(lastBackupKey) || "Never",
    });
  }

  function handleExport() {
    const payload = buildBackupPayload();
    const exportedAt = payload.exportedAt;
    const filename = `affiliate-toolkit-backup-${exportedAt.replace(/[:.]/g, "-")}.json`;
    downloadFile(filename, JSON.stringify(payload, null, 2), "application/json");
    window.localStorage.setItem(lastBackupKey, exportedAt);
    recordActivity("Backup Center");
    setMessage("Backup exported.");
    setError("");
    refreshSummary();
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setMessage("");
    setError("");

    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const payload = JSON.parse(text) as BackupPayload;

      if (!isValidBackupPayload(payload)) {
        throw new Error("Backup file format is invalid.");
      }

      Object.entries(payload.data).forEach(([key, value]) => {
        if (allStores.some((store) => store.key === key)) {
          window.localStorage.setItem(key, JSON.stringify(value));
        }
      });
      window.localStorage.setItem(lastBackupKey, new Date().toISOString());
      recordActivity("Backup Center");
      setMessage("Backup imported and restored.");
      refreshSummary();
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : "Unable to import backup.",
      );
    } finally {
      event.target.value = "";
    }
  }

  function resetToolData(key: string, label: string) {
    window.localStorage.removeItem(key);
    recordActivity("Backup Center");
    setMessage(`${label} data reset.`);
    setError("");
    refreshSummary();
  }

  function handleFullReset() {
    if (confirmFullReset !== "DELETE") {
      setError("Type DELETE to confirm full reset.");
      return;
    }

    allStores.forEach((store) => window.localStorage.removeItem(store.key));
    window.localStorage.removeItem(lastBackupKey);
    setConfirmFullReset("");
    setMessage("All local toolkit data deleted.");
    setError("");
    refreshSummary();
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            Backup Center
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Export, import, or reset local toolkit data.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Total records" value={String(summary.totalRecords)} />
          <StatCard label="Backup size" value={summary.backupSize} />
          <StatCard label="Last backup date" value={summary.lastBackupDate} />
        </section>

        {message ? (
          <p className={successNoticeClass}>{message}</p>
        ) : null}
        {error ? (
          <p className={errorNoticeClass}>{error}</p>
        ) : null}

        <section className="grid gap-4 lg:grid-cols-2">
          <article className={cardClass}>
            <h2 className="text-xl font-black text-slate-950">Export All Data</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Downloads a timestamped JSON backup containing supported
              localStorage tool data.
            </p>
            <button
              type="button"
              onClick={handleExport}
              className={`${primaryButtonClass} mt-5`}
            >
              Export JSON backup
            </button>
          </article>

          <article className={cardClass}>
            <h2 className="text-xl font-black text-slate-950">Import Backup</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Upload a valid Backup Center JSON file to restore supported
              local data keys.
            </p>
            <label className={`${secondaryButtonClass} mt-5 cursor-pointer`}>
              Upload JSON
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleImport}
                className="sr-only"
              />
            </label>
          </article>
        </section>

        <section className={cardClass}>
          <h2 className="text-xl font-black text-slate-950">Reset Tool Data</h2>
          <div className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {storeCounts.map((store) => (
              <article
                key={store.key}
                className={nestedCardClass}
              >
                <p className="font-bold text-slate-950">{store.label}</p>
                <p className="mt-1 text-sm text-slate-500">
                  Records: {store.count}
                </p>
                <button
                  type="button"
                  onClick={() => resetToolData(store.key, store.label)}
                  className={`${dangerButtonClass} mt-4`}
                >
                  Reset
                </button>
              </article>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-rose-200 bg-rose-50 p-5 shadow-lg shadow-rose-100/70">
          <h2 className="text-xl font-black text-rose-950">Full Reset</h2>
          <p className="mt-2 text-sm leading-6 text-rose-700">
            Type DELETE to remove supported tool data, pinned tools, activities,
            and backup metadata from localStorage.
          </p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <input
              value={confirmFullReset}
              onChange={(event) => setConfirmFullReset(event.target.value)}
              className={inputClass}
              placeholder="Type DELETE"
            />
            <button
              type="button"
              onClick={handleFullReset}
              className={destructiveButtonClass}
            >
              Full Reset
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

function buildBackupPayload(): BackupPayload {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    data: allStores.reduce<Record<string, unknown>>((backupData, store) => {
      backupData[store.key] = readStorageValue(store.key);
      return backupData;
    }, {}),
  };
}

function readStorageValue(key: string) {
  try {
    const storedValue = window.localStorage.getItem(key);
    return storedValue ? JSON.parse(storedValue) : [];
  } catch {
    return [];
  }
}

function countStoredRecords(key: string) {
  const value = readStorageValue(key);
  return Array.isArray(value) ? value.length : 0;
}

function countBackupRecords(payload: BackupPayload): number {
  return Object.values(payload.data).reduce<number>((total, value) => {
    return total + (Array.isArray(value) ? value.length : 0);
  }, 0);
}

function isValidBackupPayload(value: unknown): value is BackupPayload {
  if (!value || typeof value !== "object") {
    return false;
  }

  const payload = value as BackupPayload;
  return (
    payload.version === 1 &&
    typeof payload.exportedAt === "string" &&
    Boolean(payload.data) &&
    typeof payload.data === "object" &&
    allStores.some((store) => store.key in payload.data)
  );
}

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <article className={cardClass}>
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-3 break-words text-2xl font-black text-slate-950">{value}</p>
    </article>
  );
}
