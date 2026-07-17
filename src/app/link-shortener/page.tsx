"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessGate";
import { recordActivity } from "@/lib/activity/localActivity";

type ShortLink = {
  id: string;
  slug: string;
  longUrl: string;
  title: string;
  tag: string;
  enabled: boolean;
  clickCount: number;
  createdAt: string;
  updatedAt: string;
};

type ShortLinksResponse =
  | { success: true; links: ShortLink[] }
  | { success: false; error: string };

type ShortLinkResponse =
  | { success: true; link: ShortLink }
  | { success: false; error: string };

const slugPattern = /^[a-zA-Z0-9_-]+$/;
const publicTrackingBaseUrl = "https://go.trklane.xyz";
const shortLinkBaseUrl = publicTrackingBaseUrl;
const pageShellClass =
  "min-h-screen bg-[#f3f1ec] px-4 py-6 text-slate-950 sm:px-6 lg:px-8";
const pageContainerClass = "mx-auto grid max-w-7xl gap-5";
const cardClass =
  "rounded-2xl border border-slate-300 bg-white p-5 shadow-lg shadow-slate-300/30";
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

export default function LinkShortenerPage() {
  const { isAllowed, logout, session } = useAccess();
  const [longUrl, setLongUrl] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState("");
  const [links, setLinks] = useState<ShortLink[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const canAccess = isAllowed("link-shortener");

  const loadLinks = useCallback(async () => {
    setIsLoading(true);
    setError("");

    try {
      const response = await fetch("/api/short-links", {
        cache: "no-store",
        headers: getManagementHeaders(session),
      });
      const payload = (await response.json()) as ShortLinksResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to load links." : payload.error);
      }

      setLinks(payload.links);
    } catch (loadError) {
      if (isLocalSupabaseUnavailable(loadError)) {
        setLinks([]);
        return;
      }

      setError(loadError instanceof Error ? loadError.message : "Unable to load links.");
    } finally {
      setIsLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (canAccess) {
      loadLinks();
    }
  }, [canAccess, loadLinks]);

  const filteredLinks = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    if (!normalizedSearch) {
      return links;
    }

    return links.filter((link) =>
      `${link.slug} ${link.longUrl} ${link.title} ${link.tag}`
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [links, search]);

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
            Your access code does not allow the link-shortener tool.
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

    const trimmedUrl = longUrl.trim();
    const trimmedCustomSlug = customSlug.trim().toLowerCase();

    if (!trimmedUrl) {
      setError("Enter a long URL.");
      return;
    }

    if (!isValidHttpUrl(trimmedUrl)) {
      setError("Long URL must start with http or https.");
      return;
    }

    if (trimmedCustomSlug && !slugPattern.test(trimmedCustomSlug)) {
      setError("Slug can use letters, numbers, dashes, and underscores.");
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch("/api/short-links", {
        method: "POST",
        headers: getManagementHeaders(session),
        body: JSON.stringify({
          longUrl: trimmedUrl,
          customSlug: trimmedCustomSlug,
          title,
          tag,
        }),
      });
      const payload = (await response.json()) as ShortLinkResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to create short link." : payload.error);
      }

      setLinks((currentLinks) => [payload.link, ...currentLinks]);
      setLongUrl("");
      setCustomSlug("");
      setTitle("");
      setTag("");
      setMessage(`Created ${getShortUrl(payload.link.slug)}`);
      recordActivity("Link Shortener");
    } catch (createError) {
      setError(
        isLocalSupabaseUnavailable(createError)
          ? "Link storage is unavailable in this local workspace."
          : createError instanceof Error
            ? createError.message
            : "Unable to create short link.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function toggleEnabled(link: ShortLink) {
    setError("");
    setMessage("");

    try {
      const response = await fetch(`/api/short-links/${link.id}`, {
        method: "PATCH",
        headers: getManagementHeaders(session),
        body: JSON.stringify({ enabled: !link.enabled }),
      });
      const payload = (await response.json()) as ShortLinkResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to update short link." : payload.error);
      }

      setLinks((currentLinks) =>
        currentLinks.map((currentLink) =>
          currentLink.id === payload.link.id ? payload.link : currentLink,
        ),
      );
      setMessage(payload.link.enabled ? "Short link enabled." : "Short link disabled.");
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Unable to update short link.");
    }
  }

  async function deleteLink(id: string) {
    setError("");
    setMessage("");
    setDeletingId(id);

    try {
      const response = await fetch(`/api/short-links/${id}`, {
        method: "DELETE",
        headers: getManagementHeaders(session),
      });
      const payload = (await response.json()) as { success: boolean; error?: string };

      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Unable to delete short link.");
      }

      setLinks((currentLinks) => currentLinks.filter((link) => link.id !== id));
      setMessage("Short link deleted.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete short link.");
    } finally {
      setDeletingId("");
    }
  }

  async function copyText(label: string, value: string) {
    await window.navigator.clipboard.writeText(value);
    setMessage(`${label} copied.`);
  }

  function handleClear() {
    setLongUrl("");
    setCustomSlug("");
    setTitle("");
    setTag("");
    setError("");
    setMessage("");
  }

  function getShortUrl(slug: string) {
    if (shortLinkBaseUrl) {
      return `${shortLinkBaseUrl}/s/${slug}`;
    }

    if (typeof window === "undefined") {
      return `/s/${slug}`;
    }

    return `${window.location.origin}/s/${slug}`;
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            Link Shortener
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create short tracking links with persistent redirects.
          </p>
        </header>

        <section className={cardClass}>
          <form className="grid gap-5" onSubmit={handleCreate}>
            <label className="grid gap-2">
              <span className="text-sm font-bold text-slate-950">Long URL</span>
              <input
                value={longUrl}
                onChange={(event) => setLongUrl(event.target.value)}
                className={inputClass}
                placeholder="https://example.com/landing-page"
                type="url"
              />
            </label>

            <div className="grid gap-4 md:grid-cols-3">
              <TextField
                label="Custom slug optional"
                value={customSlug}
                onChange={setCustomSlug}
                placeholder="summer-offer"
              />
              <TextField
                label="Note optional"
                value={title}
                onChange={setTitle}
                placeholder="Campaign note"
              />
              <TextField
                label="Tag optional"
                value={tag}
                onChange={setTag}
                placeholder="facebook"
              />
            </div>

            {error ? (
              <p className={errorNoticeClass}>
                {error}
              </p>
            ) : null}

            {message ? (
              <p className={successNoticeClass}>
                {message}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className={primaryButtonClass}
              >
                {isSaving ? "Creating..." : "Create short link"}
              </button>
              <button
                type="button"
                onClick={handleClear}
                className={secondaryButtonClass}
              >
                Clear
              </button>
            </div>
          </form>
        </section>

        <section className={cardClass}>
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <label className="grid flex-1 gap-2">
              <span className="text-sm font-bold text-slate-950">Search links</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className={inputClass}
                placeholder="Search by slug, URL, note, or tag"
              />
            </label>
            <p className="text-sm font-bold text-slate-400">
              Showing {filteredLinks.length} of {links.length}
            </p>
          </div>
        </section>

        <section className="grid gap-4">
          <h2 className="text-xl font-black text-slate-950">Existing short links</h2>
          {isLoading ? (
            <p className={`${cardClass} text-sm text-slate-400`}>
              Loading short links...
            </p>
          ) : filteredLinks.length ? (
            filteredLinks.map((link) => {
              const shortUrl = getShortUrl(link.slug);

              return (
                <article
                  key={link.id}
                  className={cardClass}
                >
                  <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-all text-lg font-black text-slate-950">
                          /s/{link.slug}
                        </h2>
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-black uppercase ${
                            link.enabled
                              ? "bg-emerald-300/15 text-emerald-700"
                              : "bg-slate-700 text-slate-600"
                          }`}
                        >
                          {link.enabled ? "Active" : "Disabled"}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-black text-slate-600">
                          {link.clickCount} clicks
                        </span>
                      </div>
                      <p className="mt-2 truncate text-sm font-black text-emerald-700" title={shortUrl}>
                        {shortUrl}
                      </p>
                      <p className="mt-1 truncate text-sm text-slate-600" title={link.longUrl}>
                        {link.longUrl}
                      </p>
                      <p className="mt-2 text-sm text-slate-500">
                        {link.title || "No note"} {link.tag ? `- ${link.tag}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 xl:justify-end">
                      <button
                        type="button"
                        onClick={() => copyText("Short link", shortUrl)}
                        className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                      >
                        Copy short
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText("Original URL", link.longUrl)}
                        className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                      >
                        Copy original
                      </button>
                      <a
                        href={shortUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                      >
                        Test redirect
                      </a>
                      <button
                        type="button"
                        onClick={() => toggleEnabled(link)}
                        className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                      >
                        {link.enabled ? "Disable" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteLink(link.id)}
                        disabled={deletingId === link.id}
                        className={`${dangerButtonClass} min-h-9 px-3 text-xs`}
                      >
                        {deletingId === link.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          ) : (
            <div className={`${cardClass} p-6 text-center`}>
              <p className="text-lg font-black text-slate-950">No short links yet</p>
              <p className="mt-2 text-sm text-slate-400">
                Create your first short tracking link above. It will appear here with copy and status controls.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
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
    (error.message.toLowerCase().includes("configured") ||
      error.message.toLowerCase().includes("required"))
  );
}

function TextField({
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

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
