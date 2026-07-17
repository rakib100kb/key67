"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useAccess } from "@/components/AccessGate";
import { recordActivity } from "@/lib/activity/localActivity";
import {
  IsoCountry,
  isoCountries,
  isoCountryCodes,
} from "@/lib/countries/isoCountries";

type OutputFormat =
  | "userpass-hostport"
  | "hostport-userpass"
  | "http-url"
  | "socks5-url";

type HistoryItem = {
  id: string;
  date: string;
  country: string;
  quantity: number;
  format: OutputFormat;
};

type ApprovedBatchSummary = {
  requestedApproved: number;
  approvedCount: number;
  countries: string[];
  approvalMode: "mobile-only";
  durationMs: number;
  rejectionReasons: Record<string, number>;
};

type ApprovedProxy = {
  proxy: string;
  country?: string;
  providerCountryCode?: string;
  port?: number;
  ip?: string;
  detectedCountry?: string;
  region?: string;
  city?: string;
  postal?: string;
  zip?: string;
  riskScore?: number;
  qualityScore?: number;
  mobileProbability?: number;
  provider?: string;
  ipType?: string;
  asn?: string;
  checkedAt?: string;
};

type ApprovedBatchResponse = {
  success: boolean;
  approvedProxies: ApprovedProxy[];
  rejectedCount: number;
  checkedCount: number;
  exhaustedPorts: boolean;
  errors: string[];
  summary: ApprovedBatchSummary;
};

const historyStorageKey = "proxy-generator-history";
const maxApprovedQuantity = 50;
const maxSelectedCountries = 20;
const formatLabels: Record<OutputFormat, string> = {
  "userpass-hostport": "username:password@host:port",
  "hostport-userpass": "host:port:username:password",
  "http-url": "http://username:password@host:port",
  "socks5-url": "socks5://username:password@host:port",
};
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

