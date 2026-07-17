"use client";

import { FormEvent, type Ref, useMemo, useRef, useState } from "react";
import { useAccess } from "@/components/AccessGate";
import { recordActivity } from "@/lib/activity/localActivity";
import { isoCountries } from "@/lib/countries/isoCountries";

type DeviceType = "any" | "wap" | "web";

type OfferRow = {
  localId: string;
  offerUrl: string;
  countryCodes: string[];
  countrySearch: string;
  deviceType: DeviceType;
};

type Smartlink = {
  slug: string;
};

type SmartlinkResponse =
  | { success: true; smartlink: Smartlink }
  | { success: false; error: string };

type LastCreatedSmartlink = {
  url: string;
  fallbackUrl: string;
  offers: Array<Pick<OfferRow, "offerUrl" | "countryCodes" | "deviceType">>;
};

const slugPattern = /^[a-zA-Z0-9_-]+$/;
const countryCodeLookup = new Set(isoCountries.map((country) => country.code));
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

export default function SmartlinkCreatorPage() {
  const { isAllowed, logout, session } = useAccess();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState("");
  const [bulkOffers, setBulkOffers] = useState("");
  const [offers, setOffers] = useState<OfferRow[]>([createOfferRow()]);
  const [activeCountryRowId, setActiveCountryRowId] = useState("");
  const [activeOfferRowId, setActiveOfferRowId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [lastCreatedSmartlink, setLastCreatedSmartlink] = useState<LastCreatedSmartlink | null>(null);
  const canAccess = isAllowed("smartlink-creator");
  const completeOfferCount = useMemo(
    () => offers.filter(isOfferRowComplete).length,
    [offers],
  );
  const incompleteOfferCount = offers.length - completeOfferCount;
  const routeSummary = useMemo(
    () => {
      const completeOffers = offers.filter(isOfferRowComplete);

      return {
        matchedRoutes: completeOffers.reduce(
          (total, offer) => total + Math.max(offer.countryCodes.length, 1),
          0,
        ),
        allCountriesOffers: completeOffers.filter((offer) => !offer.countryCodes.length).length,
        countrySpecificOffers: completeOffers.filter((offer) => offer.countryCodes.length > 0).length,
      };
    },
    [offers],
  );
  const routingRules = useMemo(
    () => offers.map((offer, index) => ({
      id: offer.localId,
      number: index + 1,
      countries: offer.countryCodes,
      device: formatRoutingDevice(offer.deviceType),
      destination: getOfferDomain(offer.offerUrl) || offer.offerUrl.trim(),
      complete: isOfferRowComplete(offer),
    })),
    [offers],
  );
  const bulkImportPreview = useMemo(
    () => createBulkImportPreview(bulkOffers),
    [bulkOffers],
  );
  const normalizedSlugPreview = customSlug.trim().toLowerCase();
  const slugIsValid = Boolean(normalizedSlugPreview && slugPattern.test(normalizedSlugPreview));
  const publicUrlPreview = slugIsValid ? getPublicUrl(normalizedSlugPreview) : "";
  const fallbackIsValid = isValidHttpUrl(fallbackUrl.trim());
  const creatorIsReady = Boolean(
    name.trim() &&
    slugIsValid &&
    fallbackIsValid &&
    completeOfferCount > 0 &&
    incompleteOfferCount === 0,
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
            Your access code does not allow the smartlink-creator tool.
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

    const trimmedFallbackUrl = fallbackUrl.trim();
    const trimmedCustomSlug = customSlug.trim().toLowerCase();

    if (!isValidHttpUrl(trimmedFallbackUrl)) {
      setError("Fallback URL must start with http or https.");
      return;
    }

    if (trimmedCustomSlug && !slugPattern.test(trimmedCustomSlug)) {
      setError("Slug can use letters, numbers, dashes, and underscores.");
      return;
    }

    const cleanOffers = offers
      .filter((offer) => !isOfferRowEmpty(offer))
      .map((offer) => ({
        offerUrl: offer.offerUrl.trim(),
        countryCodes: Array.from(
          new Set(offer.countryCodes.map((countryCode) => normalizeCountryCode(countryCode))),
        ),
        deviceType: offer.deviceType,
      }));

    if (!cleanOffers.length) {
      setError("Add at least one complete offer.");
      return;
    }

    const invalidOfferIndex = cleanOffers.findIndex(
      (offer) =>
        !isValidHttpUrl(offer.offerUrl) ||
        offer.countryCodes.some((countryCode) => !/^[A-Z]{2}$/.test(countryCode)),
    );

    if (invalidOfferIndex !== -1) {
      setError(`Offer ${invalidOfferIndex + 1} needs a valid URL. Country is optional.`);
      return;
    }

    setIsSaving(true);

    try {
      const response = await fetch("/api/smartlinks", {
        method: "POST",
        headers: getManagementHeaders(session),
        body: JSON.stringify({
          name,
          customSlug: trimmedCustomSlug,
          fallbackUrl: trimmedFallbackUrl,
          offers: cleanOffers,
        }),
      });
      const payload = (await response.json()) as SmartlinkResponse;

      if (!response.ok || !payload.success) {
        throw new Error(payload.success ? "Unable to create smartlink." : payload.error);
      }

      const createdUrl = getPublicUrl(payload.smartlink.slug);

      resetCreatorForm();
      setLastCreatedSmartlink({
        url: createdUrl,
        fallbackUrl: trimmedFallbackUrl,
        offers: cleanOffers.map((offer) => ({
          offerUrl: offer.offerUrl,
          countryCodes: offer.countryCodes,
          deviceType: offer.deviceType,
        })),
      });
      setMessage(`Created ${createdUrl}`);
      recordActivity("Smartlink Creator");
    } catch (createError) {
      setError(
        isLocalSupabaseUnavailable(createError)
          ? "Smartlink storage is unavailable in this local workspace."
          : createError instanceof Error
            ? createError.message
            : "Unable to create smartlink.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function addOfferRow() {
    const nextOffer = createOfferRow();
    setOffers((current) => [...current, nextOffer]);
    setActiveOfferRowId(nextOffer.localId);
  }

  function focusSmartlinkName() {
    window.setTimeout(() => nameInputRef.current?.focus(), 0);
  }

  function resetCreatorForm() {
    setName("");
    setCustomSlug("");
    setIsSlugManuallyEdited(false);
    setFallbackUrl("");
    setOffers([createOfferRow()]);
    setActiveOfferRowId("");
    setActiveCountryRowId("");
  }

  function createAnother() {
    setError("");
    resetCreatorForm();
    setLastCreatedSmartlink(null);
    setMessage("Ready for the next smartlink.");
    focusSmartlinkName();
  }

  function createAnotherWithSameOffers() {
    if (!lastCreatedSmartlink) {
      return;
    }

    setError("");
    setName("");
    setCustomSlug("");
    setIsSlugManuallyEdited(false);
    setFallbackUrl(lastCreatedSmartlink.fallbackUrl);
    setOffers(
      lastCreatedSmartlink.offers.map((offer) =>
        createOfferRow({
          offerUrl: offer.offerUrl,
          countryCodes: offer.countryCodes,
          deviceType: offer.deviceType,
        }),
      ),
    );
    setActiveOfferRowId("");
    setActiveCountryRowId("");
    setLastCreatedSmartlink(null);
    setMessage("Ready for another smartlink with the same routing setup.");
    focusSmartlinkName();
  }

  function updateSmartlinkName(value: string) {
    setName(value);

    if (!isSlugManuallyEdited) {
      setCustomSlug(createSlugSuggestion(value));
    }
  }

  function updateCustomSlug(value: string) {
    setIsSlugManuallyEdited(true);
    setCustomSlug(value);
  }

  function importBulkOffers() {
    setError("");
    setMessage("");
    setLastCreatedSmartlink(null);

    try {
      const importedRows = parseBulkOffers(bulkOffers);

      setOffers((current) =>
        current.length === 1 && isOfferRowEmpty(current[0])
          ? importedRows
          : [...current, ...importedRows],
      );
      setActiveOfferRowId("");
      setActiveCountryRowId("");
      setBulkOffers("");
      setMessage(`Imported ${importedRows.length} offer row${importedRows.length === 1 ? "" : "s"}.`);
    } catch (bulkError) {
      setError(bulkError instanceof Error ? bulkError.message : "Unable to import pasted offers.");
    }
  }

  function removeOfferRow(localId: string) {
    setOffers((current) =>
      current.length === 1 ? current : current.filter((offer) => offer.localId !== localId),
    );
    setActiveOfferRowId((current) => (current === localId ? "" : current));
    setActiveCountryRowId((current) => (current === localId ? "" : current));
  }

  function updateOfferRow(localId: string, values: Partial<OfferRow>) {
    setOffers((current) =>
      current.map((offer) => (offer.localId === localId ? { ...offer, ...values } : offer)),
    );
  }

  async function copyText(label: string, value: string, options: { keepPostCreateActions?: boolean } = {}) {
    await window.navigator.clipboard.writeText(value);
    if (!options.keepPostCreateActions) {
      setLastCreatedSmartlink(null);
    }
    setMessage(`${label} copied.`);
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

  return (
    <main className={pageShellClass}>
      <div className={pageContainerClass}>
        <header>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">
            Smartlink Creator
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Build one routing link for matching offers.
          </p>
        </header>

        <form className="grid gap-5" onSubmit={handleCreate}>
          <section className={cardClass}>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-black text-slate-950">Smartlink</h2>
              </div>
              <p className="max-w-xl truncate text-sm font-bold text-emerald-700" title={publicUrlPreview}>
                {publicUrlPreview || "Preview URL will appear after naming the smartlink."}
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <TextField
                label="Smartlink Name"
                value={name}
                onChange={updateSmartlinkName}
                placeholder="Campaign link"
                inputRef={nameInputRef}
              />
              <TextField
                label="Slug"
                value={customSlug}
                onChange={updateCustomSlug}
                placeholder="main-link"
              />
              <TextField
                label="Fallback URL"
                value={fallbackUrl}
                onChange={setFallbackUrl}
                placeholder="https://example.com/fallback"
                type="url"
              />
            </div>
          </section>

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
            <section className={cardClass}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-black text-slate-950">Offers</h2>
                </div>
                <button
                  type="button"
                  onClick={addOfferRow}
                  className={secondaryButtonClass}
                >
                  Add Offer
                </button>
              </div>

              <div className="grid gap-3">
                {offers.map((offer, index) => {
                  const isComplete = isOfferRowComplete(offer);
                  const isExpanded = !isComplete || activeOfferRowId === offer.localId;

                  return isExpanded ? (
                    <OfferEditorRow
                      key={offer.localId}
                      offer={offer}
                      index={index}
                      isCountryOpen={activeCountryRowId === offer.localId}
                      onCountryFocus={() => setActiveCountryRowId(offer.localId)}
                      onCountryBlur={() => window.setTimeout(() => setActiveCountryRowId(""), 120)}
                      onChange={(values) => updateOfferRow(offer.localId, values)}
                      onDone={() => {
                        setActiveOfferRowId("");
                        setActiveCountryRowId("");
                      }}
                      onRemove={() => removeOfferRow(offer.localId)}
                      canCollapse={isComplete}
                      canRemove={offers.length > 1}
                    />
                  ) : (
                    <CompactOfferCard
                      key={offer.localId}
                      offer={offer}
                      index={index}
                      onEdit={() => {
                        setActiveOfferRowId(offer.localId);
                        setActiveCountryRowId("");
                      }}
                      onRemove={() => removeOfferRow(offer.localId)}
                      canRemove={offers.length > 1}
                    />
                  );
                })}
              </div>

              <details className={`mt-3 ${nestedCardClass}`}>
                <summary className="cursor-pointer text-sm font-black text-slate-950">
                  Bulk import offers
                </summary>
                <div className="mt-3 grid gap-3">
                <label className="grid gap-2">
                  <span className="text-sm font-bold text-slate-950">Bulk paste offers</span>
                  <textarea
                    value={bulkOffers}
                    onChange={(event) => setBulkOffers(event.target.value)}
                    className={`${inputClass} min-h-28 py-3 font-mono`}
                    placeholder={"US,UK,AU|any|https://offer-a.com\nDE,FR|wap|https://offer-b.com\nCA|web|https://offer-c.com"}
                  />
                </label>
                {bulkImportPreview.hasContent ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-black uppercase tracking-wide text-slate-500">Import preview</p>
                      <div className="flex flex-wrap gap-2 text-xs font-bold">
                        <span className="text-emerald-700">{bulkImportPreview.accepted.length} accepted</span>
                        <span className={bulkImportPreview.rejected.length ? "text-rose-700" : "text-slate-400"}>
                          {bulkImportPreview.rejected.length} rejected
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 grid max-h-64 gap-2 overflow-y-auto pr-1">
                      {bulkImportPreview.accepted.map((preview) => (
                        <div key={`accepted-${preview.lineNumber}`} className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wide text-slate-400">Line {preview.lineNumber}</span>
                            <span className="text-[10px] font-black uppercase text-emerald-700">Accepted</span>
                          </div>
                          <p className="mt-1 truncate text-xs font-bold text-slate-700" title={`${formatCountrySummary(preview.row.countryCodes)} · ${formatRoutingDevice(preview.row.deviceType)} → ${preview.row.offerUrl}`}>
                            {formatCountrySummary(preview.row.countryCodes)} · {formatRoutingDevice(preview.row.deviceType)} → {getOfferDomain(preview.row.offerUrl)}
                          </p>
                        </div>
                      ))}

                      {bulkImportPreview.rejected.map((preview) => (
                        <div key={`rejected-${preview.lineNumber}`} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wide text-slate-400">Line {preview.lineNumber}</span>
                            <span className="text-[10px] font-black uppercase text-rose-700">Rejected</span>
                          </div>
                          <p className="mt-1 text-xs font-semibold text-rose-700">{preview.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={importBulkOffers}
                    disabled={!bulkOffers.trim()}
                    className={secondaryButtonClass}
                  >
                    Import rows
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkOffers("")}
                    disabled={!bulkOffers.trim()}
                    className={secondaryButtonClass}
                  >
                    Clear pasted rows
                  </button>
                </div>
                </div>
              </details>
            </section>

            <aside className={`${cardClass} xl:sticky xl:top-6`}>
              <h2 className="text-xl font-black text-slate-950">Review</h2>

              <div className={`mt-4 rounded-xl border px-3 py-3 ${creatorIsReady ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
                <p className={`text-sm font-black ${creatorIsReady ? "text-emerald-800" : "text-amber-800"}`}>
                  {creatorIsReady ? "Ready to create" : "Needs attention"}
                </p>
              </div>

              <dl className="mt-4 grid gap-3 text-sm">
                <ReviewItem label="Link name" value={name.trim() ? "Ready" : "Missing"} ready={Boolean(name.trim())} />
                <ReviewItem
                  label="Public URL"
                  value={slugIsValid ? normalizedSlugPreview : customSlug.trim() ? "Check slug" : "Waiting for name"}
                  ready={slugIsValid}
                />
                <ReviewItem label="Matched Routes" value={`${routeSummary.matchedRoutes}`} ready={routeSummary.matchedRoutes > 0} />
                <ReviewItem label="All Countries Offers" value={`${routeSummary.allCountriesOffers}`} ready={routeSummary.allCountriesOffers > 0} />
                <ReviewItem label="Country Specific Offers" value={`${routeSummary.countrySpecificOffers}`} ready={routeSummary.countrySpecificOffers > 0} />
                <ReviewItem
                  label="Fallback Status"
                  value={fallbackIsValid ? "Ready" : fallbackUrl.trim() ? "Invalid" : "Missing"}
                  ready={fallbackIsValid}
                />
              </dl>

              <div className="mt-5 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-black text-slate-900">Routing Rules</h3>
                  <span className="text-xs font-bold text-slate-400">Preview</span>
                </div>
                <div className="mt-3 grid gap-2">
                  {routingRules.slice(0, 4).map((rule) => (
                    <div
                      key={rule.id}
                      className={`rounded-xl border px-3 py-2.5 ${
                        rule.complete
                          ? "border-slate-200 bg-slate-50"
                          : "border-amber-200 bg-amber-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">
                          Offer {rule.number}
                        </span>
                        {!rule.complete ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black uppercase text-amber-700">
                            Draft
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 truncate text-xs font-bold text-slate-700" title={`${rule.countries.join(", ")} · ${rule.device}`}>
                        {rule.countries.length ? rule.countries.join(", ") : "All Countries"} · {rule.device}
                      </p>
                      <p className={`mt-1 truncate text-xs ${rule.destination ? "text-emerald-700" : "text-slate-400"}`} title={rule.destination}>
                        → {rule.destination || "Offer URL required"}
                      </p>
                    </div>
                  ))}
                  {routingRules.length > 4 ? (
                    <p className="text-center text-xs font-bold text-slate-500">
                      + {routingRules.length - 4} more rules
                    </p>
                  ) : null}
                  <div className={`rounded-xl border px-3 py-2.5 ${isValidHttpUrl(fallbackUrl.trim()) ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
                    <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">No match</p>
                    <p className={`mt-1 truncate text-xs font-bold ${isValidHttpUrl(fallbackUrl.trim()) ? "text-emerald-700" : "text-slate-400"}`} title={fallbackUrl.trim()}>
                      → {isValidHttpUrl(fallbackUrl.trim()) ? fallbackUrl.trim() : "Fallback not ready"}
                    </p>
                  </div>
                </div>
              </div>

              {error ? (
                <p className={`${errorNoticeClass} mt-4`}>
                  {error}
                </p>
              ) : null}

              {message ? (
                <div className={`${successNoticeClass} mt-4 grid gap-3`}>
                  <p className="break-words">{message}</p>
                  {lastCreatedSmartlink ? (
                    <div className="grid gap-2 rounded-xl border border-emerald-200 bg-white/70 p-3">
                      <p className="text-xs font-black uppercase tracking-wide text-emerald-700">
                        Keep building
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={createAnother}
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          Create another
                        </button>
                        <button
                          type="button"
                          onClick={createAnotherWithSameOffers}
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          Create another with same offers
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            copyText("Created smartlink URL", lastCreatedSmartlink.url, {
                              keepPostCreateActions: true,
                            })
                          }
                          className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}
                        >
                          Copy created URL
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-5 grid gap-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className={`${primaryButtonClass} w-full`}
                >
                  {isSaving ? "Creating..." : "Create Smartlink"}
                </button>
              </div>
            </aside>
          </div>
        </form>

      </div>
    </main>
  );
}

function ReviewItem({
  label,
  value,
  ready,
}: {
  label: string;
  value: string;
  ready: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
      <dt className="font-semibold text-slate-500">{label}</dt>
      <dd className={`text-right font-black ${ready ? "text-emerald-700" : "text-slate-400"}`}>
        {value}
      </dd>
    </div>
  );
}

function ReadinessBadge({
  label,
  tone,
}: {
  label: string;
  tone: "ready" | "warning" | "neutral";
}) {
  const toneClass = tone === "ready"
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : tone === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-700"
      : "border-slate-200 bg-slate-50 text-slate-500";

  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${toneClass}`}>
      {label}
    </span>
  );
}

function CompactOfferCard({
  offer,
  index,
  onEdit,
  onRemove,
  canRemove,
}: {
  offer: OfferRow;
  index: number;
  onEdit: () => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const visibleCountries = offer.countryCodes.slice(0, 5);
  const hiddenCountryCount = Math.max(offer.countryCodes.length - visibleCountries.length, 0);
  const offerDomain = getOfferDomain(offer.offerUrl);

  return (
    <article className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-xs font-black text-white">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <ReadinessBadge label="Complete" tone="ready" />
              <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-xs font-black text-emerald-700">
                {formatDeviceType(offer.deviceType)}
              </span>
              {visibleCountries.map((countryCode) => (
                <span key={countryCode} className="rounded-full border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-600">
                  {countryCode}
                </span>
              ))}
              {!visibleCountries.length ? (
                <span className="rounded-full border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-600">
                  All Countries
                </span>
              ) : null}
              {hiddenCountryCount ? (
                <span className="text-xs font-bold text-slate-500">+{hiddenCountryCount} GEOs</span>
              ) : null}
            </div>
            <p className="mt-2 truncate text-sm font-black text-slate-800" title={offer.offerUrl}>
              {offerDomain || offer.offerUrl}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-500" title={offer.offerUrl}>
              {offer.offerUrl}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={onEdit} className={`${secondaryButtonClass} min-h-9 px-3 text-xs`}>
            Edit
          </button>
          <button type="button" onClick={onRemove} disabled={!canRemove} className={`${dangerButtonClass} min-h-9 px-3 text-xs`}>
            Remove
          </button>
        </div>
      </div>
    </article>
  );
}

function OfferEditorRow({
  offer,
  index,
  isCountryOpen,
  onCountryFocus,
  onCountryBlur,
  onChange,
  onDone,
  onRemove,
  canCollapse,
  canRemove,
}: {
  offer: OfferRow;
  index: number;
  isCountryOpen: boolean;
  onCountryFocus: () => void;
  onCountryBlur: () => void;
  onChange: (values: Partial<OfferRow>) => void;
  onDone: () => void;
  onRemove: () => void;
  canCollapse: boolean;
  canRemove: boolean;
}) {
  const readiness = getOfferReadiness(offer);
  const countrySuggestions = useMemo(() => {
    const search = offer.countrySearch.trim().toLowerCase();

    return isoCountries
      .filter((country) => {
        if (offer.countryCodes.includes(country.code)) {
          return false;
        }

        if (!search) {
          return true;
        }

        return `${country.code} ${country.isoCode} ${country.name}`
          .toLowerCase()
          .includes(search);
      })
      .slice(0, 8);
  }, [offer.countryCodes, offer.countrySearch]);

  return (
    <div className={`grid gap-3 ${nestedCardClass} lg:grid-cols-[minmax(0,1fr)_220px_150px_auto] lg:items-start`}>
      <div className="flex items-center justify-between gap-3 lg:col-span-4">
        <span className="text-xs font-black uppercase tracking-wide text-slate-400">Offer {index + 1}</span>
        <ReadinessBadge label={readiness.label} tone={readiness.tone} />
      </div>
      <TextField
        label={`Offer URL ${index + 1}`}
        value={offer.offerUrl}
        onChange={(value) => onChange({ offerUrl: value })}
        placeholder="https://example.com/offer"
        type="url"
        status={readiness.urlStatus}
        statusTone={readiness.urlReady ? "ready" : "warning"}
      />

      <label className="relative grid gap-2">
        <span className="flex items-center justify-between gap-2 text-sm font-bold text-slate-950">
          Country (optional)
          <ReadinessBadge label={offer.countryCodes.length ? "Selected" : "All Countries"} tone="ready" />
        </span>
        <input
          value={offer.countrySearch}
          onChange={(event) =>
            onChange({
              countrySearch: event.target.value,
            })
          }
          onFocus={onCountryFocus}
          onBlur={onCountryBlur}
          className={inputClass}
          placeholder="Search country"
        />
        {offer.countryCodes.length ? (
          <div className="flex flex-wrap gap-2">
            {offer.countryCodes.map((countryCode) => (
              <button
                key={countryCode}
                type="button"
                onClick={() =>
                  onChange({
                    countryCodes: offer.countryCodes.filter((code) => code !== countryCode),
                  })
                }
                className="rounded-md border border-emerald-300/30 bg-emerald-300/10 px-2 py-1 text-xs font-black text-emerald-700 transition hover:bg-emerald-300/20"
                title="Remove country"
              >
                {countryCode} x
              </button>
            ))}
          </div>
        ) : null}
        {isCountryOpen ? (
          <div className="absolute left-0 right-0 top-[4.75rem] z-20 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm shadow-slate-200/70">
            {countrySuggestions.length ? (
              countrySuggestions.map((country) => (
                <button
                  key={country.code}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() =>
                    onChange({
                      countryCodes: Array.from(
                        new Set([...offer.countryCodes, normalizeCountryCode(country.code)]),
                      ).filter(Boolean),
                      countrySearch: "",
                    })
                  }
                  className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-800"
                >
                  <span>
                    {country.flag} {country.name}
                  </span>
                  <span className="font-black text-emerald-700">{country.code}</span>
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-sm text-slate-400">No countries found.</p>
            )}
          </div>
        ) : null}
      </label>

      <label className="grid gap-2">
        <span className="flex items-center justify-between gap-2 text-sm font-bold text-slate-950">
          Device
          <ReadinessBadge label="Selected" tone="ready" />
        </span>
        <select
          value={offer.deviceType}
          onChange={(event) => onChange({ deviceType: event.target.value as DeviceType })}
          className={inputClass}
        >
          <option value="any">Any</option>
          <option value="wap">WAP</option>
          <option value="web">Web</option>
        </select>
      </label>

      <div className="flex gap-2 lg:mt-7 lg:flex-col">
        {canCollapse ? (
          <button type="button" onClick={onDone} className={secondaryButtonClass}>
            Done
          </button>
        ) : null}
        <button
          type="button"
          onClick={onRemove}
          disabled={!canRemove}
          className={dangerButtonClass}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  status,
  statusTone = "neutral",
  helper,
  inputRef,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
  status?: string;
  statusTone?: "ready" | "warning" | "neutral";
  helper?: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <label className="grid gap-2">
      <span className="flex items-center justify-between gap-2 text-sm font-bold text-slate-950">
        {label}
        {status ? <ReadinessBadge label={status} tone={statusTone} /> : null}
      </span>
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
        placeholder={placeholder}
        type={type}
      />
      {helper ? <span className="text-xs text-slate-400">{helper}</span> : null}
    </label>
  );
}

function createOfferRow(values: Partial<Omit<OfferRow, "localId">> = {}): OfferRow {
  return {
    localId:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    offerUrl: values.offerUrl ?? "",
    countryCodes: values.countryCodes ?? [],
    countrySearch: values.countrySearch ?? "",
    deviceType: values.deviceType ?? "any",
  };
}

function createSlugSuggestion(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
}

function isOfferRowEmpty(offer: OfferRow) {
  return (
    !offer.offerUrl.trim() &&
    !offer.countryCodes.length &&
    !offer.countrySearch.trim() &&
    offer.deviceType === "any"
  );
}

function isOfferRowComplete(offer: OfferRow) {
  return (
    isValidHttpUrl(offer.offerUrl.trim()) &&
    Boolean(normalizeDeviceType(offer.deviceType))
  );
}

function getOfferReadiness(offer: OfferRow) {
  const hasUrl = Boolean(offer.offerUrl.trim());
  const urlReady = hasUrl && isValidHttpUrl(offer.offerUrl.trim());
  if (!hasUrl && offer.countryCodes.length) {
    return { label: "Needs URL", tone: "warning" as const, urlStatus: "Missing", urlReady: false };
  }

  if (!hasUrl) {
    return { label: "Draft", tone: "neutral" as const, urlStatus: "Missing", urlReady: false };
  }

  if (!urlReady) {
    return { label: "Invalid URL", tone: "warning" as const, urlStatus: "Invalid URL", urlReady: false };
  }

  return { label: "Complete", tone: "ready" as const, urlStatus: "Ready", urlReady: true };
}

function getOfferDomain(value: string) {
  try {
    return new URL(value.trim()).hostname;
  } catch {
    return "";
  }
}

function formatCountrySummary(countryCodes: string[]) {
  return countryCodes.length ? countryCodes.join(", ") : "All Countries";
}

function parseBulkOfferLine(line: string, index: number): OfferRow {
  const parts = line.split("|").map((part) => part.trim());

  if (parts.length !== 3) throw new Error(`Line ${index + 1} must use: GEOs|device|URL.`);

  const [rawCountries, rawDeviceType, offerUrl] = parts;
  const deviceType = normalizeDeviceType(rawDeviceType);
  if (!deviceType) throw new Error(`Line ${index + 1} device must be any, wap, or web.`);
  if (!isValidHttpUrl(offerUrl)) throw new Error(`Line ${index + 1} URL must start with http or https.`);

  const rawCountryCodes = rawCountries.split(",").map((code) => code.trim()).filter(Boolean);
  const invalidCountry = rawCountryCodes.find((code) => !normalizeCountryCode(code));
  if (invalidCountry) throw new Error(`Line ${index + 1} has unknown country code: ${invalidCountry}.`);

  const countryCodes = Array.from(new Set(rawCountryCodes.map(normalizeCountryCode))).filter(Boolean);

  return createOfferRow({ offerUrl, countryCodes, countrySearch: "", deviceType });
}

function createBulkImportPreview(value: string) {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const accepted: Array<{ lineNumber: number; row: OfferRow }> = [];
  const rejected: Array<{ lineNumber: number; reason: string }> = [];

  lines.forEach((line, index) => {
    try {
      const row = parseBulkOfferLine(line, index);

      accepted.push({ lineNumber: index + 1, row });
    } catch (previewError) {
      rejected.push({
        lineNumber: index + 1,
        reason: previewError instanceof Error ? previewError.message : "Invalid offer row.",
      });
    }
  });

  return {
    hasContent: Boolean(value.trim()),
    accepted,
    rejected,
  };
}

function parseBulkOffers(value: string): OfferRow[] {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    throw new Error("Paste at least one offer row.");
  }

  return lines.map(parseBulkOfferLine);
}

function normalizeCountryCode(value: string) {
  const countryCode = value.trim().toUpperCase();
  const normalizedCode = countryCode === "GB" ? "UK" : countryCode;
  return countryCodeLookup.has(normalizedCode) ? normalizedCode : "";
}

function normalizeDeviceType(value: string): DeviceType | "" {
  const deviceType = value.trim().toLowerCase();
  return deviceType === "any" || deviceType === "wap" || deviceType === "web"
    ? deviceType
    : "";
}

function formatDeviceType(deviceType: DeviceType) {
  if (deviceType === "wap") {
    return "WAP";
  }

  if (deviceType === "web") {
    return "Web";
  }

  return "Any";
}

function formatRoutingDevice(deviceType: DeviceType) {
  return deviceType === "any" ? "Any device" : formatDeviceType(deviceType);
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

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
