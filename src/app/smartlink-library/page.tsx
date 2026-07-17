"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessGate";

type DeviceType = "any" | "wap" | "web";

type SmartlinkOffer = {
  id: string;
  offerUrl: string;
  countryCode: string;
  deviceType: DeviceType;
  active: boolean;
};

type Smartlink = {
  id: string;
  slug: string;
  name: string;
  fallbackUrl: string;
  active: boolean;
  offers: SmartlinkOffer[];
};

type OfferGroup = {
  groupKey: string;
  offerUrl: string;
  deviceType: DeviceType;
  countryCodes: string[];
};

type SmartlinksResponse =
  | { success: true; smartlinks: Smartlink[] }
  | { success: false; error: string };

type SmartlinkResponse =
  | { success: true; smartlink: Smartlink }
  | { success: false; error: string };

type SmartlinkStatusFilter = "all" | "active" | "disabled";

const publicTrackingBaseUrl = "https://go.trklane.xyz";
const pageShellClass =
  "min-h-screen bg-[#f3f1ec] px-4 py-6 text-slate-950 sm:px-6 lg:px-8";
const pageContainerClass = "mx-auto grid max-w-7xl gap-5";
const cardClass =
  "rounded-2xl border border-slate-300 bg-white p-5 shadow-lg shadow-slate-300/30";
const nestedCardClass =
  "rounded-xl border border-slate-200 bg-slate-50 p-3";
const inputClass =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100";
const secondaryButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const dangerButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 px-3 text-sm font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50";
const successNoticeClass =
  "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700";
const errorNoticeClass =
  "rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700";

