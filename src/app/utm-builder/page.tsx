"use client";

import { FormEvent, useEffect, useState } from "react";
import QRCode from "qrcode";
import { useAccess } from "@/components/AccessGate";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { recordActivity } from "@/lib/activity/localActivity";

type PresetName =
  | "Email"
  | "Newsletter"
  | "Facebook"
  | "Instagram"
  | "TikTok"
  | "Reddit"
  | "Google"
  | "Native"
  | "Push";

type HistoryItem = {
  id: string;
  date: string;
  campaignName: string;
  source: string;
  medium: string;
  url: string;
};

const presets: Record<PresetName, { source: string; medium: string }> = {
  Email: { source: "email", medium: "email" },
  Newsletter: { source: "newsletter", medium: "email" },
  Facebook: { source: "facebook", medium: "social" },
  Instagram: { source: "instagram", medium: "social" },
  TikTok: { source: "tiktok", medium: "social" },
  Reddit: { source: "reddit", medium: "social" },
  Google: { source: "google", medium: "cpc" },
  Native: { source: "native", medium: "native" },
  Push: { source: "push", medium: "push" },
};
const historyStorageKey = "utm-builder-history";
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

export default function UtmBuilderPage() {
  const { isAllowed, logout } = useAccess();
  const [baseUrl, setBaseUrl] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [campaignSource, setCampaignSource] = useState("");
  const [campaignMedium, setCampaignMedium] = useState("");
  const [campaignContent, setCampaignContent] = useState("");
  const [campaignTerm, setCampaignTerm] = useState("");
  const [bulkUrls, setBulkUrls] = useState("");
  const [finalUrl, setFinalUrl] = useState("");
  const [bulkResults, setBulkResults] = useState<string[]>([]);
  const [qrCodeUrl, setQrCodeUrl] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmClearHistoryOpen, setConfirmClearHistoryOpen] = useState(false);

  useEffect(() => {
    try {
      const storedHistory = window.localStorage.getItem(historyStorageKey);

      if (storedHistory) {
        setHistory(JSON.parse(storedHistory) as HistoryItem[]);
      }
    } catch {
      setHistory([]);
    }
  }, []);

  if (!isAllowed("utm-builder")) {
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
            Your access code does not allow the utm-builder tool.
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

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    const trimmedBaseUrl = baseUrl.trim();
    const trimmedParams = getUtmParams();

    const validationError = validateCampaignFields({
      baseUrl: trimmedBaseUrl,
      campaignName,
      campaignSource,
      campaignMedium,
    });

    if (validationError) {
      setError(validationError);
      return;
    }

    const nextFinalUrl = buildUtmUrl(trimmedBaseUrl, trimmedParams);
    const nextBulkResults = getBulkUrls().map((url) =>
      buildUtmUrl(url, trimmedParams),
    );

    setBaseUrl(trimmedBaseUrl);
    setFinalUrl(nextFinalUrl);
    setBulkResults(nextBulkResults);
    setQrCodeUrl(await QRCode.toDataURL(nextFinalUrl, { margin: 1, width: 220 }));
    saveHistory(nextFinalUrl);
    recordActivity("UTM Builder");
  }

  function applyPreset(presetName: PresetName) {
    setCampaignSource(presets[presetName].source);
    setCampaignMedium(presets[presetName].medium);
  }

  function getUtmParams() {
    return {
      utm_campaign: campaignName,
      utm_source: campaignSource,
      utm_medium: campaignMedium,
      utm_content: campaignContent,
      utm_term: campaignTerm,
    };
  }

  function getBulkUrls() {
    return bulkUrls
      .split(/\r?\n/)
      .map((url) => url.trim())
      .filter(Boolean)
      .filter(isValidHttpUrl);
  }

  function saveHistory(url: string) {
    const item: HistoryItem = {
      id: `${Date.now()}-${campaignName.trim()}`,
      date: new Date().toISOString(),
      campaignName: campaignName.trim(),
      source: campaignSource.trim(),
      medium: campaignMedium.trim(),
      url,
    };

    setHistory((currentHistory) => {
      const nextHistory = [item, ...currentHistory].slice(0, 50);
      window.localStorage.setItem(
        historyStorageKey,
        JSON.stringify(nextHistory),
      );
      return nextHistory;
    });
  }

  async function copyFinalUrl() {
    if (!finalUrl) {
      return;
    }

    await window.navigator.clipboard.writeText(finalUrl);
    setMessage("Final URL copied.");
  }

  function downloadTxt() {
    const content = [finalUrl, ...bulkResults].filter(Boolean).join("\n");

    if (!content) {
      return;
    }

    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "utm-links.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleClear() {
    setBaseUrl("");
    setCampaignName("");
    setCampaignSource("");
    setCampaignMedium("");
    setCampaignContent("");
    setCampaignTerm("");
    setBulkUrls("");
    setFinalUrl("");
    setBulkResults([]);
    setQrCodeUrl("");
    setError("");
    setMessage("");
  }

  function clearHistory() {
    setHistory([]);
    window.localStorage.removeItem(historyStorageKey);
    setConfirmClearHistoryOpen(false);
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            UTM Builder
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Build campaign URLs quickly.
          </p>
        </header>

        <section className={cardClass}>
          <form className="grid gap-5" onSubmit={handleGenerate}>
            <label className="grid gap-2">
              <span className="text-sm font-bold text-slate-950">Base URL</span>
              <input
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                className={inputClass}
                placeholder="https://example.com/"
                type="url"
              />
            </label>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
              <TextField
                label="Campaign Name"
                value={campaignName}
                onChange={setCampaignName}
              />
              <TextField
                label="Campaign Source"
                value={campaignSource}
                onChange={setCampaignSource}
              />
              <TextField
                label="Campaign Medium"
                value={campaignMedium}
                onChange={setCampaignMedium}
              />
              <TextField
                label="Campaign Content"
                value={campaignContent}
                onChange={setCampaignContent}
              />
              <TextField
                label="Campaign Term"
                value={campaignTerm}
                onChange={setCampaignTerm}
              />
            </div>

            <section>
              <h2 className="text-sm font-bold text-slate-950">Quick presets</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {(Object.keys(presets) as PresetName[]).map((presetName) => (
                  <button
                    key={presetName}
                    type="button"
                    onClick={() => applyPreset(presetName)}
                    className={secondaryButtonClass}
                  >
                    {presetName}
                  </button>
                ))}
              </div>
            </section>

            <details className={nestedCardClass}>
              <summary className="cursor-pointer text-sm font-black text-slate-950">
                Bulk Mode
              </summary>
              <label className="mt-3 grid gap-2">
                <span className="text-sm font-bold text-slate-950">
                  Bulk URLs
                </span>
                <textarea
                  value={bulkUrls}
                  onChange={(event) => setBulkUrls(event.target.value)}
                  className={`${inputClass} min-h-32 py-3`}
                  placeholder="Paste multiple URLs, one per line"
                />
              </label>
            </details>

            {error ? (
              <p className={errorNoticeClass}>{error}</p>
            ) : null}

            {message ? (
              <p className={successNoticeClass}>{message}</p>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className={primaryButtonClass}
              >
                Generate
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
        </section>

        <section className={cardClass}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-black text-slate-950">Final URL</h2>
              <p className={`${nestedCardClass} mt-3 max-h-24 overflow-y-auto break-all p-3 text-sm leading-6 text-slate-600`}>
                {finalUrl || "Generate a campaign URL to see the final link."}
              </p>
            </div>
            {qrCodeUrl ? (
              <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm shadow-slate-200/70">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrCodeUrl} alt="QR code for final URL" />
              </div>
            ) : null}
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={copyFinalUrl}
              disabled={!finalUrl}
              className={secondaryButtonClass}
            >
              Copy URL
            </button>
            <a
              href={finalUrl || "#"}
              target="_blank"
              rel="noreferrer"
              className={`${secondaryButtonClass} ${
                finalUrl ? "" : "pointer-events-none opacity-60"
              }`}
            >
              Open URL
            </a>
            <button
              type="button"
              onClick={downloadTxt}
              disabled={!finalUrl && !bulkResults.length}
              className={secondaryButtonClass}
            >
              Download TXT
            </button>
          </div>
        </section>

        <details className={`${cardClass} overflow-hidden`}>
          <summary className="cursor-pointer text-xl font-black text-slate-950">Bulk Results</summary>
          <div className="mt-5 grid gap-2">
            {bulkResults.length ? (
              bulkResults.map((url) => (
                <p
                  key={url}
                  className={`${nestedCardClass} break-all text-sm text-slate-600`}
                >
                  {url}
                </p>
              ))
            ) : (
              <p className={`${nestedCardClass} p-4 text-sm text-slate-400`}>
                Paste multiple URLs to generate UTM links for all.
              </p>
            )}
          </div>
        </details>

        <details className={`${cardClass} overflow-hidden`}>
          <summary className="cursor-pointer text-xl font-black text-slate-950">Recent URLs</summary>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="mt-1 text-sm text-slate-400">
                Last 50 generated campaigns saved in this browser.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmClearHistoryOpen(true)}
              disabled={!history.length}
              className={`${dangerButtonClass} min-h-11 px-4`}
            >
              Clear History
            </button>
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-black uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Campaign</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Medium</th>
                  <th className="px-4 py-3">URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {history.length ? (
                  history.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDate(item.date)}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-950">
                        {item.campaignName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.source}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.medium}
                      </td>
                      <td className="break-all px-4 py-3 text-slate-600">
                        {item.url}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center"
                    >
                      <div className={`${nestedCardClass} p-6`}>
                        <p className="text-lg font-black text-slate-950">
                          No UTM history yet
                        </p>
                        <p className="mt-2 text-sm text-slate-400">
                          Build a campaign URL above and it will appear here for quick reuse.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </details>
        <ConfirmDialog
          isOpen={confirmClearHistoryOpen}
          title="Clear recent URLs?"
          message="This will remove saved UTM history from this browser."
          confirmLabel="Clear history"
          onCancel={() => setConfirmClearHistoryOpen(false)}
          onConfirm={clearHistory}
        />
      </div>
    </main>
  );
}

function TextField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-bold text-slate-950">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </label>
  );
}

function validateCampaignFields({
  baseUrl,
  campaignName,
  campaignSource,
  campaignMedium,
}: {
  baseUrl: string;
  campaignName: string;
  campaignSource: string;
  campaignMedium: string;
}) {
  if (!baseUrl.trim()) {
    return "Enter a base URL.";
  }

  if (!isValidHttpUrl(baseUrl.trim())) {
    return "Base URL must start with http or https.";
  }

  if (!campaignName.trim()) {
    return "Enter a campaign name.";
  }

  if (!campaignSource.trim()) {
    return "Enter a campaign source.";
  }

  if (!campaignMedium.trim()) {
    return "Enter a campaign medium.";
  }

  return "";
}

function buildUtmUrl(baseUrl: string, params: Record<string, string>) {
  const url = new URL(baseUrl);

  Object.entries(params).forEach(([key, value]) => {
    if (value.trim()) {
      url.searchParams.set(key, value.trim());
    }
  });

  return url.toString();
}

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function formatDate(value: string) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}
