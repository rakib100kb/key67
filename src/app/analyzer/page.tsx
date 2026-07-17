"use client";

import { FormEvent, Fragment, useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/AccessGate";
import { recordActivity } from "@/lib/activity/localActivity";
import { isoCountryCodes } from "@/lib/countries/isoCountries";

type BrowserAttempt = {
  attempt: number;
  resultStatus: "success" | "failed" | "partial";
  error?: string;
  finalRenderedUrl?: string;
  finalDomain?: string;
  offerEndpoint?: {
    finalOfferUrl?: string;
    finalDomain?: string;
  };
  finalPageDetected?: boolean;
  reason?: string;
  failureCategory?: FailureCategory | "";
  journeyTimeline?: Array<{
    event: string;
    url?: string;
    domain?: string;
    detail?: string;
  }>;
  offerConfidence?: number;
};

type FailureCategory =
  | "proxy_auth_failed"
  | "proxy_connection_failed"
  | "proxy_timeout"
  | "proxy_dns_failed"
  | "proxy_protocol_failed"
  | "browser_launch_failed"
  | "navigation_timeout"
  | "target_blocked"
  | "campaign_disabled"
  | "no_offer_detected"
  | "unknown_failed";

type GeoResult = {
  country: string;
  proxyLabel?: string;
  finalUrl: string;
  finalDomain: string;
  proxyStatus: "Disabled" | "Used" | "Missing" | "Failed";
  browserResult?: {
    attempts: BrowserAttempt[];
    debug?: {
      attemptsRequested?: number;
      attemptsRun?: number;
      attemptsFailed?: number;
    };
    error?: string;
  };
  error?: string;
  reason?: string;
  failureCategory?: FailureCategory;
  offerConfidence?: number;
  attempts?: number;
  successfulAttempts?: number;
  offerCount?: number;
  bestOffer?: {
    domain: string;
    url: string;
  } | null;
  allOfferDomains?: string[];
  allFinalUrls?: string[];
  attemptResults?: CountryAttemptResult[];
};

type CountryAttemptResult = {
  attempt: number;
  status: "success" | "failed" | "partial";
  domain: string;
  url: string;
  reason: string;
};

type AnalyzeResult = {
  success: true;
  winner: {
    offerLink: string;
    confidence: number;
    country: string;
    reason: string;
  } | null;
  finalUrl: string;
  finalDomain: string;
  results: GeoResult[];
};

type AnalyzeError = {
  success: false;
  error: string;
};

type CountryRow = {
  country: string;
  attempts: number;
  offersFound: number;
  finalDomain: string;
  finalUrl: string;
  status: "Success" | "No offer" | "Campaign disabled" | "Proxy issue" | "Timeout" | "Blocked" | "Failed";
  message: string;
  allOfferDomains: string[];
  allFinalUrls: string[];
  attemptResults: CountryAttemptResult[];
  journeyAttempts: BrowserAttempt[];
};

type ScanHistoryItem = {
  id: string;
  name: string;
  timestamp: string;
  smartlink: string;
  countries: string[];
  attempts: number;
  durationMs: number;
  bestOffer: {
    country: string;
    domain: string;
    url: string;
  } | null;
  offerDomains: string[];
  finalUrls: string[];
  offerCount: number;
  successCount: number;
  statusSummary: Record<string, number>;
  result: AnalyzeResult | null;
  countryResults: Array<{
    country: string;
    attempts: number;
    offersFound: number;
    offerDomains: string[];
    finalUrl: string;
    status: CountryRow["status"];
    stopReason: string;
  }>;
};

const pageShellClass = "min-h-screen bg-[#f3f1ec] px-4 py-6 text-slate-950 sm:px-6 lg:px-8";
const pageContainerClass = "mx-auto grid max-w-6xl gap-5";
const cardClass = "rounded-2xl border border-slate-300 bg-white p-5 shadow-lg shadow-slate-300/30";
const inputClass =
  "min-h-12 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500";
const primaryButtonClass =
  "inline-flex min-h-12 items-center justify-center rounded-2xl bg-emerald-700 px-6 text-sm font-black text-white shadow-md shadow-emerald-900/20 transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500";
const secondaryButtonClass =
  "inline-flex min-h-10 items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50";
const attemptOptions = [1, 2, 3, 5, 7, 10];
const scanHistoryStorageKey = "smartlink-analyzer-scan-history-v1";
const maxScanHistoryItems = 100;
const historyStatusOptions = [
  "All",
  "Today",
  "Last 7 days",
  "Success",
  "No offer",
  "Campaign disabled",
  "Proxy issue",
  "Timeout",
  "Blocked",
  "Failed",
] as const;

export default function AnalyzerPage() {
  const { isAllowed } = useAccess();
  const [smartlinkUrl, setSmartlinkUrl] = useState("");
  const [proxyList, setProxyList] = useState("");
  const [attempts, setAttempts] = useState(5);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [scanTimestamp, setScanTimestamp] = useState("");
  const [error, setError] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [copiedLabel, setCopiedLabel] = useState("");
  const [expandedJourneys, setExpandedJourneys] = useState<Set<string>>(
    () => new Set(),
  );
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<(typeof historyStatusOptions)[number]>("All");
  const [openHistoryId, setOpenHistoryId] = useState("");
  const [renamingHistoryId, setRenamingHistoryId] = useState("");
  const [historyNameDraft, setHistoryNameDraft] = useState("");
  const [historyPanelOpen, setHistoryPanelOpen] = useState(false);
  const [compareHistoryIds, setCompareHistoryIds] = useState<string[]>([]);
  const [actionNotice, setActionNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const proxySummary = useMemo(() => getProxySummary(proxyList), [proxyList]);
  const countryRows = useMemo(() => getCountryRows(result), [result]);
  const bestResult = useMemo(
    () => countryRows.find((row) => row.finalUrl) ?? null,
    [countryRows],
  );
  const filteredHistory = useMemo(() => {
    if (!historyPanelOpen) return [];

    const query = historySearch.trim().toLowerCase();

    return scanHistory.filter((item) => {
      const itemTime = new Date(item.timestamp).getTime();
      const ageMs = Date.now() - itemTime;
      const matchesFilter =
        historyFilter === "All" ||
        (historyFilter === "Today" && isTimestampToday(item.timestamp)) ||
        (historyFilter === "Last 7 days" && ageMs >= 0 && ageMs <= 7 * 24 * 60 * 60 * 1000) ||
        item.countryResults.some((row) => row.status === historyFilter);
      const matchesSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        (item.smartlink || "").toLowerCase().includes(query) ||
        item.countries.some((country) => country.toLowerCase().includes(query)) ||
        item.offerDomains.some((domain) => domain.toLowerCase().includes(query)) ||
        Object.keys(item.statusSummary).some((status) => status.toLowerCase().includes(query)) ||
        item.bestOffer?.url.toLowerCase().includes(query);

      return matchesFilter && matchesSearch;
    });
  }, [historyFilter, historyPanelOpen, historySearch, scanHistory]);
  const comparedScans = useMemo(
    () => compareHistoryIds
      .map((id) => scanHistory.find((item) => item.id === id))
      .filter((item): item is ScanHistoryItem => Boolean(item)),
    [compareHistoryIds, scanHistory],
  );
  const scanComparison = useMemo(
    () => comparedScans.length === 2
      ? compareScanHistory(comparedScans[0], comparedScans[1])
      : null,
    [comparedScans],
  );

  useEffect(() => {
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(scanHistoryStorageKey) || "[]",
      ) as unknown;

      setScanHistory(normalizeStoredHistory(saved));
    } catch {
      setScanHistory([]);
      setActionNotice({
        type: "error",
        message: "Saved scan history could not be loaded and was safely ignored.",
      });
    }
  }, []);

  async function handleScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isScanning) return;

    setError("");
    setActionNotice(null);
    setResult(null);
    setScanTimestamp("");

    if (!smartlinkUrl.trim()) {
      setError("Enter a smartlink URL.");
      return;
    }

    setIsScanning(true);
    const scanStartedAt = Date.now();

    try {
      const countryAttempts = Object.fromEntries(
        proxySummary.countries.map((country) => [country, attempts]),
      );
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          smartlinkUrl: smartlinkUrl.trim(),
          proxyMode: proxyList.trim() ? "vault" : "disabled",
          countryProxyVault: proxyList,
          countries: proxySummary.countries.filter((country) => country !== "AUTO"),
          testMode: "Browser Render",
          attempts,
          countryAttempts,
          delayBetweenAttempts: 2,
          waitAfterPageLoad: 3,
          ctaClickDelay: 1,
          missingProxyBehavior: "direct",
          includeDetails: true,
        }),
      });
      const payload = await parseJsonResponse<AnalyzeResult | AnalyzeError>(
        response,
        "Analyzer API",
      );

      if (!response.ok || !payload.success) {
        throw new Error(!payload.success ? payload.error : "Analyzer request failed.");
      }

      const completedAt = new Date().toISOString();
      const completedRows = getCountryRows(payload);

      setResult(payload);
      setScanTimestamp(completedAt);
      saveScanHistoryItem(
        createScanHistoryItem({
          rows: completedRows,
          timestamp: completedAt,
          smartlink: smartlinkUrl.trim(),
          durationMs: Date.now() - scanStartedAt,
          result: payload,
        }),
      );
      recordActivity("Smartlink Analyzer");
    } catch (scanError) {
      setError(getFriendlyError(scanError));
    } finally {
      setIsScanning(false);
    }
  }

  async function copyText(label: string, value: string) {
    if (!value) {
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      setCopiedLabel(label);
      setActionNotice({ type: "success", message: "Copied to clipboard." });
      window.setTimeout(() => setCopiedLabel(""), 1600);
    } catch {
      setActionNotice({ type: "error", message: "Copy failed. Please try again." });
    }
  }

  function toggleJourney(key: string) {
    setExpandedJourneys((current) => {
      const next = new Set(current);

      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }

      return next;
    });
  }

  function exportCountry(row: CountryRow, format: "json" | "csv") {
    try {
      const timestamp = scanTimestamp || new Date().toISOString();
      const payload = createCountryExport(row, timestamp);
      const filename = `smartlink-scan-${row.country.toLowerCase()}-${formatTimestampForFilename(timestamp)}.${format}`;
      const exported = downloadTextFile(
        filename,
        format === "json" ? JSON.stringify(payload, null, 2) : createScanCsv([payload]),
        format === "json" ? "application/json" : "text/csv",
      );
      setActionNotice(exported
        ? { type: "success", message: `${row.country} export downloaded.` }
        : { type: "error", message: "Export failed. Please try again." });
    } catch {
      setActionNotice({ type: "error", message: "Export failed. Please try again." });
    }
  }

  function exportEntireScan(format: "json" | "csv") {
    try {
      const timestamp = scanTimestamp || new Date().toISOString();
      const countries = countryRows.map((row) => createCountryExport(row, timestamp));
      const filename = `smartlink-scan-${formatTimestampForFilename(timestamp)}.${format}`;
      const exported = downloadTextFile(
        filename,
        format === "json"
          ? JSON.stringify({ timestamp, countries }, null, 2)
          : createScanCsv(countries),
        format === "json" ? "application/json" : "text/csv",
      );
      setActionNotice(exported
        ? { type: "success", message: "Scan export downloaded." }
        : { type: "error", message: "Export failed. Please try again." });
    } catch {
      setActionNotice({ type: "error", message: "Export failed. Please try again." });
    }
  }

  function saveScanHistoryItem(item: ScanHistoryItem) {
    setScanHistory((current) => {
      const next = [item, ...current].slice(0, maxScanHistoryItems);
      return commitHistory(next);
    });
  }

  function commitHistory(next: ScanHistoryItem[]) {
    const persisted = persistScanHistory(next);

    if (next.length && !persisted.length) {
      window.setTimeout(() => setActionNotice({
        type: "error",
        message: "Browser storage is full. Scan history could not be saved.",
      }), 0);
    } else if (persisted.length < next.length) {
      window.setTimeout(() => setActionNotice({
        type: "error",
        message: "Browser storage was full, so the oldest history entries were removed.",
      }), 0);
    }

    return persisted;
  }

  function deleteHistoryItem(id: string) {
    setScanHistory((current) => {
      const next = current.filter((item) => item.id !== id);
      return commitHistory(next);
    });
    setOpenHistoryId((current) => (current === id ? "" : current));
    setCompareHistoryIds((current) => current.filter((itemId) => itemId !== id));
    setActionNotice({ type: "success", message: "History entry deleted." });
  }

  function saveHistoryName(id: string) {
    const name = historyNameDraft.trim();

    if (!name) {
      setActionNotice({ type: "error", message: "Enter a name for this scan." });
      return;
    }

    setScanHistory((current) => {
      const next = current.map((item) => (item.id === id ? { ...item, name } : item));
      return commitHistory(next);
    });
    setRenamingHistoryId("");
    setHistoryNameDraft("");
    setActionNotice({ type: "success", message: "Scan renamed." });
  }

  function clearHistory() {
    setScanHistory([]);
    commitHistory([]);
    setOpenHistoryId("");
    setCompareHistoryIds([]);
    setActionNotice({ type: "success", message: "Scan history cleared." });
  }

  function exportHistoryItem(item: ScanHistoryItem) {
    try {
      const exported = downloadTextFile(
        `smartlink-history-${formatTimestampForFilename(item.timestamp)}.json`,
        JSON.stringify(item, null, 2),
        "application/json",
      );
      setActionNotice(exported
        ? { type: "success", message: "History export downloaded." }
        : { type: "error", message: "History export failed." });
    } catch {
      setActionNotice({ type: "error", message: "History export failed." });
    }
  }

  function exportAllHistory() {
    try {
      const exportedAt = new Date().toISOString();
      const exported = downloadTextFile(
        `smartlink-history-${formatTimestampForFilename(exportedAt)}.json`,
        JSON.stringify({ exportedAt, scans: scanHistory }, null, 2),
        "application/json",
      );
      setActionNotice(exported
        ? { type: "success", message: "History export downloaded." }
        : { type: "error", message: "History export failed." });
    } catch {
      setActionNotice({ type: "error", message: "History export failed." });
    }
  }

  function restoreHistoryItem(item: ScanHistoryItem) {
    if (!isAnalyzeResult(item.result)) {
      setActionNotice({ type: "error", message: "This saved scan cannot be restored." });
      return;
    }

    setResult(item.result);
    setScanTimestamp(item.timestamp);
    setSmartlinkUrl(item.smartlink || "");
    setOpenHistoryId(item.id);
    setActionNotice({ type: "success", message: "Saved scan restored." });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function toggleHistoryComparison(id: string) {
    setCompareHistoryIds((current) => {
      if (current.includes(id)) return current.filter((itemId) => itemId !== id);
      return [...current.slice(-1), id];
    });
  }

  if (!isAllowed) {
    return null;
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-950">
              Smartlink Analyzer
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Scan smartlinks by GEO and review final offer results.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHistoryPanelOpen((open) => !open)}
            disabled={isScanning}
            aria-expanded={historyPanelOpen}
            aria-controls="scan-history-panel"
            className={`${secondaryButtonClass} min-h-10 px-3 text-xs`}
          >
            History ({scanHistory.length})
          </button>
        </header>

        <section className={cardClass}>
          <form className="grid gap-5" onSubmit={handleScan} aria-busy={isScanning}>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_12rem]">
              <label className="grid gap-2">
                <span className="text-sm font-black text-slate-800">Smartlink URL</span>
                <input
                  value={smartlinkUrl}
                  onChange={(event) => setSmartlinkUrl(event.target.value)}
                  className={inputClass}
                  placeholder="https://example.com/smartlink"
                  inputMode="url"
                  disabled={isScanning}
                />
              </label>

              <label className="grid gap-2">
                <span className="text-sm font-black text-slate-800">Attempts</span>
                <select
                  value={attempts}
                  onChange={(event) => setAttempts(Number(event.target.value))}
                  className={inputClass}
                  disabled={isScanning}
                >
                  {attemptOptions.map((option) => (
                    <option key={option} value={option}>
                      {option} per country/proxy
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="grid gap-2">
              <span className="text-sm font-black text-slate-800">Proxy List</span>
              <textarea
                value={proxyList}
                onChange={(event) => setProxyList(event.target.value)}
                className={`${inputClass} min-h-44 resize-y leading-6`}
                placeholder={`Paste one proxy per line\ncountry=US http://user:pass@host:port\nglobal.rotgb.711proxy.com:10000:USER:PASS\nuser__cr.us:pass@gw.dataimpulse.com:11138`}
                autoComplete="off"
                spellCheck={false}
                disabled={isScanning}
              />
              <span className="text-xs font-medium text-slate-500">
                Supported: http, https, socks5, host:port, host:port:user:pass, user:pass@host:port, and country labels.
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-sm font-black text-slate-900">Detected countries</p>
                <p className="mt-1 text-sm text-slate-500">
                  {proxySummary.validCount
                    ? `${proxySummary.validCount} proxy line${proxySummary.validCount === 1 ? "" : "s"} ready`
                    : "No proxies detected. Scan will run direct."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {proxySummary.countries.length ? (
                  proxySummary.countries.map((country) => (
                    <span
                      key={country}
                      className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-700"
                    >
                      {country}
                    </span>
                  ))
                ) : (
                  <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-black text-slate-500">
                    Direct
                  </span>
                )}
              </div>
            </div>

            {error ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
                {error}
              </div>
            ) : null}

            <button type="submit" disabled={isScanning} className={primaryButtonClass}>
              {isScanning ? "Scanning offers in the background..." : "Start Scan"}
            </button>
          </form>
        </section>

        {actionNotice ? (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-2xl border px-4 py-3 text-sm font-bold ${
              actionNotice.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {actionNotice.message}
          </div>
        ) : null}

        {isScanning ? (
          <section className={cardClass} role="status" aria-live="polite">
            <div className="flex items-center gap-4">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700" aria-hidden="true" />
              <div>
                <h2 className="text-lg font-black text-slate-950">
                  Scanning offers in the background...
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  This can take a little time when proxies are slow.
                </p>
              </div>
            </div>
          </section>
        ) : null}

        {result ? (
          <section className="grid gap-4">
            <div className={cardClass}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-bold uppercase tracking-[0.18em] text-slate-400">
                    Best Result
                  </p>
                  <h2 className="mt-2 text-2xl font-black text-slate-950">
                    {bestResult?.finalDomain || "No final offer found."}
                  </h2>
                  <p className="mt-2 max-w-3xl truncate text-sm text-slate-600" title={bestResult?.finalUrl || ""}>
                    {bestResult?.finalUrl || "No final offer found."}
                  </p>
                  {bestResult ? (
                    <p className="mt-2 text-sm font-bold text-slate-500">
                      {bestResult.country} · {bestResult.status}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => copyText("best", bestResult?.finalUrl || "")}
                  disabled={!bestResult?.finalUrl}
                  className={secondaryButtonClass}
                >
                  {copiedLabel === "best" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>

            <div className={cardClass}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-black text-slate-950">Results</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Final destinations found across the scan.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setHistoryPanelOpen((open) => !open)}
                    disabled={isScanning}
                    aria-expanded={historyPanelOpen}
                    aria-controls="scan-history-panel"
                    className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                  >
                    History
                  </button>
                  <button
                    type="button"
                    onClick={() => exportEntireScan("json")}
                    className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                  >
                    Export Scan JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => exportEntireScan("csv")}
                    className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                  >
                    Export Scan CSV
                  </button>
                </div>
              </div>

              <div className="max-w-full overflow-x-auto rounded-2xl border border-slate-300">
                <table className="w-full min-w-[920px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-black uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Country</th>
                      <th className="px-4 py-3">Attempts</th>
                      <th className="px-4 py-3">Offers Found</th>
                      <th className="px-4 py-3">Offer Domains</th>
                      <th className="px-4 py-3">Final URL</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Copy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {countryRows.length ? (
                      countryRows.map((row, rowIndex) => {
                        const journeyKey = `${row.country}-${rowIndex}`;
                        const journeyExpanded = expandedJourneys.has(journeyKey);

                        return (
                        <Fragment key={journeyKey}>
                        <tr>
                          <td className="px-4 py-3 font-black text-slate-950">
                            <span className="block">{row.country}</span>
                            <button
                              type="button"
                              onClick={() => toggleJourney(journeyKey)}
                              className="mt-1 text-xs font-bold text-emerald-700 hover:text-emerald-900"
                              aria-expanded={journeyExpanded}
                            >
                              {journeyExpanded ? "▼ Hide Journey" : "▶ View Journey"}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-slate-700">{row.attempts}</td>
                          <td className="px-4 py-3 text-slate-700">{row.offersFound}</td>
                          <td className="max-w-64 px-4 py-3 font-bold text-slate-700">
                            {row.allOfferDomains.length ? (
                              <div className="min-w-0">
                                <p className="truncate" title={row.allOfferDomains.join(", ")}>
                                  {row.allOfferDomains.slice(0, 5).join(", ")}
                                </p>
                                {row.allOfferDomains.length > 5 ? (
                                  <span className="ml-1 text-xs font-bold text-slate-500">
                                    +{row.allOfferDomains.length - 5} more
                                  </span>
                                ) : null}
                                <details className="mt-1 text-xs font-medium text-slate-500">
                                  <summary className="w-fit cursor-pointer select-none font-bold text-emerald-700">
                                    Show attempts
                                  </summary>
                                  <div className="mt-2 grid gap-1.5">
                                    {row.attemptResults.map((attempt) => (
                                      <p key={attempt.attempt}>
                                        Attempt {attempt.attempt}: {attempt.domain || formatAttemptStatus(attempt.status)}
                                      </p>
                                    ))}
                                  </div>
                                </details>
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="w-[34%] min-w-80 max-w-[32rem] px-4 py-3 text-slate-600">
                            <span className="block truncate" title={row.finalUrl || undefined}>
                              {row.finalUrl || "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={getStatusClass(row.status)}>
                              {row.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-nowrap gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => copyText(row.country, row.finalUrl)}
                                disabled={!row.finalUrl}
                                className={`${secondaryButtonClass} min-h-7 rounded-xl px-2.5 text-xs`}
                              >
                                {copiedLabel === row.country ? "Copied" : "Copy"}
                              </button>
                              {row.allOfferDomains.length ? (
                                <button
                                  type="button"
                                  onClick={() => copyText(`${row.country}-domains`, row.allOfferDomains.join("\n"))}
                                  className={`${secondaryButtonClass} min-h-7 rounded-xl px-2.5 text-xs`}
                                >
                                  {copiedLabel === `${row.country}-domains` ? "Copied" : "Copy Domains"}
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                        {journeyExpanded ? (
                          <tr>
                            <td colSpan={7} className="bg-slate-50 px-4 py-4">
                              <JourneyTimelineViewer
                                attempts={row.journeyAttempts}
                                onExportJson={() => exportCountry(row, "json")}
                                onExportCsv={() => exportCountry(row, "csv")}
                              />
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                          No final offer found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        ) : null}

        {historyPanelOpen ? (
        <section id="scan-history-panel" className={cardClass}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-black text-slate-950">Scan History</h2>
              <p className="mt-1 text-sm text-slate-500">
                Saved in this browser only. Newest scans appear first.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportAllHistory}
                disabled={!scanHistory.length}
                className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
              >
                Export all
              </button>
              <button
                type="button"
                onClick={clearHistory}
                disabled={!scanHistory.length}
                className={`${secondaryButtonClass} min-h-9 px-3 text-xs text-rose-700`}
              >
                Clear history
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
            <input
              value={historySearch}
              onChange={(event) => setHistorySearch(event.target.value)}
              className={inputClass}
              placeholder="Search name, country, domain, or URL"
              aria-label="Search scan history"
            />
            <select
              value={historyFilter}
              onChange={(event) => setHistoryFilter(event.target.value as (typeof historyStatusOptions)[number])}
              className={inputClass}
              aria-label="Filter scan history"
            >
              {historyStatusOptions.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </div>

          {scanComparison ? (
            <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-black text-blue-950">Scan comparison</h3>
                <button type="button" onClick={() => setCompareHistoryIds([])} className="text-xs font-bold text-blue-700 hover:text-blue-900">
                  Clear comparison
                </button>
              </div>
              <p className="mt-1 text-xs text-blue-700">
                {comparedScans[0].name} → {comparedScans[1].name}
              </p>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <ComparisonList title="New domains" values={scanComparison.newDomains} />
                <ComparisonList title="Removed domains" values={scanComparison.removedDomains} />
                <ComparisonList title="Changed country status" values={scanComparison.changedStatuses} />
                <ComparisonList title="Best offer" values={[scanComparison.bestOfferChange]} />
              </div>
            </div>
          ) : compareHistoryIds.length === 1 ? (
            <p className="mt-3 text-xs font-semibold text-slate-500">Select one more scan to compare.</p>
          ) : null}

          <div className="mt-5 grid gap-3">
            {filteredHistory.length ? (
              filteredHistory.map((item) => {
                const isOpen = openHistoryId === item.id;
                const isRenaming = renamingHistoryId === item.id;

                return (
                  <article key={item.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <div className="flex max-w-lg gap-2">
                            <input
                              value={historyNameDraft}
                              onChange={(event) => setHistoryNameDraft(event.target.value)}
                              className={`${inputClass} min-h-9 flex-1 py-1.5`}
                              aria-label="History name"
                            />
                            <button type="button" onClick={() => saveHistoryName(item.id)} className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}>
                              Save
                            </button>
                          </div>
                        ) : (
                          <h3 className="truncate font-black text-slate-950">{item.name}</h3>
                        )}
                        <p className="mt-1 text-xs font-semibold text-slate-500">
                          {formatHistoryTimestamp(item.timestamp)} · {item.countries.join(", ") || "Direct"} · {item.attempts} attempts · {formatDuration(item.durationMs)}
                        </p>
                        <p className="mt-1 truncate text-xs text-slate-500" title={item.smartlink}>
                          {item.smartlink || "Smartlink unavailable"}
                        </p>
                        <p className="mt-2 truncate text-sm text-slate-600" title={item.offerDomains.join(", ")}>
                          {item.offerCount ?? item.offerDomains.length} offers · {item.successCount ?? 0} successful countries · {item.offerDomains.length ? item.offerDomains.join(", ") : "No offer domains"}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => restoreHistoryItem(item)} disabled={isScanning || !item.result} className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`} title={!item.result ? "Legacy summary cannot restore the full result." : undefined}>
                          Open
                        </button>
                        <button type="button" onClick={() => setOpenHistoryId(isOpen ? "" : item.id)} className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`}>
                          {isOpen ? "Hide" : "Details"}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleHistoryComparison(item.id)}
                          className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs ${compareHistoryIds.includes(item.id) ? "border-blue-300 bg-blue-50 text-blue-700" : ""}`}
                        >
                          {compareHistoryIds.includes(item.id) ? "Selected" : "Compare"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingHistoryId(item.id);
                            setHistoryNameDraft(item.name);
                          }}
                          className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`}
                        >
                          Rename
                        </button>
                        <button type="button" onClick={() => exportHistoryItem(item)} className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`}>
                          Export
                        </button>
                        <button type="button" onClick={() => deleteHistoryItem(item.id)} className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs text-rose-700`}>
                          Delete
                        </button>
                      </div>
                    </div>

                    {isOpen ? (
                      <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4">
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(item.statusSummary).map(([status, count]) => (
                            <span key={status} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-bold text-slate-600">
                              {status}: {count}
                            </span>
                          ))}
                        </div>
                        {item.bestOffer ? (
                          <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm">
                            <span className="font-black text-emerald-800">Best offer: </span>
                            <span className="text-emerald-700">{item.bestOffer.domain} ({item.bestOffer.country})</span>
                          </div>
                        ) : null}
                        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                          <table className="w-full min-w-[720px] text-left text-xs">
                            <thead className="bg-slate-50 font-black uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="px-3 py-2">Country</th>
                                <th className="px-3 py-2">Attempts</th>
                                <th className="px-3 py-2">Domains</th>
                                <th className="px-3 py-2">Status</th>
                                <th className="px-3 py-2">Stop reason</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {item.countryResults.map((row) => (
                                <tr key={row.country}>
                                  <td className="px-3 py-2 font-black text-slate-800">{row.country}</td>
                                  <td className="px-3 py-2 text-slate-600">{row.attempts}</td>
                                  <td className="max-w-56 px-3 py-2 text-slate-600"><span className="block truncate">{row.offerDomains.join(", ") || "—"}</span></td>
                                  <td className="px-3 py-2"><span className={getStatusClass(row.status)}>{row.status}</span></td>
                                  <td className="max-w-64 px-3 py-2 text-slate-500"><span className="block truncate" title={row.stopReason}>{row.stopReason || "—"}</span></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
                <p className="font-black text-slate-800">No scan history yet</p>
                <p className="mt-1 text-sm text-slate-500">Completed scans will appear here automatically.</p>
              </div>
            )}
          </div>
        </section>
        ) : null}
      </div>
    </main>
  );
}

function JourneyTimelineViewer({
  attempts,
  onExportJson,
  onExportCsv,
}: {
  attempts: BrowserAttempt[];
  onExportJson: () => void;
  onExportCsv: () => void;
}) {
  if (!attempts.length) {
    return (
      <div className="grid gap-3">
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onExportJson} className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`}>
            Export JSON
          </button>
          <button type="button" onClick={onExportCsv} className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`}>
            Export CSV
          </button>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-5 text-sm text-slate-500">
          No journey details are available for this scan.
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onExportJson}
          className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`}
        >
          Export JSON
        </button>
        <button
          type="button"
          onClick={onExportCsv}
          className={`${secondaryButtonClass} min-h-8 rounded-xl px-3 text-xs`}
        >
          Export CSV
        </button>
      </div>
      {attempts.map((attempt) => {
        const events = attempt.journeyTimeline ?? [];
        const attemptStatus = getJourneyAttemptStatus(attempt);
        const finalDomain =
          attempt.offerEndpoint?.finalDomain || attempt.finalDomain || "—";

        return (
          <section
            key={attempt.attempt}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-200/60"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-black text-slate-950">Attempt {attempt.attempt}</h3>
              <span className={getAttemptStatusClass(attempt.resultStatus)}>
                {attemptStatus}
              </span>
            </div>

            {events.length ? (
              <ol className="mt-4 grid max-h-[34rem] gap-2 overflow-y-auto border-l-2 border-slate-200 pl-4 pr-2">
                {events.map((event, eventIndex) => {
                  const tone = getTimelineEventTone(event.event);

                  return (
                    <li key={`${event.event}-${eventIndex}`} className="relative min-w-0">
                      <span
                        className={`absolute -left-[1.35rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${tone.dot}`}
                      />
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className={`text-sm font-bold ${tone.text}`}>
                          {formatTimelineEvent(event.event)}
                        </span>
                        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                          Step {eventIndex + 1}
                        </span>
                      </div>
                      {event.domain ? (
                        <p className="mt-0.5 truncate text-xs font-semibold text-slate-600" title={event.domain}>
                          {event.domain}
                        </p>
                      ) : null}
                      {event.url ? (
                        <p className="truncate text-xs text-slate-500" title={event.url}>
                          {event.url}
                        </p>
                      ) : null}
                      {event.detail ? (
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-500" title={event.detail}>
                          {event.detail}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-slate-500">No timeline events recorded.</p>
            )}

            <dl className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
              <JourneySummaryItem label="Final status" value={attemptStatus} />
              <JourneySummaryItem label="Stop reason" value={attempt.reason || attempt.error || "—"} />
              <JourneySummaryItem label="Offer detected" value={attempt.finalPageDetected ? "Yes" : "No"} />
              <JourneySummaryItem label="Final domain" value={finalDomain} />
              <JourneySummaryItem label="Offer confidence" value={`${attempt.offerConfidence ?? 0}%`} />
            </dl>
          </section>
        );
      })}
    </div>
  );
}

function JourneySummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-bold uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-1 truncate font-semibold text-slate-700" title={value}>{value}</dd>
    </div>
  );
}

function ComparisonList({ title, values }: { title: string; values: string[] }) {
  const visibleValues = values.filter(Boolean);

  return (
    <div className="rounded-xl border border-blue-100 bg-white p-3">
      <p className="text-xs font-black uppercase tracking-wide text-blue-500">{title}</p>
      {visibleValues.length ? (
        <ul className="mt-2 grid gap-1 text-sm font-semibold text-slate-700">
          {visibleValues.map((value) => <li key={value} className="break-words">{value}</li>)}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-400">No changes</p>
      )}
    </div>
  );
}

function formatTimelineEvent(event: string) {
  return event
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getTimelineEventTone(event: string) {
  if (/offer_detected|lead_form|success|popup_closed|recovery_success|movement_verified|member_area_detected/.test(event)) {
    return { dot: "bg-emerald-500", text: "text-emerald-700" };
  }

  if (/failed|failure|timeout|blocked|crash|context_closed|error/.test(event)) {
    return { dot: "bg-rose-500", text: "text-rose-700" };
  }

  if (/warning|rejected|no_change|exhausted|limit|challenge/.test(event)) {
    return { dot: "bg-amber-500", text: "text-amber-700" };
  }

  if (/navigation|redirect|cta|popup|continuation|url_changed|journey/.test(event)) {
    return { dot: "bg-blue-500", text: "text-blue-700" };
  }

  return { dot: "bg-slate-400", text: "text-slate-700" };
}

function getAttemptStatusClass(status: BrowserAttempt["resultStatus"]) {
  const base = "rounded-full px-2.5 py-1 text-xs font-black";

  if (status === "success") {
    return `${base} bg-emerald-50 text-emerald-700`;
  }

  if (status === "failed") {
    return `${base} bg-rose-50 text-rose-700`;
  }

  return `${base} bg-amber-50 text-amber-700`;
}

function getJourneyAttemptStatus(attempt: BrowserAttempt) {
  if (attempt.resultStatus === "success") return "Success";
  if (attempt.failureCategory === "campaign_disabled") return "Campaign disabled";
  if (attempt.failureCategory === "navigation_timeout" || attempt.failureCategory === "proxy_timeout") return "Timeout";
  if (attempt.failureCategory?.startsWith("proxy_")) return "Proxy issue";
  if (attempt.failureCategory === "target_blocked") return "Blocked";
  if (attempt.resultStatus === "failed") return "Failed";
  return "No offer";
}

function createCountryExport(row: CountryRow, timestamp: string) {
  return {
    timestamp,
    country: row.country,
    status: row.status,
    attempts: row.attempts,
    offerCount: row.offersFound,
    offerDomains: [...row.allOfferDomains],
    finalUrl: row.finalUrl,
    stopReason: row.status === "Success" ? "Offer detected." : row.message,
    attemptResults: row.journeyAttempts.map((attempt) => ({
      attempt: attempt.attempt,
      status: getJourneyAttemptStatus(attempt),
      resultStatus: attempt.resultStatus,
      domain: attempt.offerEndpoint?.finalDomain || attempt.finalDomain || "",
      finalUrl: attempt.offerEndpoint?.finalOfferUrl || attempt.finalRenderedUrl || "",
      stopReason: attempt.reason || attempt.error || "",
      offerConfidence: attempt.offerConfidence ?? 0,
      offerDetected: Boolean(attempt.finalPageDetected),
      timeline: (attempt.journeyTimeline ?? []).map((event, index) => ({
        order: index + 1,
        event: event.event,
        domain: event.domain || "",
        url: event.url || "",
        detail: event.detail || "",
      })),
    })),
  };
}

type CountryExport = ReturnType<typeof createCountryExport>;

function createScanCsv(countries: CountryExport[]) {
  const headers = [
    "Timestamp",
    "Country",
    "Country Status",
    "Offer Domains",
    "Final URL",
    "Attempt",
    "Attempt Status",
    "Attempt Domain",
    "Attempt URL",
    "Stop Reason",
    "Offer Confidence",
    "Timeline",
  ];
  const rows = countries.flatMap((country) => {
    const attempts = country.attemptResults.length
      ? country.attemptResults
      : [{
          attempt: "",
          status: country.status,
          resultStatus: "",
          domain: "",
          finalUrl: "",
          stopReason: country.stopReason,
          offerConfidence: 0,
          offerDetected: false,
          timeline: [],
        }];

    return attempts.map((attempt) => [
      country.timestamp,
      country.country,
      country.status,
      country.offerDomains.join("\n"),
      country.finalUrl,
      attempt.attempt,
      attempt.status,
      attempt.domain,
      attempt.finalUrl,
      attempt.stopReason,
      attempt.offerConfidence,
      attempt.timeline
        .map((event) => `${event.order}. ${event.event}${event.domain ? ` [${event.domain}]` : ""}${event.url ? ` ${event.url}` : ""}${event.detail ? ` — ${event.detail}` : ""}`)
        .join(" | "),
    ]);
  });

  return [headers, ...rows]
    .map((row) => row.map((value) => escapeCsvValue(String(value))).join(","))
    .join("\r\n");
}

function escapeCsvValue(value: string) {
  const safeValue = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}

function formatTimestampForFilename(timestamp: string) {
  return timestamp.replace(/[:.]/g, "-");
}

function downloadTextFile(filename: string, content: string, contentType: string) {
  try {
    const safeContent = contentType === "text/csv" ? `\uFEFF${content}` : content;
    const blob = new Blob([safeContent], { type: `${contentType};charset=utf-8` });
    const downloadUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = downloadUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    return true;
  } catch {
    return false;
  }
}

function createScanHistoryItem({
  rows,
  timestamp,
  smartlink,
  durationMs,
  result,
}: {
  rows: CountryRow[];
  timestamp: string;
  smartlink: string;
  durationMs: number;
  result: AnalyzeResult;
}): ScanHistoryItem {
  const bestRow = rows.find((row) => row.finalUrl);
  const statusSummary = Object.fromEntries(
    historyStatusOptions
      .filter((status) => status !== "All")
      .map((status) => [status, rows.filter((row) => row.status === status).length])
      .filter(([, count]) => Number(count) > 0),
  );
  const countries = rows.map((row) => row.country);
  const offerDomains = Array.from(new Set(rows.flatMap((row) => row.allOfferDomains)));

  return {
    id: crypto.randomUUID(),
    name: `Scan · ${countries.join(", ") || "Direct"}`,
    timestamp,
    smartlink,
    countries,
    attempts: rows.reduce((total, row) => total + row.attempts, 0),
    durationMs,
    bestOffer: bestRow
      ? {
          country: bestRow.country,
          domain: bestRow.finalDomain,
          url: bestRow.finalUrl,
        }
      : null,
    offerDomains,
    finalUrls: Array.from(new Set(rows.flatMap((row) => row.allFinalUrls))),
    offerCount: offerDomains.length,
    successCount: rows.filter((row) => row.status === "Success").length,
    statusSummary,
    result,
    countryResults: rows.map((row) => ({
      country: row.country,
      attempts: row.attempts,
      offersFound: row.offersFound,
      offerDomains: [...row.allOfferDomains],
      finalUrl: row.finalUrl,
      status: row.status,
      stopReason: row.status === "Success" ? "Offer detected." : row.message,
    })),
  };
}

function normalizeStoredHistory(value: unknown): ScanHistoryItem[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter(isRecord)
    .map((item) => {
      const countryResults = Array.isArray(item.countryResults)
        ? item.countryResults.filter(isRecord).map((row) => ({
            country: typeof row.country === "string" ? row.country : "AUTO",
            attempts: toSafeNumber(row.attempts),
            offersFound: toSafeNumber(row.offersFound),
            offerDomains: toStringArray(row.offerDomains),
            finalUrl: typeof row.finalUrl === "string" ? row.finalUrl : "",
            status: isCountryStatus(row.status) ? row.status : "Failed",
            stopReason: typeof row.stopReason === "string" ? row.stopReason : "",
          }))
        : [];
      const timestamp = typeof item.timestamp === "string" ? item.timestamp : new Date(0).toISOString();
      const offerDomains = toStringArray(item.offerDomains);

      return {
        id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
        name: typeof item.name === "string" && item.name ? item.name : "Saved scan",
        timestamp,
        smartlink: typeof item.smartlink === "string" ? item.smartlink : "",
        countries: toStringArray(item.countries),
        attempts: toSafeNumber(item.attempts),
        durationMs: toSafeNumber(item.durationMs),
        bestOffer: isRecord(item.bestOffer) && typeof item.bestOffer.url === "string"
          ? {
              country: typeof item.bestOffer.country === "string" ? item.bestOffer.country : "",
              domain: typeof item.bestOffer.domain === "string" ? item.bestOffer.domain : "",
              url: item.bestOffer.url,
            }
          : null,
        offerDomains,
        finalUrls: toStringArray(item.finalUrls),
        offerCount: toSafeNumber(item.offerCount) || offerDomains.length,
        successCount: toSafeNumber(item.successCount),
        statusSummary: isRecord(item.statusSummary)
          ? Object.fromEntries(Object.entries(item.statusSummary).map(([key, count]) => [key, toSafeNumber(count)]))
          : {},
        result: isAnalyzeResult(item.result) ? item.result : null,
        countryResults,
      };
    })
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, maxScanHistoryItems);
}

function isAnalyzeResult(value: unknown): value is AnalyzeResult {
  return isRecord(value) && value.success === true && Array.isArray(value.results);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function toSafeNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function isCountryStatus(value: unknown): value is CountryRow["status"] {
  return ["Success", "No offer", "Campaign disabled", "Proxy issue", "Timeout", "Blocked", "Failed"].includes(String(value));
}

function persistScanHistory(history: ScanHistoryItem[]) {
  let next = history.slice(0, maxScanHistoryItems);

  while (next.length) {
    try {
      window.localStorage.setItem(scanHistoryStorageKey, JSON.stringify(next));
      return next;
    } catch {
      next = next.slice(0, -1);
    }
  }

  try {
    window.localStorage.removeItem(scanHistoryStorageKey);
  } catch {
    // History persistence must never interrupt an Analyzer scan.
  }

  return [];
}

function formatHistoryTimestamp(timestamp: string) {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? timestamp : date.toLocaleString();
}

function formatDuration(durationMs = 0) {
  if (!durationMs) return "Duration unavailable";
  if (durationMs < 1000) return `${durationMs} ms`;
  return `${Math.round(durationMs / 1000)} sec`;
}

function isTimestampToday(timestamp: string) {
  const date = new Date(timestamp);
  const today = new Date();

  return (
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  );
}

function compareScanHistory(older: ScanHistoryItem, newer: ScanHistoryItem) {
  const olderDomains = new Set(older.offerDomains);
  const newerDomains = new Set(newer.offerDomains);
  const olderStatuses = new Map(older.countryResults.map((row) => [row.country, row.status]));
  const newerStatuses = new Map(newer.countryResults.map((row) => [row.country, row.status]));
  const countries = Array.from(new Set([
    ...older.countryResults.map((row) => row.country),
    ...newer.countryResults.map((row) => row.country),
  ]));
  const oldBest = older.bestOffer?.domain || "None";
  const newBest = newer.bestOffer?.domain || "None";

  return {
    newDomains: Array.from(newerDomains).filter((domain) => !olderDomains.has(domain)),
    removedDomains: Array.from(olderDomains).filter((domain) => !newerDomains.has(domain)),
    changedStatuses: countries
      .filter((country) => olderStatuses.get(country) !== newerStatuses.get(country))
      .map((country) => `${country}: ${olderStatuses.get(country) || "Missing"} → ${newerStatuses.get(country) || "Missing"}`),
    bestOfferChange: oldBest === newBest ? `Unchanged: ${newBest}` : `${oldBest} → ${newBest}`,
  };
}

async function parseJsonResponse<T>(response: Response, fallbackLabel: string): Promise<T> {
  const text = await response.text();
  const cleanBody = text.trim();

  if (!cleanBody) {
    logNonJsonAnalyzerResponse(response, cleanBody);
    throw createAnalyzerResponseError(response, fallbackLabel, cleanBody);
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    logNonJsonAnalyzerResponse(response, cleanBody);
    throw createAnalyzerResponseError(response, fallbackLabel, cleanBody);
  }
}

function createAnalyzerResponseError(response: Response, fallbackLabel: string, body: string) {
  if ([502, 503, 504].includes(response.status)) {
    return new Error("analyzer_upstream_unavailable");
  }

  if (response.status === 404 && body.toLowerCase().includes("not found")) {
    return new Error("analyzer_api_unavailable_on_domain");
  }

  return new Error(
    body
      ? `${fallbackLabel} returned a non-JSON response: ${body}`
      : `${fallbackLabel} returned an empty response with status ${response.status}.`,
  );
}

function logNonJsonAnalyzerResponse(response: Response, body: string) {
  const contentType = response.headers.get("content-type") || "";

  console.warn("[Smartlink Analyzer] Non-JSON API response", {
    status: response.status,
    statusText: response.statusText,
    contentType,
    bodyPreview: body.slice(0, 300),
    requestPath: getSafeResponsePath(response.url),
  });
}

function getSafeResponsePath(value: string) {
  try {
    const url = new URL(value);

    return url.pathname || "/api/analyze";
  } catch {
    return "/api/analyze";
  }
}

function getProxySummary(value: string) {
  const countries = new Set<string>();
  let validCount = 0;

  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .forEach((line) => {
      validCount += 1;
      countries.add(detectCountryFromProxyLine(line) || "AUTO");
    });

  return {
    validCount,
    countries: Array.from(countries),
  };
}

function detectCountryFromProxyLine(line: string) {
  const normalizedLine = line.toUpperCase();
  const patterns = [
    /(?:^|[^A-Z])__CR[._-]([A-Z]{2})(?:[^A-Z]|$)/,
    /(?:^|[^A-Z])CR[._-]?([A-Z]{2})(?:[^A-Z]|$)/,
    /(?:^|[^A-Z])(?:COUNTRY|REGION)\s*[:=]\s*([A-Z]{2})(?:[^A-Z]|$)/,
    /(?:^|[^A-Z])(?:ZONE[-_A-Z0-9]*[-_])?REGION[-_]([A-Z]{2})(?:[^A-Z]|$)/,
    /^\s*([A-Z]{2})\s*[=:]/,
    /^\s*([A-Z]{2})\s+/,
    /\s+([A-Z]{2})\s*$/,
    /ROT([A-Z]{2})(?:[^A-Z]|$)/,
  ];

  for (const pattern of patterns) {
    const country = normalizeCountryCode(normalizedLine.match(pattern)?.[1] ?? "");

    if (country && isoCountryCodes.includes(country)) {
      return country;
    }
  }

  return "";
}

function normalizeCountryCode(value: string) {
  const country = value.trim().toUpperCase();
  return country === "GB" ? "UK" : country;
}

function getCountryRows(result: AnalyzeResult | null): CountryRow[] {
  if (!result) {
    return [];
  }

  return result.results.map((geoResult) => {
    const attempts = geoResult.browserResult?.attempts ?? [];
    const detectedOffers = attempts.filter((attempt) => {
      const finalUrl =
        attempt.offerEndpoint?.finalOfferUrl ||
        attempt.finalRenderedUrl ||
        "";

      return Boolean(attempt.finalPageDetected && finalUrl);
    });
    const bestAttempt = detectedOffers[0];
    const finalUrl =
      bestAttempt?.offerEndpoint?.finalOfferUrl ||
      bestAttempt?.finalRenderedUrl ||
      "";
    const finalDomain =
      bestAttempt?.offerEndpoint?.finalDomain ||
      bestAttempt?.finalDomain ||
      "";
    const attemptsRun =
      attempts.length ||
      geoResult.browserResult?.debug?.attemptsRun ||
      geoResult.browserResult?.debug?.attemptsRequested ||
      1;
    const message = getRowMessage(geoResult, attempts);
    const status = getSimpleStatus(geoResult, attempts, Boolean(finalUrl));
    const successfulAttempts = attempts.filter(
      (attempt) => attempt.resultStatus === "success",
    );
    const fallbackAttemptResults = attempts.map((attempt) => ({
      attempt: attempt.attempt,
      status: attempt.resultStatus,
      domain:
        attempt.resultStatus === "success"
          ? attempt.offerEndpoint?.finalDomain || attempt.finalDomain || ""
          : "",
      url:
        attempt.resultStatus === "success"
          ? attempt.offerEndpoint?.finalOfferUrl || attempt.finalRenderedUrl || ""
          : "",
      reason: attempt.reason || attempt.error || "",
    }));
    const attemptResults = geoResult.attemptResults ?? fallbackAttemptResults;
    const allOfferDomains = geoResult.allOfferDomains ?? Array.from(
      new Set(successfulAttempts.map(
        (attempt) => attempt.offerEndpoint?.finalDomain || attempt.finalDomain || "",
      ).filter(Boolean)),
    );
    const allFinalUrls = geoResult.allFinalUrls ?? Array.from(
      new Set(successfulAttempts.map(
        (attempt) => attempt.offerEndpoint?.finalOfferUrl || attempt.finalRenderedUrl || "",
      ).filter(Boolean)),
    );

    return {
      country: geoResult.country || "AUTO",
      attempts: attemptsRun,
      offersFound: geoResult.offerCount ?? allOfferDomains.length,
      finalDomain,
      finalUrl,
      status,
      message,
      allOfferDomains,
      allFinalUrls,
      attemptResults,
      journeyAttempts: attempts,
    };
  });
}

function formatAttemptStatus(status: CountryAttemptResult["status"]) {
  if (status === "success") {
    return "Success";
  }

  if (status === "partial") {
    return "No offer";
  }

  return "Failed";
}

function getRowMessage(geoResult: GeoResult, attempts: BrowserAttempt[]) {
  const failureCategory =
    geoResult.failureCategory ||
    attempts.find((attempt) => attempt.failureCategory)?.failureCategory ||
    "";

  if (failureCategory) {
    return getFailureCategoryMessage(failureCategory);
  }

  const errorText =
    geoResult.reason ||
    geoResult.error ||
    geoResult.browserResult?.error ||
    attempts.find((attempt) => attempt.reason)?.reason ||
    attempts.find((attempt) => attempt.error)?.error ||
    "";

  if (errorText.toLowerCase().includes("proxy")) {
    return "A proxy could not connect. Check the proxy and try again.";
  }

  if (errorText) {
    return getFriendlyError(new Error(errorText));
  }

  return "No final offer found.";
}

function getSimpleStatus(
  geoResult: GeoResult,
  attempts: BrowserAttempt[],
  hasFinalUrl: boolean,
): CountryRow["status"] {
  if (hasFinalUrl) {
    return "Success";
  }

  const failureCategory =
    geoResult.failureCategory ||
    attempts.find((attempt) => attempt.failureCategory)?.failureCategory ||
    "";

  if (
    failureCategory === "proxy_auth_failed" ||
    failureCategory === "proxy_connection_failed" ||
    failureCategory === "proxy_dns_failed" ||
    failureCategory === "proxy_protocol_failed"
  ) {
    return "Proxy issue";
  }

  if (failureCategory === "proxy_timeout" || failureCategory === "navigation_timeout") {
    return "Timeout";
  }

  if (failureCategory === "campaign_disabled") {
    return "Campaign disabled";
  }

  if (failureCategory === "target_blocked") {
    return "Blocked";
  }

  if (failureCategory === "no_offer_detected") {
    return "No offer";
  }

  return attempts.some((attempt) => attempt.resultStatus === "failed") ||
    geoResult.proxyStatus === "Failed"
    ? "Failed"
    : "No offer";
}

function getFailureCategoryMessage(category: FailureCategory | "") {
  if (category === "proxy_auth_failed") return "Proxy authentication failed.";
  if (category === "proxy_connection_failed") return "A proxy could not connect. Check the proxy and try again.";
  if (category === "proxy_timeout") return "The proxy timed out.";
  if (category === "proxy_dns_failed") return "Proxy DNS lookup failed.";
  if (category === "proxy_protocol_failed") return "Proxy protocol failed.";
  if (category === "browser_launch_failed") return "Browser launch failed.";
  if (category === "navigation_timeout") return "Navigation timed out.";
  if (category === "target_blocked") return "Target page blocked the scan.";
  if (category === "campaign_disabled") return "Campaign disabled.";
  if (category === "no_offer_detected") return "No final offer found.";
  return "Scan failed.";
}

function getFriendlyError(error: unknown) {
  const message = error instanceof Error ? error.message : "The scan could not be completed.";
  const normalizedMessage = message.toLowerCase();

  if (normalizedMessage.includes("analyzer_upstream_unavailable")) {
    return "Analyzer timed out or the scan service was unavailable. Please try again with fewer proxies or attempts.";
  }

  if (normalizedMessage.includes("analyzer_api_unavailable_on_domain")) {
    return "Analyzer API is not available on this domain. Please open the main app domain and try again.";
  }

  if (normalizedMessage.includes("non-json") || normalizedMessage.includes("upstream error")) {
    return "The scan service did not respond correctly. Please try again.";
  }

  if (normalizedMessage.includes("timeout") || normalizedMessage.includes("timed out")) {
    return "The scan took too long. Check the proxy and try again.";
  }

  if (normalizedMessage.includes("proxy")) {
    return "A proxy could not connect. Check the proxy and try again.";
  }

  if (normalizedMessage.includes("url")) {
    return "Enter a valid smartlink URL and try again.";
  }

  return "The scan could not be completed. Please try again.";
}

function getStatusClass(status: CountryRow["status"]) {
  const base = "rounded-full px-2.5 py-1 text-xs font-black";

  if (status === "Success") {
    return `${base} bg-emerald-50 text-emerald-700`;
  }

  if (status === "No offer") {
    return `${base} bg-slate-100 text-slate-600`;
  }

  if (status === "Campaign disabled") {
    return `${base} bg-amber-50 text-amber-700`;
  }

  if (status === "Timeout" || status === "Blocked") {
    return `${base} bg-amber-50 text-amber-700`;
  }

  if (status === "Failed" || status === "Proxy issue") {
    return `${base} bg-rose-50 text-rose-700`;
  }

  return `${base} bg-slate-100 text-slate-600`;
}
