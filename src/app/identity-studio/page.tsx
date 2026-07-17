"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessGate";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { recordActivity } from "@/lib/activity/localActivity";
import {
  SyntheticProfile,
  generateSyntheticProfiles,
} from "@/lib/identity/generator";
import {
  IdentityCountryCode,
  identityNamePacks,
} from "@/lib/identity/namePacks";

const quantities = [1, 5, 10, 25, 50];
const historyStorageKey = "identity-studio-history";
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
const errorNoticeClass =
  "rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700";
const successNoticeClass =
  "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700";

type GenerationSummary = {
  count: number;
  country: IdentityCountryCode;
  quantity: number;
  durationMs: number;
};

export default function IdentityStudioPage() {
  const { isAllowed, logout } = useAccess();
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState<IdentityCountryCode>("US");
  const [quantity, setQuantity] = useState(1);
  const [profiles, setProfiles] = useState<SyntheticProfile[]>([]);
  const [history, setHistory] = useState<SyntheticProfile[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const [historyCountryFilter, setHistoryCountryFilter] = useState<IdentityCountryCode | "all">("all");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationSummary, setGenerationSummary] = useState<GenerationSummary | null>(null);
  const [copyMessage, setCopyMessage] = useState("");
  const [error, setError] = useState("");
  const [confirmClearHistoryOpen, setConfirmClearHistoryOpen] = useState(false);
  const filteredHistory = useMemo(
    () =>
      history.filter((profile) => {
        if (historyCountryFilter !== "all" && profile.country !== historyCountryFilter) {
          return false;
        }

        const search = historySearch.trim().toLowerCase();

        if (!search) {
          return true;
        }

        return getProfileSearchText(profile).includes(search);
      }),
    [history, historyCountryFilter, historySearch],
  );

  useEffect(() => {
    try {
      const storedHistory = window.localStorage.getItem(historyStorageKey);

      if (storedHistory) {
        setHistory(JSON.parse(storedHistory) as SyntheticProfile[]);
      }
    } catch {
      setHistory([]);
    }
  }, []);

  if (!isAllowed("identity-studio")) {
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
            Your access code does not allow the identity-studio tool.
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

  function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isGenerating) {
      return;
    }

    setError("");
    setCopyMessage("");
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setError("Enter an email address.");
      return;
    }

    if (!isValidEmail(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    setIsGenerating(true);

    try {
      const startedAt = performance.now();
      const nextProfiles = generateSyntheticProfiles({
        email: trimmedEmail,
        countryCode: country,
        quantity,
      });
      const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

      setEmail(trimmedEmail);
      setProfiles(nextProfiles);
      setGenerationSummary({
        count: nextProfiles.length,
        country,
        quantity,
        durationMs,
      });
      saveHistory(nextProfiles);
      recordActivity("Identity Studio");
    } finally {
      setIsGenerating(false);
    }
  }

  function handleClear() {
    setEmail("");
    setCountry("US");
    setQuantity(1);
    setProfiles([]);
    setGenerationSummary(null);
    setError("");
    setCopyMessage("");
  }

  function saveHistory(nextProfiles: SyntheticProfile[]) {
    setHistory((currentHistory) => {
      const nextHistory = [...nextProfiles, ...currentHistory].slice(0, 50);
      window.localStorage.setItem(
        historyStorageKey,
        JSON.stringify(nextHistory),
      );
      return nextHistory;
    });
  }

  function clearHistory() {
    setHistory([]);
    window.localStorage.removeItem(historyStorageKey);
    setConfirmClearHistoryOpen(false);
  }

  function deleteHistoryItem(id: string) {
    setHistory((currentHistory) => {
      const nextHistory = currentHistory.filter((profile) => profile.id !== id);
      window.localStorage.setItem(historyStorageKey, JSON.stringify(nextHistory));
      return nextHistory;
    });
    setCopyMessage("History item deleted.");
    setError("");
  }

  async function copyText(label: string, value: string) {
    try {
      await window.navigator.clipboard.writeText(value);
      setCopyMessage(label === "Copied" ? "Copied." : `${label} copied.`);
      setError("");
    } catch {
      setError("Unable to copy. Please try again.");
      setCopyMessage("");
    }
  }

  function exportCurrentProfilesCsv() {
    if (!profiles.length) {
      return;
    }

    try {
      const csv = createProfilesCsv(profiles);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `identity-profiles-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
      setCopyMessage("Exported.");
      setError("");
    } catch {
      setError("Unable to export CSV. Please try again.");
      setCopyMessage("");
    }
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            Identity Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Generate testing profiles with ready-to-copy credentials.
          </p>
        </header>

        <section className={cardClass}>
          <div className="mb-5">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-700">
              Generator
            </p>
            <h2 className="mt-1 text-xl font-black text-slate-950">
              Profile setup
            </h2>
          </div>
          <form className="grid gap-5" onSubmit={handleGenerate}>
            <div className="grid gap-4 lg:grid-cols-[2fr_1fr_1fr]">
              <label className="grid gap-2">
                <span className="text-sm font-bold text-slate-950">Email</span>
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClass}
                  placeholder="alex.smith24@example.com"
                  type="email"
                />
              </label>

              <label className="grid gap-2">
                <span className="text-sm font-bold text-slate-950">Country</span>
                <select
                  value={country}
                  onChange={(event) =>
                    setCountry(event.target.value as IdentityCountryCode)
                  }
                  className={inputClass}
                >
                  {identityNamePacks.map((pack) => (
                    <option key={pack.code} value={pack.code}>
                      {pack.code} - {pack.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-2">
                <span className="text-sm font-bold text-slate-950">Quantity</span>
                <select
                  value={quantity}
                  onChange={(event) => setQuantity(Number(event.target.value))}
                  className={inputClass}
                >
                  {quantities.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {error ? (
              <p className={errorNoticeClass}>{error}</p>
            ) : null}

            {copyMessage ? (
              <p className={successNoticeClass}>{copyMessage}</p>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={isGenerating}
                className={`${primaryButtonClass} gap-2`}
              >
                {isGenerating ? (
                  <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white motion-safe:animate-spin" />
                ) : null}
                {isGenerating ? "Generating..." : "Generate"}
              </button>
              <button
                type="button"
                onClick={handleClear}
                className={`${secondaryButtonClass} min-h-11 px-4`}
              >
                Clear
              </button>
            </div>
          </form>

          {generationSummary ? (
            <div className="mt-5 grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:grid-cols-4">
              <SummaryItem label="Generated" value={`${generationSummary.count} Profiles`} />
              <SummaryItem label="Country" value={generationSummary.country} />
              <SummaryItem label="Quantity" value={String(generationSummary.quantity)} />
              <SummaryItem label="Generation Time" value={`${generationSummary.durationMs}ms local`} />
            </div>
          ) : null}
        </section>

        <section className={cardClass}>
          <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.18em] text-slate-500">
                Results
              </p>
              <h2 className="mt-1 text-xl font-black text-slate-950">
                Generated profiles
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-black text-slate-600">
                {profiles.length} shown
              </span>
              <button
                type="button"
                onClick={() => copyText("Usernames", getProfileUsernames(profiles).join("\n"))}
                disabled={!profiles.length}
                className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
              >
                Copy all usernames
              </button>
              <button
                type="button"
                onClick={() => copyText("Passwords", getProfilePasswords(profiles).join("\n"))}
                disabled={!profiles.length}
                className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
              >
                Copy all passwords
              </button>
              <button
                type="button"
                onClick={() => copyText("Rows", createProfilesRowsText(profiles))}
                disabled={!profiles.length}
                className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
              >
                Copy all rows
              </button>
              <button
                type="button"
                onClick={exportCurrentProfilesCsv}
                disabled={!profiles.length}
                className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
              >
                Export CSV
              </button>
            </div>
          </div>

          <div className="grid gap-3">
            {profiles.length ? (
              <GeneratedProfilesTable profiles={profiles} onCopy={copyText} />
            ) : (
              <div className={`${nestedCardClass} p-6 text-center`}>
                <p className="text-lg font-black text-slate-950">
                  No profiles generated yet
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  Enter an email, choose a country, and generate profiles.
                </p>
              </div>
            )}
          </div>
        </section>

        <details className={`${cardClass} overflow-hidden`}>
          <summary className="cursor-pointer text-xl font-black text-slate-950">
            History
          </summary>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="mt-1 text-sm text-slate-400">
                Last 50 profiles saved in this browser.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-black text-slate-600">
                {filteredHistory.length} shown
              </span>
              <button
                type="button"
                onClick={() => setConfirmClearHistoryOpen(true)}
                disabled={!history.length}
                className={`${dangerButtonClass} min-h-11 px-4`}
              >
                Clear History
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem]">
            <label className="grid gap-1.5">
              <span className="text-xs font-black uppercase tracking-wide text-slate-500">
                Search history
              </span>
              <input
                value={historySearch}
                onChange={(event) => setHistorySearch(event.target.value)}
                className={inputClass}
                placeholder="Name, username, password, country..."
                type="search"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-xs font-black uppercase tracking-wide text-slate-500">
                Country
              </span>
              <select
                value={historyCountryFilter}
                onChange={(event) =>
                  setHistoryCountryFilter(event.target.value as IdentityCountryCode | "all")
                }
                className={inputClass}
              >
                <option value="all">All</option>
                {identityNamePacks.map((pack) => (
                  <option key={pack.code} value={pack.code}>
                    {pack.code}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-5 grid gap-3">
            {history.length ? (
              filteredHistory.length ? (
                filteredHistory.map((profile) => (
                  <EssentialProfileCard
                    key={profile.id}
                    profile={profile}
                    onCopy={copyText}
                    onDelete={() => deleteHistoryItem(profile.id)}
                    compact
                  />
                ))
              ) : (
                <div className={`${nestedCardClass} p-6 text-center`}>
                  <p className="text-lg font-black text-slate-950">
                    No matching history
                  </p>
                  <p className="mt-2 text-sm text-slate-400">
                    Try another search or country filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setHistorySearch("");
                      setHistoryCountryFilter("all");
                    }}
                    className={`${secondaryButtonClass} mt-4`}
                  >
                    Clear filters
                  </button>
                </div>
              )
            ) : (
              <div className={`${nestedCardClass} p-6 text-center`}>
                <p className="text-lg font-black text-slate-950">
                  No identity history yet
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  Generate an identity profile above and saved results will appear here.
                </p>
              </div>
            )}
          </div>
        </details>
        <ConfirmDialog
          isOpen={confirmClearHistoryOpen}
          title="Clear history?"
          message="This will remove saved Identity Studio history from this browser."
          confirmLabel="Clear history"
          onCancel={() => setConfirmClearHistoryOpen(false)}
          onConfirm={clearHistory}
        />
      </div>
    </main>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-emerald-200 bg-white px-3 py-2">
      <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 text-sm font-black text-slate-950">{value}</p>
    </div>
  );
}

function GeneratedProfilesTable({
  profiles,
  onCopy,
}: {
  profiles: SyntheticProfile[];
  onCopy: (label: string, value: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="hidden grid-cols-[1fr_1fr_1.4fr_1.4fr_auto] gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-black uppercase tracking-wide text-slate-500 lg:grid">
        <span>First Name</span>
        <span>Last Name</span>
        <span>Username</span>
        <span>Password</span>
        <span className="text-right">Actions</span>
      </div>
      <div className="divide-y divide-slate-100">
        {profiles.map((profile) => {
          const username = getProfileUsername(profile);
          const password = getProfilePassword(profile);
          const rowText = createProfileRowText(profile);

          return (
            <div
              key={profile.id}
              className="grid gap-3 px-4 py-3 lg:grid-cols-[1fr_1fr_1.4fr_1.4fr_auto] lg:items-center"
            >
              <GridCell label="First Name" value={profile.firstName} />
              <GridCell label="Last Name" value={profile.lastName} />
              <GridCell label="Username" value={username} />
              <GridCell label="Password" value={password} />
              <div className="flex flex-wrap gap-2 lg:justify-end">
                <button
                  type="button"
                  onClick={() => onCopy("Username", username)}
                  className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                >
                  Copy username
                </button>
                <button
                  type="button"
                  onClick={() => onCopy("Password", password)}
                  className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                >
                  Copy password
                </button>
                <button
                  type="button"
                  onClick={() => onCopy("Profile", rowText)}
                  className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                >
                  Copy row
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GridCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-black uppercase tracking-wide text-slate-400 lg:hidden">
        {label}
      </p>
      <p className="truncate text-sm font-bold text-slate-950" title={value}>
        {value || "—"}
      </p>
    </div>
  );
}

function EssentialProfileCard({
  profile,
  onCopy,
  onDelete,
  compact = false,
}: {
  profile: SyntheticProfile;
  onCopy: (label: string, value: string) => void;
  onDelete?: () => void;
  compact?: boolean;
}) {
  const username = getProfileUsername(profile);
  const password = getProfilePassword(profile);
  const essentialProfile = createProfileRowText(profile);

  return (
    <article className={`${nestedCardClass} p-4`}>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-base font-black text-slate-950">
              {profile.firstName} {profile.lastName}
            </p>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-black text-slate-500">
              {profile.country}
            </span>
          </div>
          {!compact ? (
            <p className="mt-1 text-xs text-slate-400">
              Ready for testing workflow use.
            </p>
          ) : null}
        </div>

        <CredentialBlock label="Username" value={username} />
        <CredentialBlock label="Password" value={password} />

        <div className="flex flex-wrap gap-2 xl:justify-end">
          <button
            type="button"
            onClick={() => onCopy("Username", username)}
            className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
          >
            Copy username
          </button>
          <button
            type="button"
            onClick={() => onCopy("Password", password)}
            className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
          >
            Copy password
          </button>
          <button
            type="button"
            onClick={() => onCopy("Profile", essentialProfile)}
            className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
          >
            Copy row
          </button>
          {onDelete ? (
            <button
              type="button"
              onClick={onDelete}
              className={`${dangerButtonClass} min-h-9 px-3 text-xs`}
            >
              Delete
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CredentialBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-1 truncate text-sm font-bold text-slate-950" title={value}>
        {value || "—"}
      </p>
    </div>
  );
}

function getProfileUsername(profile: SyntheticProfile) {
  return profile.usernameSuggestions[0] ?? "";
}

function getProfilePassword(profile: SyntheticProfile) {
  return profile.passwordSuggestions[0] ?? "";
}

function getProfileUsernames(profiles: SyntheticProfile[]) {
  return profiles.map(getProfileUsername).filter(Boolean);
}

function getProfilePasswords(profiles: SyntheticProfile[]) {
  return profiles.map(getProfilePassword).filter(Boolean);
}

function getProfileSearchText(profile: SyntheticProfile) {
  return [
    profile.firstName,
    profile.lastName,
    getProfileUsername(profile),
    getProfilePassword(profile),
    profile.country,
  ]
    .join(" ")
    .toLowerCase();
}

function createProfileRowText(profile: SyntheticProfile) {
  return [
    `First Name: ${profile.firstName}`,
    `Last Name: ${profile.lastName}`,
    `Username: ${getProfileUsername(profile)}`,
    `Password: ${getProfilePassword(profile)}`,
  ].join("\n");
}

function createProfilesRowsText(profiles: SyntheticProfile[]) {
  return [
    "First Name,Last Name,Username,Password",
    ...profiles.map((profile) =>
      [
        profile.firstName,
        profile.lastName,
        getProfileUsername(profile),
        getProfilePassword(profile),
      ].join(","),
    ),
  ].join("\n");
}

function createProfilesCsv(profiles: SyntheticProfile[]) {
  return [
    "firstName,lastName,username,password",
    ...profiles.map((profile) =>
      [
        profile.firstName,
        profile.lastName,
        getProfileUsername(profile),
        getProfilePassword(profile),
      ]
        .map(escapeCsvValue)
        .join(","),
    ),
  ].join("\n");
}

function escapeCsvValue(value: string) {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