export default function ProxyGeneratorPage() {
  const { isAllowed, logout } = useAccess();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState("US");
  const [selectedCountries, setSelectedCountries] = useState<string[]>(["US"]);
  const [countrySearch, setCountrySearch] = useState("");
  const [isCountrySelectorOpen, setIsCountrySelectorOpen] = useState(false);
  const [quantity, setQuantity] = useState(10);
  const [startPort, setStartPort] = useState(11001);
  const [endPort, setEndPort] = useState(12000);
  const [format, setFormat] = useState<OutputFormat>("userpass-hostport");
  const [generatedProxies, setGeneratedProxies] = useState<string[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [approvalSummary, setApprovalSummary] = useState<ApprovedBatchResponse | null>(null);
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

  const outputText = useMemo(
    () => generatedProxies.join("\n"),
    [generatedProxies],
  );
  const approvedProxyByLine = useMemo(() => {
    const proxyMap = new Map<string, ApprovedProxy>();

    approvalSummary?.approvedProxies.forEach((approvedProxy) => {
      proxyMap.set(approvedProxy.proxy, approvedProxy);
    });

    return proxyMap;
  }, [approvalSummary]);
  const selectedCountry = isoCountries.find((item) => item.code === country);
  const selectedCountryItems = useMemo(
    () =>
      selectedCountries
        .map((countryCode) => isoCountries.find((item) => item.code === countryCode))
        .filter((item): item is IsoCountry => Boolean(item)),
    [selectedCountries],
  );
  const filteredCountries = useMemo(() => {
    const query = countrySearch.trim().toLowerCase();

    if (!query) {
      return isoCountries;
    }

    return isoCountries.filter((item) =>
      `${item.name} ${item.code} ${item.isoCode}`.toLowerCase().includes(query),
    );
  }, [countrySearch]);
  if (!isAllowed("proxy-generator")) {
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
            Your access code does not allow the proxy-generator tool.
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

    if (isGenerating) {
      return;
    }

    setError("");
    setMessage("");
    setApprovalSummary(null);

    const validationError = validateInputs({
      username,
      password,
      countries: selectedCountries,
      quantity,
      startPort,
      endPort,
    });

    if (validationError) {
      setError(validationError);
      return;
    }

    setIsGenerating(true);
    setGeneratedProxies([]);

    try {
      const response = await fetch("/api/proxy/generate-approved", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password: password.trim(),
          countries: selectedCountries,
          quantity,
          startPort,
          endPort,
          outputFormat: format,
          approvalMode: "mobile-only",
        }),
      });
      const payload = (await response.json()) as ApprovedBatchResponse;

      if (!response.ok) {
        throw new Error(payload.errors?.[0] || "Unable to generate approved proxies.");
      }

      const approvedProxyLines = payload.approvedProxies.map((proxy) => proxy.proxy);

      setApprovalSummary(payload);
      setGeneratedProxies(approvedProxyLines);
      saveHistory({
        id: `${Date.now()}-${selectedCountries.join("-")}-${approvedProxyLines.length}`,
        date: new Date().toISOString(),
        country: selectedCountries.join(", "),
        quantity,
        format,
      });
      recordActivity("Proxy Generator");

      if (approvedProxyLines.length) {
        setMessage(`${approvedProxyLines.length} approved mobile proxies generated.`);
      } else {
        setMessage("No approved mobile proxies were found. Try again or choose another GEO.");
      }
    } catch (generateError) {
      setGeneratedProxies([]);
      setApprovalSummary(null);
      setError(formatGeneratorError(generateError));
    } finally {
      setIsGenerating(false);
    }
  }

  function handleClear() {
    setUsername("");
    setPassword("");
    setCountry("US");
    setSelectedCountries(["US"]);
    setCountrySearch("");
    setIsCountrySelectorOpen(false);
    setQuantity(10);
    setStartPort(11001);
    setEndPort(12000);
    setFormat("userpass-hostport");
    setGeneratedProxies([]);
    setApprovalSummary(null);
    setError("");
    setMessage("");
  }

  async function copyAll() {
    if (!outputText) {
      return;
    }

    await window.navigator.clipboard.writeText(outputText);
    setMessage("Generated proxies copied.");
  }

  async function copyProxy(proxy: string) {
    await window.navigator.clipboard.writeText(proxy);
    setMessage("Copied.");
  }

  function downloadTxt() {
    if (!outputText) {
      return;
    }

    downloadFile("generated-proxies.txt", outputText, "text/plain");
  }

  function downloadCsv() {
    if (!generatedProxies.length) {
      return;
    }

    const csvRows = [
      "proxy",
      ...generatedProxies.map((proxy) => `"${proxy.replace(/"/g, '""')}"`),
    ];
    downloadFile("generated-proxies.csv", csvRows.join("\n"), "text/csv");
  }

  function saveHistory(item: HistoryItem) {
    setHistory((currentHistory) => {
      const nextHistory = [item, ...currentHistory].slice(0, 30);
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

  function selectCountry(nextCountry: IsoCountry) {
    setSelectedCountries((currentCountries) => {
      if (currentCountries.includes(nextCountry.code)) {
        const nextCountries = currentCountries.filter(
          (countryCode) => countryCode !== nextCountry.code,
        );
        const fallbackCountry = nextCountries[0] || "US";
        setCountry(fallbackCountry);
        return nextCountries;
      }

      if (currentCountries.length >= maxSelectedCountries) {
        setError(`Select up to ${maxSelectedCountries} countries.`);
        return currentCountries;
      }

      setError("");
      setCountry(nextCountry.code);
      return [...currentCountries, nextCountry.code];
    });
    setCountrySearch("");
    setIsCountrySelectorOpen(false);
  }

  function removeSelectedCountry(countryCode: string) {
    setError("");
    setSelectedCountries((currentCountries) => {
      const nextCountries = currentCountries.filter((item) => item !== countryCode);
      setCountry(nextCountries[0] || "US");
      return nextCountries;
    });
  }

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            Proxy Generator
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Generate approved mobile proxies for selected GEOs.
          </p>
        </header>

          <section className={cardClass}>
          <form className="grid gap-5" onSubmit={handleGenerate}>
            <div className="grid gap-5">
              <div className="grid gap-4 lg:grid-cols-2">
                <label className="grid gap-2">
                  <span className="text-sm font-bold text-slate-950">
                    Proxy username
                  </span>
                  <input
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    className={inputClass}
                    placeholder="myuser"
                  />
                </label>

                <label className="grid gap-2">
                  <span className="text-sm font-bold text-slate-950">
                    Proxy password
                  </span>
                  <input
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={inputClass}
                    placeholder="mypass"
                    type="password"
                  />
                </label>
              </div>
              <div className="grid gap-2">
                <span className="text-sm font-bold text-slate-950">Country / GEO</span>
                {selectedCountryItems.length ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedCountryItems.map((item) => (
                      <span
                        key={item.code}
                        className="inline-flex min-h-8 items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-black text-emerald-800"
                      >
                        <span aria-hidden="true">{item.flag}</span>
                        {item.code}
                        <button
                          type="button"
                          onClick={() => removeSelectedCountry(item.code)}
                          className="rounded-full text-emerald-700 hover:text-rose-700"
                          aria-label={`Remove ${item.name}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-700">
                    Select at least one GEO.
                  </p>
                )}
                <div className="relative">
                  <input
                    value={countrySearch}
                    onChange={(event) => {
                      setCountrySearch(event.target.value);
                      setIsCountrySelectorOpen(true);
                    }}
                    onFocus={() => setIsCountrySelectorOpen(true)}
                    onBlur={() => {
                      window.setTimeout(() => setIsCountrySelectorOpen(false), 150);
                    }}
                    className={`${inputClass} w-full pr-16`}
                    placeholder={
                      selectedCountry
                        ? `${selectedCountry.flag} ${selectedCountry.name} (${selectedCountry.code})`
                        : "Search GEO or code"
                    }
                    role="combobox"
                    aria-expanded={isCountrySelectorOpen}
                    aria-controls="proxy-country-options"
                    autoComplete="off"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">
                    Search
                  </span>
                  {isCountrySelectorOpen ? (
                    <div
                      id="proxy-country-options"
                      className="absolute z-20 mt-2 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm shadow-slate-200/70"
                      role="listbox"
                    >
                      {filteredCountries.length ? (
                        filteredCountries.map((item) => (
                          <button
                            key={item.isoCode}
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => selectCountry(item)}
                            className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-slate-50 ${
                              selectedCountries.includes(item.code)
                                ? "bg-slate-50 text-emerald-700"
                                : "text-slate-700"
                            }`}
                            role="option"
                            aria-selected={selectedCountries.includes(item.code)}
                          >
                            <span className="text-xl" aria-hidden="true">
                              {item.flag}
                            </span>
                            <span className="min-w-0 flex-1 truncate">
                              {item.name}
                            </span>
                            <span className="font-bold text-slate-400">
                              ({item.code})
                            </span>
                          </button>
                        ))
                      ) : (
                        <p className="p-3 text-sm text-slate-400">
                          No countries found.
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="grid gap-2">
                  <span className="text-sm font-bold text-slate-950">Approved quantity</span>
                  <input
                    value={quantity}
                    onChange={(event) => setQuantity(Number(event.target.value))}
                    className={inputClass}
                    max={maxApprovedQuantity}
                    min={1}
                    type="number"
                  />
                </label>

                <label className="grid gap-2">
                  <span className="text-sm font-bold text-slate-950">
                    Output format
                  </span>
                  <select
                    value={format}
                    onChange={(event) => setFormat(event.target.value as OutputFormat)}
                    className={inputClass}
                  >
                    {Object.entries(formatLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {error ? (
              <p className={errorNoticeClass}>{error}</p>
            ) : null}

            {message ? (
              <p className={successNoticeClass}>{message}</p>
            ) : null}

            {isGenerating ? (
              <div className={`${nestedCardClass} flex items-center gap-3 p-4 text-sm font-bold text-slate-700`}>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-700 border-t-transparent" />
                Checking mobile proxies...
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={isGenerating}
                className={primaryButtonClass}
              >
                {isGenerating ? "Checking..." : "Generate"}
              </button>
              <button
                type="button"
                onClick={handleClear}
                disabled={isGenerating}
                className={`${secondaryButtonClass} min-h-11 px-4`}
              >
                Clear
              </button>
            </div>
          </form>
          </section>

          <section className={cardClass}>
          <div className="sticky top-3 z-10 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm shadow-slate-200/70 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-black text-slate-950">
                Approved Proxies
              </h2>
              <p className="mt-1 text-sm font-bold text-slate-400">
                Approved: {generatedProxies.length}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={copyAll}
                disabled={!generatedProxies.length}
                className={secondaryButtonClass}
              >
                Copy All
              </button>
              <button
                type="button"
                onClick={downloadTxt}
                disabled={!generatedProxies.length}
                className={secondaryButtonClass}
              >
                Download TXT
              </button>
              <button
                type="button"
                onClick={downloadCsv}
                disabled={!generatedProxies.length}
                className={secondaryButtonClass}
              >
                Download CSV
              </button>
            </div>
          </div>
          {message ? (
            <p className={`${successNoticeClass} mt-5`}>{message}</p>
          ) : null}
          {approvalSummary?.errors.length ? (
            <p className={`${errorNoticeClass} mt-5`}>
              {approvalSummary.errors.map(formatGeneratorErrorMessage).join(" ")}
            </p>
          ) : null}
          <div className="mt-5 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50">
            {generatedProxies.length ? (
              <div className="grid gap-2 p-2">
                {generatedProxies.map((proxy, index) => {
                  const proxyDetails = approvedProxyByLine.get(proxy);
                  const locationText = formatApprovedProxyLocation(proxyDetails);

                  return (
                    <article
                      key={`${proxy}-${index}`}
                      className="grid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-200/50 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
                    >
                      <button
                        type="button"
                        onClick={() => copyProxy(proxy)}
                        className="min-w-0 cursor-pointer px-3 py-2 text-left transition hover:bg-emerald-50/80 focus:bg-emerald-50 focus:outline-none focus:ring-4 focus:ring-inset focus:ring-emerald-100"
                        title="Click to copy"
                      >
                        <code className="block min-w-0 overflow-x-auto whitespace-nowrap text-sm font-semibold text-slate-800">
                        {proxy}
                        </code>
                      </button>
                      <div className="flex min-w-0 items-center border-t border-slate-100 px-3 py-2 text-sm font-semibold text-slate-500 sm:border-l sm:border-t-0">
                        <span className="truncate">
                          {locationText}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="p-5">
                <p className="text-sm font-bold text-slate-600">
                  {approvalSummary
                    ? "No approved mobile proxies were found. Try again or choose another GEO."
                    : "Approved proxies will appear here after generation."}
                </p>
              </div>
            )}
          </div>
          <details className={`${nestedCardClass} mt-5`}>
            <summary className="cursor-pointer text-sm font-bold text-slate-700">
              Bulk output
            </summary>
            <textarea
              value={outputText}
              readOnly
              className={`${inputClass} mt-3 min-h-40 w-full resize-y py-3 font-mono text-slate-950`}
              placeholder="Bulk proxy output will appear here."
            />
          </details>
          </section>

          <details className={`${cardClass} overflow-hidden`}>
            <summary className="cursor-pointer text-xl font-black text-slate-950">
              History
            </summary>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="mt-1 text-sm text-slate-400">
                Last 30 generations saved in this browser.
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
          <div className="mt-5 max-h-[480px] overflow-y-auto pr-1">
            {history.length ? (
              <div className="grid gap-2">
                {history.map((item) => (
                  <article
                    key={item.id}
                    className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">
                          {item.country || "Unknown country"}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          Requested: {item.quantity}
                        </span>
                      </div>
                      <p className="mt-2 truncate text-sm font-bold text-slate-800">
                        {formatLabels[item.format] || item.format}
                      </p>
                    </div>
                    <time className="text-xs font-semibold text-slate-500">
                      {formatDate(item.date)}
                    </time>
                  </article>
                ))}
              </div>
            ) : (
              <div className={`${nestedCardClass} p-6 text-center`}>
                <p className="text-lg font-black text-slate-950">
                  No proxy history yet
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  Approved generation summaries will appear here after your first run.
                </p>
              </div>
            )}
          </div>
          </details>
        <ConfirmDialog
          isOpen={confirmClearHistoryOpen}
          title="Clear history?"
          message="This will remove saved proxy generation history from this browser."
          confirmLabel="Clear history"
          onCancel={() => setConfirmClearHistoryOpen(false)}
          onConfirm={clearHistory}
        />
      </div>

    </main>
  );
}

function validateInputs({
  username,
  password,
  countries,
  quantity,
  startPort,
  endPort,
}: {
  username: string;
  password: string;
  countries: string[];
  quantity: number;
  startPort: number;
  endPort: number;
}) {
  if (!username.trim()) {
    return "Enter proxy username.";
  }

  if (!password.trim()) {
    return "Enter proxy password.";
  }

  if (!countries.length) {
    return "Choose at least one country.";
  }

  if (countries.length > maxSelectedCountries) {
    return `Select up to ${maxSelectedCountries} countries.`;
  }

  if (countries.some((countryCode) => !isoCountryCodes.includes(countryCode))) {
    return "Choose supported countries only.";
  }

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxApprovedQuantity) {
    return `Quantity must be between 1 and ${maxApprovedQuantity}.`;
  }

  if (
    !Number.isInteger(startPort) ||
    !Number.isInteger(endPort) ||
    startPort < 1 ||
    endPort < 1 ||
    startPort > 65535 ||
    endPort > 65535 ||
    startPort > endPort
  ) {
    return "Port range must be valid and between 1 and 65535.";
  }

  return "";
}

function formatGeneratorError(error: unknown) {
  if (error instanceof Error) {
    return formatGeneratorErrorMessage(error.message);
  }

  return "Unable to generate approved proxies. Please try again.";
}

function formatGeneratorErrorMessage(message: string) {
  if (!message.trim()) {
    return "Unable to generate approved proxies. Please try again.";
  }

  return message;
}

function formatApprovedProxyLocation(proxy?: ApprovedProxy) {
  if (!proxy) {
    return "";
  }

  const country = findApprovedProxyCountry(proxy);
  const countryLabel =
    country?.code ||
    cleanLocationPart(proxy.country) ||
    cleanLocationPart(proxy.detectedCountry);
  const locationParts = [
    countryLabel,
    cleanLocationPart(proxy.region),
    cleanLocationPart(proxy.city),
  ].filter((part, index, parts): part is string => {
    if (!part) {
      return false;
    }

    return parts.findIndex((item) => item?.toLowerCase() === part.toLowerCase()) === index;
  });
  const postal = cleanLocationPart(proxy.postal || proxy.zip);

  if (postal) {
    locationParts.push(`ZIP ${postal}`);
  }

  return locationParts.join(" · ");
}

function findApprovedProxyCountry(proxy: ApprovedProxy) {
  const values = [
    proxy.country,
    proxy.providerCountryCode,
    proxy.detectedCountry,
  ]
    .map((value) => cleanLocationPart(value)?.toUpperCase())
    .filter((value): value is string => Boolean(value));

  return isoCountries.find((country) =>
    values.some(
      (value) =>
        country.code === value ||
        country.isoCode === value ||
        country.name.toUpperCase() === value,
    ),
  );
}

function cleanLocationPart(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") {
    return "";
  }

  const text = String(value).trim();

  if (!text || /^(undefined|null|n\/a|na|unknown)$/i.test(text)) {
    return "";
  }

  return text;
}

function downloadFile(filename: string, content: string, type: string) {
  if (!content) {
    return;
  }

  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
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
