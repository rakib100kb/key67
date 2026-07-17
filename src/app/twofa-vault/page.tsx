"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessGate";
import { recordActivity } from "@/lib/activity/localActivity";

type TwofaEntry = {
  id: string;
  accountName: string;
  networkName: string;
  networkLink: string;
  loginUsername: string;
  loginPassword: string;
  active: boolean;
  hasTotpSecret: boolean;
  code: string;
  secondsRemaining: number;
  createdAt: string;
  updatedAt: string;
  error?: string;
};

type TwofaEntriesResponse =
  | { success: true; entries: TwofaEntry[] }
  | { success: false; error: string };

type TwofaEntryResponse =
  | { success: true; entry: TwofaEntry }
  | { success: false; error: string };

type EditForm = {
  accountName: string;
  networkLink: string;
  loginUsername: string;
  loginPassword: string;
  totpSecret: string;
  removeTotpSecret: boolean;
  active: boolean;
};

type NetworkEntryGroup = {
  key: string;
  networkName: string;
  networkDomain: string;
  networkUrl: string;
  activeCount: number;
  twofaCount: number;
  entries: TwofaEntry[];
};

const pageShellClass =
  "min-h-screen bg-[#f3f1ec] px-4 py-8 text-slate-950 sm:px-6 lg:px-8";
const pageContainerClass = "mx-auto grid max-w-7xl gap-6";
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
const errorNoticeClass =
  "rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700";
const successNoticeClass =
  "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700";