export default function SmartlinkLibraryPage() {
  const { isAllowed, logout, session } = useAccess();
  const [smartlinks, setSmartlinks] = useState<Smartlink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryStatusFilter, setLibraryStatusFilter] = useState<SmartlinkStatusFilter>("all");
  const [expandedSmartlinkIds, setExpandedSmartlinkIds] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState("");
  const [togglingId, setTogglingId] = useState("");
  const canAccess = isAllowed("smartlink-creator");
  const filteredSmartlinks = useMemo(
    () =>
      smartlinks.filter((smartlink) => {
        if (libraryStatusFilter === "active" && !smartlink.active) return false;
        if (libraryStatusFilter === "disabled" && smartlink.active) return false;

        const search = librarySearch.trim().toLowerCase();
        return !search || getSmartlinkSearchText(smartlink).includes(search);
      }),
    [librarySearch, libraryStatusFilter, smartlinks],
  );

  const loadSmartlinks = useCallback(async () => {
    setIsLoading(true);
    setError("");

    try {
      const response = await fetch("/api/smartlinks", {
        cache: "no-store",
        headers: getManagementHeaders(session),
      });
      const payload = (await response.json()) as SmartlinksResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to load smartlinks." : payload.error);
      }

      setSmartlinks(payload.smartlinks);
    } catch (loadError) {
      if (isLocalSupabaseUnavailable(loadError)) {
        setSmartlinks([]);
        return;
      }

      setError(loadError instanceof Error ? loadError.message : "Unable to load smartlinks.");
    } finally {
      setIsLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (canAccess) {
      loadSmartlinks();
    }
  }, [canAccess, loadSmartlinks]);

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
            Your access code does not allow the smartlink-creator tool.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={logout} className={secondaryButtonClass}>
              Logout
            </button>
          </div>
        </section>
      </main>
    );
  }

  async function toggleActive(smartlink: Smartlink) {
    setError("");
    setMessage("");
    setTogglingId(smartlink.id);

    try {
      const response = await fetch(`/api/smartlinks/${smartlink.id}`, {
        method: "PATCH",
        headers: getManagementHeaders(session),
        body: JSON.stringify({ active: !smartlink.active }),
      });
      const payload = (await response.json()) as SmartlinkResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to update smartlink." : payload.error);
      }

      setSmartlinks((current) =>
        current.map((item) => (item.id === payload.smartlink.id ? payload.smartlink : item)),
      );
      setMessage(payload.smartlink.active ? "Smartlink activated." : "Smartlink disabled.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update smartlink.");
    } finally {
      setTogglingId("");
    }
  }

  async function deleteSmartlink(id: string) {
    if (!window.confirm("Delete this smartlink? This cannot be undone.")) {
      return;
    }

    setError("");
    setMessage("");
    setDeletingId(id);

    try {
      const response = await fetch(`/api/smartlinks/${id}`, {
        method: "DELETE",
        headers: getManagementHeaders(session),
      });
      const payload = (await response.json()) as { success: boolean; error?: string };

      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Unable to delete smartlink.");
      }

      setSmartlinks((current) => current.filter((smartlink) => smartlink.id !== id));
      setMessage("Smartlink deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete smartlink.");
    } finally {
      setDeletingId("");
    }
  }

  async function copyText(label: string, value: string) {
    await window.navigator.clipboard.writeText(value);
    setMessage(`${label} copied.`);
  }

  function toggleSmartlinkRoutes(id: string) {
    setExpandedSmartlinkIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-950">
              Smartlink Library
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Manage existing smartlinks and saved offer routes.
            </p>
          </div>
          <Link href="/smartlink-creator" className={secondaryButtonClass}>
            Create Smartlink
          </Link>
        </header>

        <section className={`${cardClass} grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_12rem_auto]`}>
          <label className="grid gap-1.5">
            <span className="text-xs font-black uppercase tracking-wide text-slate-500">Search</span>
            <input
              value={librarySearch}
              onChange={(event) => setLibrarySearch(event.target.value)}
              className={inputClass}
              placeholder="Name, slug, URL, GEO, device..."
              type="search"
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-black uppercase tracking-wide text-slate-500">Status</span>
            <select
              value={libraryStatusFilter}
              onChange={(event) => setLibraryStatusFilter(event.target.value as SmartlinkStatusFilter)}
              className={inputClass}
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </label>
          <button
            type="button"
            onClick={loadSmartlinks}
            disabled={isLoading}
            className={`${secondaryButtonClass} self-end`}
          >
            Refresh
          </button>
        </section>

        {error ? <p className={errorNoticeClass}>{error}</p> : null}
        {message ? <p className={successNoticeClass}>{message}</p> : null}

        {isLoading ? (
          <p className={`${cardClass} text-sm text-slate-400`}>Loading smartlinks...</p>
        ) : smartlinks.length ? (
          filteredSmartlinks.length ? (
            <section className="grid gap-3">
              {filteredSmartlinks.map((smartlink) => {
                const publicUrl = getPublicUrl(smartlink.slug);
                const offerGroups = groupSmartlinkOffers(smartlink.offers);
                const isExpanded = expandedSmartlinkIds.includes(smartlink.id);

                return (
                  <article
                    key={smartlink.id}
                    className="rounded-2xl border border-slate-300 bg-white p-4 shadow-md shadow-slate-300/20"
                  >
                    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto]">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-base font-black text-slate-950">
                            {smartlink.name || "Untitled smartlink"}
                          </h2>
                          <StatusBadge active={smartlink.active} />
                          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-black text-slate-600">
                            {offerGroups.length} route{offerGroups.length === 1 ? "" : "s"}
                          </span>
                        </div>
                        <div className="mt-2 grid gap-1 text-sm">
                          <p className="truncate font-black text-slate-700" title={`/r/${smartlink.slug}`}>
                            /r/{smartlink.slug}
                          </p>
                          <p className="truncate font-semibold text-emerald-700" title={publicUrl}>
                            {publicUrl}
                          </p>
                          <p className="truncate text-xs text-slate-500" title={smartlink.fallbackUrl}>
                            Fallback: {smartlink.fallbackUrl}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                        <button
                          type="button"
                          onClick={() => toggleSmartlinkRoutes(smartlink.id)}
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          {isExpanded ? "Hide routes" : "Expand routes"}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText("Smartlink", publicUrl)}
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          Copy
                        </button>
                        <a
                          href={publicUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          Test
                        </a>
                        <Link
                          href="/smartlink-creator"
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          Edit
                        </Link>
                        <button
                          type="button"
                          onClick={() => toggleActive(smartlink)}
                          disabled={togglingId === smartlink.id}
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          {togglingId === smartlink.id
                            ? "Updating..."
                            : smartlink.active
                              ? "Disable"
                              : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSmartlink(smartlink.id)}
                          disabled={deletingId === smartlink.id}
                          className={`${dangerButtonClass} min-h-9 px-3 text-xs`}
                        >
                          {deletingId === smartlink.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div className="mt-4 grid gap-2 border-t border-slate-100 pt-4">
                        {offerGroups.length ? (
                          offerGroups.map((group) => {
                            const routeDomain = getOfferDomain(group.offerUrl);

                            return (
                              <div key={group.groupKey} className={nestedCardClass}>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">
                                    {formatCountrySummary(group.countryCodes)}
                                  </span>
                                  <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-black text-slate-600">
                                    {formatDeviceType(group.deviceType)}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate text-sm font-bold text-slate-700" title={group.offerUrl}>
                                    → {routeDomain || group.offerUrl}
                                  </span>
                                </div>
                                <p className="mt-1 truncate text-xs text-slate-500" title={group.offerUrl}>
                                  {group.offerUrl}
                                </p>
                              </div>
                            );
                          })
                        ) : (
                          <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                            No offer routes saved for this smartlink.
                          </p>
                        )}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </section>
          ) : (
            <EmptyState
              title="No matching smartlinks"
              description="Try a different search term or status filter."
              action={() => {
                setLibrarySearch("");
                setLibraryStatusFilter("all");
              }}
              actionLabel="Clear filters"
            />
          )
        ) : (
          <EmptyState
            title="No smartlinks yet"
            description="Create a routing link first. Saved smartlinks will appear here."
          />
        )}
      </div>
    </main>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-1 text-[11px] font-black uppercase ${
        active
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-slate-200 bg-slate-100 text-slate-500"
      }`}
    >
      {active ? "Active" : "Disabled"}
    </span>
  );
}

function EmptyState({
  title,
  description,
  action,
  actionLabel,
}: {
  title: string;
  description: string;
  action?: () => void;
  actionLabel?: string;
}) {
  return (
    <div className={`${cardClass} p-6 text-center`}>
      <p className="text-lg font-black text-slate-950">{title}</p>
      <p className="mt-2 text-sm text-slate-500">{description}</p>
      {action && actionLabel ? (
        <button type="button" onClick={action} className={`${secondaryButtonClass} mt-4`}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

function groupSmartlinkOffers(offers: SmartlinkOffer[]): OfferGroup[] {
  const groups = offers.reduce<Record<string, OfferGroup>>((lookup, offer) => {
    const countryCode = normalizeCountryCode(offer.countryCode);
    const groupKey = `${offer.offerUrl}::${offer.deviceType}`;

    if (!lookup[groupKey]) {
      lookup[groupKey] = {
        groupKey,
        offerUrl: offer.offerUrl,
        deviceType: offer.deviceType,
        countryCodes: [],
      };
    }

    if (countryCode && !lookup[groupKey].countryCodes.includes(countryCode)) {
      lookup[groupKey].countryCodes.push(countryCode);
    }

    return lookup;
  }, {});

  return Object.values(groups).map((group) => ({
    ...group,
    countryCodes: group.countryCodes.sort(),
  }));
}

function getSmartlinkSearchText(smartlink: Smartlink) {
  return [
    smartlink.name,
    smartlink.slug,
    smartlink.fallbackUrl,
    smartlink.active ? "active" : "disabled",
    ...smartlink.offers.flatMap((offer) => [
      offer.offerUrl,
      offer.countryCode,
      normalizeCountryCode(offer.countryCode),
      offer.deviceType,
      formatDeviceType(offer.deviceType),
    ]),
  ]
    .join(" ")
    .toLowerCase();
}

function formatCountrySummary(countryCodes: string[]) {
  return countryCodes.includes("ALL") || !countryCodes.length
    ? "All Countries"
    : countryCodes.join(", ");
}

function normalizeCountryCode(value: string) {
  const countryCode = value.trim().toUpperCase();
  return countryCode === "GB" ? "UK" : countryCode;
}

function formatDeviceType(deviceType: DeviceType) {
  if (deviceType === "wap") return "WAP";
  if (deviceType === "web") return "Web";
  return "Any";
}

function getOfferDomain(value: string) {
  try {
    return new URL(value.trim()).hostname;
  } catch {
    return "";
  }
}

function getPublicUrl(slug: string) {
  if (publicTrackingBaseUrl) {
    return `${publicTrackingBaseUrl}/r/${slug}`;
  }

  if (typeof window === "undefined") {
    return `/r/${slug}`;
  }

  return `${window.location.origin}/r/${slug}`;
}

function getManagementHeaders(session: {
  role: "owner" | "member";
  ownerToken?: string;
  accessCodeId?: string;
  supabaseSessionId?: string;
}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (session.role === "owner" && session.ownerToken) {
    headers.Authorization = `Bearer ${session.ownerToken}`;
  }

  if (session.role === "member") {
    if (session.accessCodeId) {
      headers["x-access-code-id"] = session.accessCodeId;
    }

    if (session.supabaseSessionId) {
      headers["x-member-session-id"] = session.supabaseSessionId;
    }
  }

  return headers;
}

function isLocalSupabaseUnavailable(error: unknown) {
  return (
    process.env.NODE_ENV !== "production" &&
    error instanceof Error &&
    error.message.toLowerCase().includes("supabase") &&
    error.message.toLowerCase().includes("configured")
  );
}