export default function TwofaVaultPage() {
  const { isAllowed, logout, session } = useAccess();
  const [accountName, setAccountName] = useState("");
  const [networkLink, setNetworkLink] = useState("");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [totpSecret, setTotpSecret] = useState("");
  const [active, setActive] = useState(true);
  const [entries, setEntries] = useState<TwofaEntry[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<TwofaEntry | null>(null);
  const [visiblePasswordIds, setVisiblePasswordIds] = useState<Set<string>>(new Set());
  const [collapsedNetworkGroupKeys, setCollapsedNetworkGroupKeys] = useState<Set<string>>(
    new Set(),
  );
  const canAccess = isAllowed("twofa-vault");
  const canManageVault = session.role === "owner";

  const loadEntries = useCallback(async () => {
    setError("");

    try {
      const response = await fetch("/api/twofa-vault", {
        cache: "no-store",
        headers: getManagementHeaders(session),
      });
      const payload = (await response.json()) as TwofaEntriesResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to load 2FA entries." : payload.error);
      }

      setEntries(payload.entries);
    } catch (loadError) {
      if (isLocalSupabaseUnavailable(loadError)) {
        setEntries([]);
        return;
      }

      setError(loadError instanceof Error ? loadError.message : "Unable to load 2FA entries.");
    } finally {
      setIsLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (!canAccess) {
      return;
    }

    loadEntries();
    const refreshTimer = window.setInterval(loadEntries, 5000);
    return () => window.clearInterval(refreshTimer);
  }, [canAccess, loadEntries]);

  const filteredEntries = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    if (!normalizedSearch) {
      return entries;
    }

    return entries.filter((entry) =>
      `${entry.accountName} ${entry.networkName} ${entry.networkLink} ${entry.loginUsername}`
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [entries, search]);

  const groupedEntries = useMemo(
    () => groupEntriesByNetwork(filteredEntries),
    [filteredEntries],
  );

  if (!canAccess) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 text-slate-950">
        <section className={`${cardClass} w-full max-w-lg p-6`}>
          <p className="text-sm font-bold uppercase tracking-[0.22em] text-rose-300">
            Access denied
          </p>
          <h1 className="mt-3 text-3xl font-black text-slate-950">
            Access denied
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Your access code does not allow the twofa-vault tool.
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

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setIsSaving(true);
    const resolvedNetworkName = getNetworkNameFromLink(networkLink) || accountName;

    try {
      const response = await fetch("/api/twofa-vault", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getManagementHeaders(session),
        },
        body: JSON.stringify({
          accountName,
          networkName: resolvedNetworkName,
          networkLink,
          loginUsername,
          loginPassword,
          totpSecret,
          active,
        }),
      });
      const payload = (await response.json()) as TwofaEntryResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to add 2FA entry." : payload.error);
      }

      setEntries((currentEntries) => [payload.entry, ...currentEntries]);
      setAccountName("");
      setNetworkLink("");
      setLoginUsername("");
      setLoginPassword("");
      setTotpSecret("");
      setActive(true);
      setMessage("Account entry added.");
      recordActivity("Account Vault");
    } catch (createError) {
      setError(
        isLocalSupabaseUnavailable(createError)
          ? "Account storage is unavailable in this local workspace."
          : createError instanceof Error
            ? createError.message
            : "Unable to add account.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleEntryActive(entry: TwofaEntry) {
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/twofa-vault/${entry.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getManagementHeaders(session),
        },
        body: JSON.stringify({ active: !entry.active }),
      });
      const payload = (await response.json()) as TwofaEntryResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to update 2FA entry." : payload.error);
      }

      setEntries((currentEntries) =>
        currentEntries.map((currentEntry) =>
          currentEntry.id === payload.entry.id ? payload.entry : currentEntry,
        ),
      );
      setMessage(payload.entry.active ? "2FA entry enabled." : "2FA entry disabled.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update 2FA entry.");
    }
  }

  function startEditing(entry: TwofaEntry) {
    setError("");
    setMessage("");
    setEditingId(entry.id);
    setEditForm({
      accountName: entry.accountName,
      networkLink: entry.networkLink,
      loginUsername: entry.loginUsername,
      loginPassword: entry.loginPassword,
      totpSecret: "",
      removeTotpSecret: false,
      active: entry.active,
    });
  }

  function cancelEditing() {
    setEditingId("");
    setEditForm(null);
    setIsUpdating(false);
  }

  function updateEditForm<K extends keyof EditForm>(key: K, value: EditForm[K]) {
    setEditForm((currentForm) =>
      currentForm
        ? {
            ...currentForm,
            [key]: value,
          }
        : currentForm,
    );
  }

  async function updateEntry(entry: TwofaEntry) {
    if (!editForm) {
      return;
    }

    setError("");
    setMessage("");
    setIsUpdating(true);
    const resolvedNetworkName = getNetworkNameFromLink(editForm.networkLink) || editForm.accountName;
    const body: Record<string, unknown> = {
      accountName: editForm.accountName,
      networkName: resolvedNetworkName,
      networkLink: editForm.networkLink,
      loginUsername: editForm.loginUsername,
      loginPassword: editForm.loginPassword,
      active: editForm.active,
    };

    if (editForm.removeTotpSecret || editForm.totpSecret.trim()) {
      body.totpSecret = editForm.removeTotpSecret ? "" : editForm.totpSecret;
    }

    try {
      const response = await fetch(`/api/twofa-vault/${entry.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getManagementHeaders(session),
        },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as TwofaEntryResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to update account." : payload.error);
      }

      setEntries((currentEntries) =>
        currentEntries.map((currentEntry) =>
          currentEntry.id === payload.entry.id ? payload.entry : currentEntry,
        ),
      );
      setMessage("Account updated.");
      cancelEditing();
      recordActivity("Account Vault");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update account.");
    } finally {
      setIsUpdating(false);
    }
  }

  async function deleteEntry(entry: TwofaEntry) {
    setError("");
    setMessage("");
    setDeletingId(entry.id);

    try {
      const response = await fetch(`/api/twofa-vault/${entry.id}`, {
        method: "DELETE",
        headers: getManagementHeaders(session),
      });
      const payload = (await response.json()) as { success: boolean; error?: string };

      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Unable to delete 2FA entry.");
      }

      setEntries((currentEntries) =>
        currentEntries.filter((currentEntry) => currentEntry.id !== entry.id),
      );
      setDeleteTarget(null);
      setMessage("2FA entry deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete 2FA entry.");
    } finally {
      setDeletingId("");
    }
  }

  async function copyCode(entry: TwofaEntry) {
    if (!entry.hasTotpSecret || entry.error || entry.code === "------") {
      return;
    }

    await window.navigator.clipboard.writeText(entry.code);
    setMessage(`Copied code for ${entry.accountName}.`);
  }

  async function copyCredential(label: string, value: string) {
    if (!value) {
      return;
    }

    await window.navigator.clipboard.writeText(value);
    setMessage(`Copied ${label}.`);
  }

  function togglePasswordVisibility(entryId: string) {
    setVisiblePasswordIds((currentIds) => {
      const nextIds = new Set(currentIds);

      if (nextIds.has(entryId)) {
        nextIds.delete(entryId);
      } else {
        nextIds.add(entryId);
      }

      return nextIds;
    });
  }

  function toggleNetworkGroup(groupKey: string) {
    setCollapsedNetworkGroupKeys((currentKeys) => {
      const nextKeys = new Set(currentKeys);

      if (nextKeys.has(groupKey)) {
        nextKeys.delete(groupKey);
      } else {
        nextKeys.add(groupKey);
      }

      return nextKeys;
    });
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            Account Vault
          </h1>
          <button
            type="button"
            onClick={loadEntries}
            className={`${secondaryButtonClass} min-h-11 px-4`}
          >
            Refresh Codes
          </button>
        </header>

        {canManageVault ? (
          <form
            onSubmit={handleCreate}
            className={`${cardClass} grid content-start gap-4`}
          >
            <h2 className="text-xl font-black text-slate-950">Add account</h2>
            <div className="grid gap-4 lg:grid-cols-2">
              <TextField
                label="Account Name"
                value={accountName}
                onChange={setAccountName}
                placeholder="Main account"
              />
              <TextField
                label="Network Link"
                value={networkLink}
                onChange={setNetworkLink}
                placeholder="https://network.example.com"
              />
              <TextField
                label="Email/Username"
                value={loginUsername}
                onChange={setLoginUsername}
                placeholder="name@example.com"
              />
              <TextField
                label="Password"
                value={loginPassword}
                onChange={setLoginPassword}
                placeholder="Account password"
                type="password"
              />
              <TextField
                label="2FA Secret"
                value={totpSecret}
                onChange={setTotpSecret}
                placeholder="Optional Base32 TOTP secret"
                type="password"
              />
              <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-950">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(event) => setActive(event.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 bg-white text-slate-500"
                />
                Active
              </label>
            </div>

            {error ? (
              <p className={errorNoticeClass}>{error}</p>
            ) : null}
            {message ? (
              <p className={successNoticeClass}>{message}</p>
            ) : null}

            <button
              type="submit"
              disabled={isSaving}
              className={`${primaryButtonClass} w-full`}
            >
              {isSaving ? "Adding..." : "Add Account"}
            </button>
          </form>
        ) : null}

        <section className="grid gap-6">
          <section className={cardClass}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-xl font-black text-slate-950">Saved entries</h2>
                <p className="mt-2 text-sm text-slate-400">
                  Codes refresh automatically every 5 seconds.
                </p>
              </div>
              <label className="grid gap-2 sm:w-72">
                <span className="text-sm font-bold text-slate-950">Search</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className={inputClass}
                  placeholder="Account, network, login"
                />
              </label>
            </div>
            {!canManageVault && error ? (
              <p className={`${errorNoticeClass} mt-5`}>{error}</p>
            ) : null}
            {!canManageVault && message ? (
              <p className={`${successNoticeClass} mt-5`}>{message}</p>
            ) : null}

            <div className="mt-5 grid gap-3">
              {isLoading ? (
                <p className={`${nestedCardClass} p-4 text-sm text-slate-400`}>
                  Loading 2FA entries...
                </p>
              ) : groupedEntries.length ? (
                groupedEntries.map((group) => {
                  const isCollapsed =
                    !search.trim() && collapsedNetworkGroupKeys.has(group.key);

                  return (
                    <article
                      key={group.key}
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md shadow-slate-200/60"
                    >
                    <div className="grid gap-3 border-b border-slate-100 bg-slate-50/70 p-3.5 transition-colors duration-200 hover:bg-emerald-50/40 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleNetworkGroup(group.key)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            toggleNetworkGroup(group.key);
                          }
                        }}
                        className="min-w-0 cursor-pointer rounded-xl text-left outline-none transition focus-visible:ring-4 focus-visible:ring-emerald-100"
                        aria-expanded={!isCollapsed}
                      >
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            className={`text-sm font-black text-slate-500 transition-transform duration-200 ${
                              isCollapsed ? "-rotate-90" : "rotate-0"
                            }`}
                            aria-hidden="true"
                          >
                            ▾
                          </span>
                          <h3 className="min-w-0 text-lg font-black text-slate-950">
                            {group.networkName}
                          </h3>
                          {group.networkUrl && group.networkDomain ? (
                            <a
                              href={group.networkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(event) => event.stopPropagation()}
                              className="min-w-0 break-all text-sm font-bold text-emerald-700 underline decoration-emerald-200 underline-offset-4 transition hover:text-emerald-900"
                            >
                              {group.networkDomain} ↗
                            </a>
                          ) : (
                            <span className="text-sm font-bold text-slate-400">
                              No network URL
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 lg:justify-end">
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-black text-emerald-700">
                          <span aria-hidden="true">●</span> {group.activeCount} Active
                        </span>
                        <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-black text-blue-700">
                          <span aria-hidden="true">🔐</span> {group.twofaCount} With 2FA
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-black text-slate-600">
                          <span aria-hidden="true">👤</span> {group.entries.length} Accounts
                        </span>
                      </div>
                    </div>

                    <div
                      className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                        isCollapsed ? "grid-rows-[0fr]" : "grid-rows-[1fr]"
                      }`}
                    >
                      <div className="min-h-0 overflow-hidden">
                      <div className="divide-y divide-slate-100">
                        <div className="hidden bg-white px-4 py-2 text-xs font-black uppercase tracking-wide text-slate-400 xl:grid xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto]">
                          <span>Account / Login</span>
                          <span>Password</span>
                          <span>2FA</span>
                          <span className="text-right">Status / Actions</span>
                        </div>
                      {group.entries.map((entry) => {
                        const isEditing = editingId === entry.id && editForm;
                        const isPasswordVisible = visiblePasswordIds.has(entry.id);

                        return (
                          <div
                            key={entry.id}
                            className="bg-white px-3.5 py-3 transition-colors duration-150 hover:bg-slate-50/70"
                          >
                            {isEditing ? (
                              <div className="grid gap-4 rounded-2xl border border-emerald-100 bg-emerald-50/30 p-4">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                  <div>
                                    <p className="text-xs font-black uppercase tracking-wide text-slate-500">
                                      Editing account
                                    </p>
                                    <h4 className="mt-1 text-lg font-black text-slate-950">
                                      {entry.accountName}
                                    </h4>
                                  </div>
                                  <label className="flex min-h-10 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-950">
                                    <input
                                      type="checkbox"
                                      checked={editForm.active}
                                      onChange={(event) =>
                                        updateEditForm("active", event.target.checked)
                                      }
                                      className="h-4 w-4 rounded border-slate-600 bg-white text-slate-500"
                                    />
                                    Active
                                  </label>
                                </div>
                                <div className="grid gap-3 md:grid-cols-2">
                                  <TextField
                                    label="Account Name"
                                    value={editForm.accountName}
                                    onChange={(value) => updateEditForm("accountName", value)}
                                    placeholder="Main account"
                                  />
                                  <TextField
                                    label="Network Link"
                                    value={editForm.networkLink}
                                    onChange={(value) => updateEditForm("networkLink", value)}
                                    placeholder="https://network.example.com"
                                  />
                                  <TextField
                                    label="Email / Username"
                                    value={editForm.loginUsername}
                                    onChange={(value) => updateEditForm("loginUsername", value)}
                                    placeholder="name@example.com"
                                  />
                                  <TextField
                                    label="Password"
                                    value={editForm.loginPassword}
                                    onChange={(value) => updateEditForm("loginPassword", value)}
                                    placeholder="Account password"
                                    type="password"
                                  />
                                  <TextField
                                    label={entry.hasTotpSecret ? "New 2FA Secret" : "2FA Secret"}
                                    value={editForm.totpSecret}
                                    onChange={(value) => updateEditForm("totpSecret", value)}
                                    placeholder={
                                      entry.hasTotpSecret
                                        ? "Leave blank to keep current secret"
                                        : "Optional Base32 TOTP secret"
                                    }
                                    type="password"
                                  />
                                  {entry.hasTotpSecret ? (
                                    <label className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-950">
                                      <input
                                        type="checkbox"
                                        checked={editForm.removeTotpSecret}
                                        onChange={(event) =>
                                          updateEditForm("removeTotpSecret", event.target.checked)
                                        }
                                        className="h-4 w-4 rounded border-slate-600 bg-white text-slate-500"
                                      />
                                      Remove 2FA from this account
                                    </label>
                                  ) : null}
                                </div>
                                <div className="flex flex-wrap gap-3">
                                  <button
                                    type="button"
                                    onClick={() => updateEntry(entry)}
                                    disabled={isUpdating}
                                    className={primaryButtonClass}
                                  >
                                    {isUpdating ? "Saving..." : "Save changes"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditing}
                                    className={secondaryButtonClass}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto] xl:items-center">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="min-w-0 break-words text-sm font-black text-slate-950">
                                      {entry.accountName}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyCredential("username", entry.loginUsername)
                                      }
                                      className={`${secondaryButtonClass} min-h-8 px-2 text-xs`}
                                    >
                                      Copy
                                    </button>
                                  </div>
                                  <p className="mt-1 min-w-0 break-all font-mono text-sm text-slate-600">
                                    {entry.loginUsername}
                                  </p>
                                </div>

                                <PasswordCredentialRow
                                  value={entry.loginPassword}
                                  isVisible={isPasswordVisible}
                                  onToggle={() => togglePasswordVisibility(entry.id)}
                                  onCopy={() => copyCredential("password", entry.loginPassword)}
                                />

                                <div className="min-w-0">
                                  {entry.hasTotpSecret ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <code className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 font-mono text-sm font-black tracking-[0.14em] text-emerald-700">
                                        {entry.code}
                                      </code>
                                      <span className="text-xs font-bold text-slate-500">
                                        {entry.secondsRemaining}s
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => copyCode(entry)}
                                        disabled={Boolean(entry.error)}
                                        className={`${secondaryButtonClass} min-h-8 px-2 text-xs`}
                                      >
                                        Copy
                                      </button>
                                    </div>
                                  ) : (
                                    <p className="text-sm font-bold text-slate-500">
                                      No 2FA
                                    </p>
                                  )}
                                  {entry.error ? (
                                    <p className="mt-2 text-xs font-semibold text-rose-600">
                                      {entry.error}
                                    </p>
                                  ) : null}
                                </div>

                                <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-xs font-black ${
                                      entry.active
                                        ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                                        : "border border-slate-200 bg-slate-100 text-slate-500"
                                    }`}
                                  >
                                    {entry.active ? "Active" : "Disabled"}
                                  </span>
                                  {canManageVault ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => startEditing(entry)}
                                        className={`${secondaryButtonClass} min-h-8 px-2 text-xs`}
                                      >
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => toggleEntryActive(entry)}
                                        className={`${secondaryButtonClass} min-h-8 px-2 text-xs`}
                                      >
                                        {entry.active ? "Disable" : "Enable"}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeleteTarget(entry)}
                                        disabled={deletingId === entry.id}
                                        className={`${dangerButtonClass} min-h-8 px-2 text-xs`}
                                      >
                                        {deletingId === entry.id ? "Deleting..." : "Delete"}
                                      </button>
                                    </>
                                  ) : null}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      </div>
                      </div>
                    </div>
                  </article>
                  );
                })
              ) : (
                <div className={`${nestedCardClass} p-6 text-center`}>
                  <p className="text-lg font-black text-slate-950">
                    No accounts saved yet
                  </p>
                  <p className="mt-2 text-sm text-slate-400">
                    Add an affiliate account to generate secure 2FA codes from this vault.
                  </p>
                </div>
              )}
            </div>
          </section>
        </section>
      </div>
      {canManageVault && deleteTarget ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/30 px-4 py-6 backdrop-blur-sm">
          <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl shadow-slate-900/20">
            <p className="text-sm font-bold uppercase tracking-[0.22em] text-rose-500">
              Confirm delete
            </p>
            <h2 className="mt-3 text-2xl font-black text-slate-950">
              Delete account?
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              This will permanently remove this vault entry. This action cannot be undone.
            </p>
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-black uppercase tracking-wide text-slate-500">
                Account
              </p>
              <p className="mt-1 break-words text-sm font-bold text-slate-950">
                {deleteTarget.accountName}
              </p>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingId === deleteTarget.id}
                className={secondaryButtonClass}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteEntry(deleteTarget)}
                disabled={deletingId === deleteTarget.id}
                className={dangerButtonClass}
              >
                {deletingId === deleteTarget.id ? "Deleting..." : "Delete account"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-bold text-slate-950">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
        placeholder={placeholder}
        type={type}
        autoComplete="off"
      />
    </label>
  );
}

function PasswordCredentialRow({
  value,
  isVisible,
  onToggle,
  onCopy,
}: {
  value: string;
  isVisible: boolean;
  onToggle: () => void;
  onCopy: () => void;
}) {
  const hasPassword = Boolean(value);

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <p className="min-w-0 break-all font-mono text-sm text-slate-700">
          {hasPassword ? (isVisible ? value : "••••••••••••") : "Not saved"}
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={onToggle}
            disabled={!hasPassword}
            className={`${secondaryButtonClass} min-h-8 px-2 text-xs`}
            aria-label={isVisible ? "Hide password" : "Show password"}
          >
            {isVisible ? "🙈 Hide" : "👁 Show"}
          </button>
          <button
            type="button"
            onClick={onCopy}
            disabled={!hasPassword}
            className={`${secondaryButtonClass} min-h-8 px-2 text-xs`}
          >
            Copy
          </button>
        </div>
      </div>
    </div>
  );
}

function groupEntriesByNetwork(entries: TwofaEntry[]) {
  const groups = new Map<string, NetworkEntryGroup>();

  entries.forEach((entry) => {
    const networkDomain = getNetworkDomain(entry.networkLink);
    const fallbackName = entry.networkName || entry.accountName || "Network";
    const networkName = getNetworkDisplayName(entry, networkDomain);
    const key = networkDomain
      ? `domain:${networkDomain.toLowerCase()}`
      : `name:${fallbackName.trim().toLowerCase() || entry.id}`;
    const existingGroup = groups.get(key);

    if (existingGroup) {
      existingGroup.entries.push(entry);
      existingGroup.activeCount += entry.active ? 1 : 0;
      existingGroup.twofaCount += entry.hasTotpSecret ? 1 : 0;
      return;
    }

    groups.set(key, {
      key,
      networkName,
      networkDomain,
      networkUrl: normalizeNetworkUrlForOpen(entry.networkLink),
      activeCount: entry.active ? 1 : 0,
      twofaCount: entry.hasTotpSecret ? 1 : 0,
      entries: [entry],
    });
  });

  return Array.from(groups.values());
}

function getNetworkDisplayName(entry: TwofaEntry, networkDomain: string) {
  const storedNetworkName = entry.networkName.trim();

  if (
    storedNetworkName &&
    storedNetworkName.toLowerCase() !== networkDomain.toLowerCase() &&
    storedNetworkName.toLowerCase() !== `www.${networkDomain}`.toLowerCase()
  ) {
    return toTitleLabel(storedNetworkName);
  }

  if (networkDomain) {
    return toTitleLabel(networkDomain.split(".")[0] || networkDomain);
  }

  return toTitleLabel(entry.accountName || "Network");
}

function normalizeNetworkUrlForOpen(value: string) {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return "";
  }

  if (/^https?:\/\//i.test(trimmedValue)) {
    return trimmedValue;
  }

  return `https://${trimmedValue}`;
}

function getNetworkDomain(value: string) {
  const normalizedValue = normalizeNetworkUrlForOpen(value);

  if (!normalizedValue) {
    return "";
  }

  try {
    return new URL(normalizedValue).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function toTitleLabel(value: string) {
  const cleanedValue = value.trim();

  if (!cleanedValue) {
    return "Network";
  }

  return cleanedValue
    .replace(/^www\./i, "")
    .split(/[.\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getNetworkNameFromLink(value: string) {
  try {
    return new URL(value.trim()).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function getManagementHeaders(session: {
  role: "owner" | "member";
  ownerToken?: string;
  accessCodeId?: string;
  memberId?: string;
  supabaseSessionId?: string;
}): Record<string, string> {
  if (session.role === "owner" && session.ownerToken) {
    return {
      Authorization: `Bearer ${session.ownerToken}`,
    };
  }

  return {
    "x-access-code-id": session.accessCodeId || session.memberId || "",
    "x-member-session-id": session.supabaseSessionId || "",
  };
}

function isLocalSupabaseUnavailable(error: unknown) {
  return (
    process.env.NODE_ENV !== "production" &&
    error instanceof Error &&
    error.message.toLowerCase().includes("supabase") &&
    (error.message.toLowerCase().includes("configured") ||
      error.message.toLowerCase().includes("service_role"))
  );
}
