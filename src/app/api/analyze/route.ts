import { NextResponse } from "next/server";
import { lookup } from "dns/promises";
import { mkdir, writeFile } from "fs/promises";
import * as http from "http";
import * as https from "https";
import { isIP } from "net";
import { join } from "path";
import { ProxyAgent } from "proxy-agent";
import { isoCountryCodes } from "@/lib/countries/isoCountries";
import { getProxyForCountry } from "@/lib/proxy/proxyConfig";

type AnalyzeRequest = {
  smartlinkUrl?: unknown;
  countries?: unknown;
  proxyMode?: unknown;
  manualProxy?: unknown;
  testMode?: unknown;
  attempts?: unknown;
  countryAttempts?: unknown;
  delayBetweenAttempts?: unknown;
  waitAfterPageLoad?: unknown;
  ctaClickDelay?: unknown;
  countryProxyVault?: unknown;
  missingProxyBehavior?: unknown;
  includeDetails?: unknown;
};

type WinnerSummary = {
  offerLink: string;
  confidence: number;
  country: string;
  reason: string;
};

type RedirectStep = {
  url: string;
  status: number;
};

type GeoResult = {
  country: string;
  proxyLabel: string;
  finalUrl: string;
  finalDomain: string;
  redirectCount: number;
  status: number;
  chain: RedirectStep[];
  landingSummary: LandingSummary;
  offerCandidates: OfferCandidate[];
  proxyUsedMasked: string;
  proxyStatus: ProxyRunStatus;
  verdict: string;
  browserResult?: BrowserResult;
  error?: string;
  attemptsRun?: number;
  offersFound?: number;
  reason?: string;
  failureCategory?: FailureCategory;
  journeyTimeline?: JourneyTimelineEvent[];
  offerConfidence?: number;
  detectedFields?: DetectedFields;
  attemptedFinalUrl?: string;
  attemptedFinalDomain?: string;
  finalNavigationStatus?: string;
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
  status: BrowserAttempt["resultStatus"];
  domain: string;
  url: string;
  reason: string;
};

type OfferCandidate = {
  label: string;
  url: string;
  domain: string;
  confidence: "High" | "Medium" | "Low";
  reason: string;
};

type LandingSummary = {
  finalLandingUrl: string;
  finalDomain: string;
  totalLinksFound: number;
  offerCandidatesFound: number;
  formsFound: number;
  metaRefreshFound: boolean;
};

type LandingInspection = {
  summary: LandingSummary;
  candidates: OfferCandidate[];
  error?: string;
};

type ProxyMode = "disabled" | "configured" | "manual" | "vault";
type ProxyRunStatus = "Disabled" | "Used" | "Missing" | "Failed";
type PageType =
  | "Landing Page"
  | "Bridge Page"
  | "Offer Page"
  | "Register Page"
  | "Signup Page"
  | "Lead Form"
  | "Checkout Page"
  | "Download Page"
  | "Login Page"
  | "Member Area"
  | "Unknown";
type Stability = "Stable" | "Partially Stable" | "Unstable";

type ParsedProxy = {
  connectionUrl: string;
  masked: string;
  hostname: string;
  protocol: string;
  protocolCandidates: string[];
  host: string;
  port: number;
  username: string;
  password: string;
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
  | "bot_challenge_detected"
  | "captcha_detected"
  | "access_denied"
  | "javascript_required"
  | "empty_script_page"
  | "campaign_disabled"
  | "no_offer_detected"
  | "context_closed_during_navigation"
  | "navigation_context_recovery_failed"
  | "unknown_failed";

type JourneyStopCategory =
  | "lead_form_detected"
  | "blocked"
  | "verified_dead_end"
  | "journey_limit_exhausted"
  | "timeout"
  | "navigation_failed"
  | "continuation_needed"
  | "continuation_not_found_unverified";

type JourneyTimelineEvent = {
  event:
    | "open_start"
    | "navigation_reached"
    | "redirect_detected"
    | "cta_clicked"
    | "form_detected"
    | "offer_detected"
    | "timeout"
    | "failed_reason"
    | "js_redirect_wait"
    | "url_changed"
    | "popup_opened"
    | "iframe_detected"
    | "iframe_form_detected"
    | "stability_reached"
    | "empty_page_waited"
    | "proxy_protocol_attempt"
    | "challenge_detected"
    | "screenshot_saved"
    | "dom_inspected"
    | "cta_enumeration_started"
    | "cta_element_seen"
    | "cta_element_rejected"
    | "cta_element_promoted"
    | "cta_enumeration_depth_limit"
    | "cta_enumeration_summary"
    | "clickable_dump_started"
    | "clickable_dump_saved"
    | "redirect_hint_found"
    | "cta_candidate_found"
    | "cta_goto_start"
    | "cta_goto_success"
    | "cta_goto_failed"
    | "cta_click_start"
    | "cta_click_success"
    | "cta_click_failed"
    | "cta_step_limit_reached"
    | "cta_candidate_selected"
    | "cta_click_attempt"
    | "cta_click_navigated"
    | "cta_goto_fallback"
    | "cta_execution_failed"
    | "journey_step_completed"
    | "max_steps_reached"
    | "invalid_cta_href_ignored"
    | "dom_click_for_js_cta"
    | "js_cta_navigation_wait"
    | "js_cta_no_navigation"
    | "extracted_real_cta_url"
    | "journey_stop_decision"
    | "journey_continue_decision"
    | "continuation_search_started"
    | "continuation_search_exhausted_unverified"
    | "continuation_candidate_found"
    | "continuation_candidate_rejected"
    | "continuation_candidate_selected"
    | "continuation_execute_start"
    | "continuation_execute_success"
    | "continuation_execute_failed"
    | "continuation_page_changed"
    | "continuation_no_change"
    | "verified_dead_end"
    | "js_continuation_found"
    | "js_continuation_rejected"
    | "extracted_js_continuation_url"
    | "history_api_change_detected"
    | "js_click_execute_start"
    | "js_click_execute_success"
    | "js_click_execute_failed"
    | "cta_click_error_detail"
    | "cta_goto_error_detail"
    | "cta_execution_evidence_saved"
    | "internal_empty_navigation_detected"
    | "interlayer_network_evidence_saved"
    | "request_failed_detected"
    | "page_crash_detected"
    | "page_closed_detected"
    | "popup_detected"
    | "download_detected"
    | "dom_state_before"
    | "dom_state_after"
    | "state_progress_detected"
    | "state_progress_none"
    | "cta_reenumeration_after_state_change"
    | "final_cta_navigation_started"
    | "final_cta_network_activity"
    | "final_cta_navigation_grace_started"
    | "context_closed_during_navigation"
    | "attempted_final_domain_preserved"
    | "survey_option_cta_allowed"
    | "survey_option_selected"
    | "positive_child_button_selected"
    | "parent_wrapper_cta_rejected"
    | "unsafe_destructive_cta_rejected"
    | "image_candidate_resolved_to_container"
    | "pointer_interceptor_detected"
    | "pointer_interceptor_container_click_start"
    | "pointer_interceptor_container_click_success"
    | "pointer_interceptor_container_click_failed"
    | "popup_recovery_started"
    | "popup_detected"
    | "popup_positive_selected"
    | "popup_closed"
    | "popup_overlay_removed"
    | "popup_pointer_intercept_detected"
    | "popup_retry_original_cta"
    | "popup_recovery_success"
    | "popup_recovery_failed"
    | "member_area_detected"
    | "final_domain_preserved"
    | "delayed_cta_wait_started"
    | "delayed_cta_wait_round"
    | "delayed_dom_mutation_detected"
    | "delayed_cta_detected"
    | "delayed_cta_wait_exhausted"
    | "stop_reason_recorded"
    | "execution_context_destroyed_detected"
    | "context_recovery_wait_started"
    | "context_recovery_retry"
    | "context_recovery_success"
    | "context_recovery_failed"
    | "loader_state_detected"
    | "loader_wait_started"
    | "loader_wait_completed"
    | "loader_wait_timeout"
    | "inspect_retry_after_navigation";
  url?: string;
  domain?: string;
  detail?: string;
};

type ProxyTarget = {
  country: string;
  label: string;
  proxy: ParsedProxy;
};

type ExecutionTarget = Omit<ProxyTarget, "proxy"> & {
  proxy: ParsedProxy | null;
};

type FetchResponse = {
  status: number;
  headers: Headers;
  text: () => Promise<string>;
};

type CtaCandidate = {
  label: string;
  url: string;
  domain: string;
  confidence: "High" | "Medium" | "Low";
  reason: string;
  safeToOpen: boolean;
  selector?: string;
  invalidHrefIgnored?: boolean;
  extractedUrl?: boolean;
  source?: "href" | "data-url" | "data-href" | "data-target" | "data-redirect" | "data-link" | "data-click" | "formaction" | "onclick" | "form_action" | "meta_refresh" | "script_redirect" | "dom";
  score?: number;
  submitLeadForm?: boolean;
  unsafeProtocol?: boolean;
  jsStateCandidate?: boolean;
  surveyOptionCandidate?: boolean;
  unsafeDestructive?: boolean;
  positiveChildButton?: boolean;
  resolvedFromImage?: boolean;
};

type OfferPathStep = {
  step: string;
  url: string;
  domain: string;
  pageType: PageType;
  status: number;
  redirectCount: number;
};

type BrowserAttempt = {
  attempt: number;
  resultStatus: "success" | "failed" | "partial";
  error: string;
  lastUrlReached: string;
  finalRenderedUrl: string;
  finalDomain: string;
  offerEndpoint: OfferEndpoint;
  pageTitle: string;
  mainCtaText: string;
  mainCtaDestination: string;
  fingerprint: string;
  pageType: PageType;
  path: OfferPathStep[];
  ctaCandidates: CtaCandidate[];
  status: number;
  redirectCount: number;
  stopReason: string;
  detectedFields: DetectedFields;
  finalPageDetected: boolean;
  clickedSteps: number;
  reason: string;
  noOfferReason?: string;
  offerConfidence: number;
  journeyCompleted: boolean;
  failureCategory: FailureCategory | "";
  journeyTimeline: JourneyTimelineEvent[];
  pageDiagnostics?: PageDiagnostics;
  journeyStopCategory?: JourneyStopCategory;
  attemptedFinalUrl?: string;
  attemptedFinalDomain?: string;
  finalNavigationStatus?: string;
};

type DetectedFields = {
  email: boolean;
  username: boolean;
  phone: boolean;
  password: boolean;
  firstName: boolean;
  lastName: boolean;
  dateOfBirth: boolean;
  zip: boolean;
  requiredInputs: number;
  visibleInputs: number;
  registrationForm: boolean;
};

type ChallengeDetection = {
  category: FailureCategory | "";
  reason: string;
  match: string;
};

type PageDiagnostics = {
  title: string;
  bodyTextLength: number;
  htmlLength: number;
  scriptCount: number;
  iframeCount: number;
  formCount: number;
  inputCount: number;
  domain: string;
  path: string;
  challengeMatch: string;
  linkCount: number;
  buttonCount: number;
  clickableCount: number;
  bestCtaLabel: string;
  bestCtaHref: string;
  networkDomains: string[];
  scriptRedirectHints: string[];
  metaRefreshHints: string[];
};

type BrowserResult = {
  attempts: BrowserAttempt[];
  stability: Stability;
  stabilityScore: number;
  finalRenderedUrl: string;
  finalDomain: string;
  mainOfferConfidence: "High" | "Medium" | "Low";
  registerDetectionScore: "High" | "Medium" | "Low";
  offerEndpoint: OfferEndpoint;
  mainOfferPath: OfferPathStep[];
  ctaCandidates: CtaCandidate[];
  discoveredOffers: DiscoveredOffer[];
  fingerprint: string;
  debug: BrowserDebug;
  error?: string;
};

type DiscoveredOffer = {
  offerUrl: string;
  offerDomain: string;
  country: string;
  proxyUsed: string;
  pathDepth: number;
  confidence: "High" | "Medium" | "Low";
  stopReason: string;
  ctaLabel: string;
  attempt: number;
  duplicate: boolean;
};

type OfferScoreBreakdown = {
  geoCoverage: { value: number; weight: 40; points: number; reason: string };
  registerDetection: { value: number; weight: 30; points: number; reason: string };
  pathDepth: { value: number; weight: 20; points: number; reason: string };
  ctaStrength: { value: number; weight: 10; points: number; reason: string };
};

type NormalizedOffer = DiscoveredOffer & {
  normalizedUrl: string;
  baseDomain: string;
  pathSignature: string;
  clusterKey: string;
  registerDetectionScore: "High" | "Medium" | "Low";
};

type OfferCluster = {
  id: string;
  offerName: string;
  baseDomain: string;
  pathSignature: string;
  countries: string[];
  totalGeos: number;
  timesFound: number;
  bestTrackingUrl: string;
  score: number;
  rank: number;
  confidencePercentage: number;
  scoreBreakdown: OfferScoreBreakdown;
  reasons: string[];
  offers: NormalizedOffer[];
};

type GeoMatrixRow = {
  country: string;
  offers: Array<{
    clusterId: string;
    offerDomain: string;
    occurrences: number;
  }>;
};

type OfferEndpoint = {
  finalOfferUrl: string;
  finalDomain: string;
  offerType: PageType;
  pathDepth: number;
};

type BrowserDebug = {
  browserLaunched: boolean;
  proxyAttached: boolean;
  firstUrlLoaded: string;
  lastUrlReached: string;
  errorMessage: string;
  attemptsRequested: number;
  attemptsRun: number;
  attemptsFailed: number;
  lastSuccessfulUrl: string;
  ctaExtractionRan: boolean;
};

type BrowserTiming = {
  delayBetweenAttemptsMs: number;
  waitAfterPageLoadMs: number;
  ctaClickDelayMs: number;
};

type CountryProxyVault = Record<string, ParsedProxy>;

type MissingProxyBehavior = "skip" | "direct";

const maxRedirects = 10;
const requestTimeoutMs = 20000;
const htmlReadLimitBytes = 500000;
const maxOfferCandidates = 25;
const maxCountriesPerRun = 20;
const maxBrowserAttempts = 10;
const maxConcurrentCountryScans = 2;
const maxBrowserAttemptDurationMs = 20_000;
const maxCtaDepth = 12;
const pageSettleTimeoutMs = 4500;
const mutationQuietMs = 500;
const rateLimitMaxRequests = 10;
const rateLimitWindowMs = 60000;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
let sharedBrowserPromise: Promise<import("playwright").Browser> | null = null;
const offerKeywords = [
  "offer",
  "click",
  "affiliate",
  "aff",
  "campaign",
  "sub",
  "pid",
  "cid",
  "oid",
  "lp",
  "track",
  "redirect",
  "go",
  "out",
  "checkout",
  "order",
];
const ctaWords = [
  "access",
  "activate",
  "continue",
  "continue now",
  "continue securely",
  "i am 18 or older",
  "i am over 18",
  "yes, i am 18+",
  "18 or older",
  "over 18",
  "18+",
  "enter",
  "go",
  "start",
  "start now",
  "get started",
  "view offer",
  "claim",
  "claim offer",
  "claim bonus",
  "join",
  "open",
  "open now",
  "open offer",
  "next",
  "proceed",
  "reveal",
  "unlock",
  "verify",
  "visit",
];

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rateLimit = checkRateLimit(ip);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: "Too many analyze requests. Try again in a minute.",
      },
      { status: 429 },
    );
  }

  let body: AnalyzeRequest;

  try {
    body = (await request.json()) as AnalyzeRequest;
  } catch {
    return NextResponse.json(
      { success: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const smartlinkUrl =
    typeof body.smartlinkUrl === "string" ? body.smartlinkUrl.trim() : "";

  if (!smartlinkUrl) {
    return NextResponse.json(
      { success: false, error: "Smartlink URL is required." },
      { status: 400 },
    );
  }

  const initialUrl = parseHttpUrl(smartlinkUrl);

  if (!initialUrl) {
    return NextResponse.json(
      { success: false, error: "Smartlink URL must be a valid HTTP or HTTPS URL." },
      { status: 400 },
    );
  }

  const initialSafetyError = await getUrlSafetyError(initialUrl);

  if (initialSafetyError) {
    return NextResponse.json(
      { success: false, error: initialSafetyError },
      { status: 400 },
    );
  }

  const proxyLines = getProxyLines(body.countryProxyVault);
  const parsedProxyLines = proxyLines.map((line) => parseProxyTarget(line));
  const invalidProxyLineNumbers = parsedProxyLines.flatMap((target, index) =>
    target ? [] : [index + 1],
  );
  const proxyTargets = parsedProxyLines.filter(
    (target): target is ProxyTarget => Boolean(target),
  );

  if (invalidProxyLineNumbers.length) {
    return NextResponse.json(
      {
        success: false,
        error: `Invalid proxy format on line${invalidProxyLineNumbers.length > 1 ? "s" : ""}: ${invalidProxyLineNumbers.join(", ")}.`,
      },
      { status: 400 },
    );
  }
  const selectedCountries = proxyTargets.length
    ? Array.from(new Set(proxyTargets.map((target) => target.country)))
    : normalizeCountries(body.countries);

  if (!selectedCountries.length) {
    return NextResponse.json(
      { success: false, error: "Select at least one country." },
      { status: 400 },
    );
  }

  if (selectedCountries.length > maxCountriesPerRun) {
    return NextResponse.json(
      {
        success: false,
        error: `Select ${maxCountriesPerRun} countries or fewer.`,
      },
      { status: 400 },
    );
  }

  const proxyMode = normalizeProxyMode(body.proxyMode);
  const analyzeMode = body.testMode === "Browser Render" ? "browser" : "redirect";
  const attempts = normalizeAttempts(body.attempts);
  const countryAttempts = normalizeCountryAttempts(body.countryAttempts);
  const timing = normalizeBrowserTiming({
    delayBetweenAttempts: body.delayBetweenAttempts,
    waitAfterPageLoad: body.waitAfterPageLoad,
    ctaClickDelay: body.ctaClickDelay,
  });
  const countryProxyVault = parseCountryProxyVault(body.countryProxyVault);
  const missingProxyBehavior = normalizeMissingProxyBehavior(body.missingProxyBehavior);
  const manualProxyValue =
    typeof body.manualProxy === "string" ? body.manualProxy.trim() : "";
  const manualProxy =
    proxyMode === "manual" && manualProxyValue
      ? parseProxyInput(manualProxyValue)
      : null;

  if (proxyMode === "manual" && !manualProxy) {
    return NextResponse.json(
      { success: false, error: "Manual proxy format is invalid." },
      { status: 400 },
    );
  }

  if (manualProxy) {
    const proxySafetyError = await getUrlSafetyError(
      new URL(`http://${manualProxy.hostname}`),
    );

    if (proxySafetyError) {
      return NextResponse.json(
        { success: false, error: "Manual proxy target is blocked." },
        { status: 400 },
      );
    }
  }

  const executionTargets: ExecutionTarget[] = proxyTargets.length
    ? proxyTargets
    : selectedCountries.map((country) => ({ country, label: "Direct", proxy: null }));

  try {
    const results = await mapWithConcurrency(
      executionTargets,
      maxConcurrentCountryScans,
      (target) =>
        analyzeMode === "browser"
          ? analyzeCountryWithBrowser({
              country: target.country,
              proxyLabel: target.label,
              initialUrl: initialUrl.toString(),
              proxyMode: target.proxy ? "manual" : proxyMode,
              manualProxy: target.proxy ?? manualProxy,
              attempts: countryAttempts[target.country] ?? attempts,
              timing,
              countryProxyVault,
              missingProxyBehavior,
            })
          : analyzeCountry({
          country: target.country,
          initialUrl: initialUrl.toString(),
          proxyMode,
          manualProxy,
            }),
    );
    const firstResult = results[0];
    const intelligence = buildOfferIntelligence(results, selectedCountries.length);
    const winner = createWinnerSummary(intelligence.offerClusters[0]);

    if (body.includeDetails !== true) {
      return NextResponse.json({ success: true, winner });
    }

    return NextResponse.json({
      success: true,
      winner,
      finalUrl: firstResult?.finalUrl ?? initialUrl.toString(),
      finalDomain: firstResult?.finalDomain ?? initialUrl.hostname,
      redirectCount: firstResult?.redirectCount ?? 0,
      chain: firstResult?.chain ?? [],
      results,
      normalizedOffers: intelligence.normalizedOffers,
      offerClusters: intelligence.offerClusters,
      scoreBreakdown: intelligence.offerClusters[0]?.scoreBreakdown ?? null,
      geoMatrix: intelligence.geoMatrix,
      landingInspection: firstResult
        ? {
            summary: firstResult.landingSummary,
            candidates: firstResult.offerCandidates,
          }
        : undefined,
    });
  } catch (error) {
    const message = getFetchErrorMessage(error);
    return NextResponse.json(
      { success: false, error: message },
      { status: 502 },
    );
  }
}

function createWinnerSummary(cluster: OfferCluster | undefined): WinnerSummary | null {
  if (!cluster) {
    return null;
  }

  return {
    offerLink: cluster.bestTrackingUrl,
    confidence: cluster.confidencePercentage,
    country: getTopClusterCountry(cluster),
    reason: `${cluster.scoreBreakdown.geoCoverage.reason}. ${cluster.scoreBreakdown.registerDetection.reason}.`,
  };
}

function getTopClusterCountry(cluster: OfferCluster) {
  const counts = cluster.offers.reduce<Record<string, number>>((current, offer) => {
    current[offer.country] = (current[offer.country] ?? 0) + 1;
    return current;
  }, {});

  return (
    Object.entries(counts).sort(
      ([firstCountry, firstCount], [secondCountry, secondCount]) =>
        secondCount - firstCount || firstCountry.localeCompare(secondCountry),
    )[0]?.[0] ?? "Unknown"
  );
}

function parseHttpUrl(value: string) {
  try {
    const url = new URL(value);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

function normalizeCountries(value: unknown) {
  const fallbackCountry = "AUTO";

  if (!Array.isArray(value)) {
    return [fallbackCountry];
  }

  const uniqueCountries = Array.from(
    new Set(
      value
        .filter((country): country is string => typeof country === "string")
        .map((country) => normalizeDetectedProxyCountryCode(country))
        .filter((country) => country === "AUTO" || isoCountryCodes.includes(country)),
    ),
  );

  return uniqueCountries.length ? uniqueCountries : [fallbackCountry];
}

function normalizeProxyMode(value: unknown): ProxyMode {
  if (value === "configured" || value === "manual" || value === "vault") {
    return value;
  }

  return "disabled";
}

function normalizeAttempts(value: unknown) {
  const numericValue = Number(value);

  if ([1, 2, 3, 5, 7, 10].includes(numericValue)) {
    return Math.min(numericValue, maxBrowserAttempts);
  }

  return 1;
}

function normalizeCountryAttempts(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {} as Record<string, number>;
  }

  return Object.entries(value).reduce<Record<string, number>>(
    (normalized, [rawCountry, rawAttempts]) => {
      const country = normalizeDetectedProxyCountryCode(rawCountry);
      const attemptCount = Number(rawAttempts);

      if (
        (country === "AUTO" || isoCountryCodes.includes(country)) &&
        Number.isInteger(attemptCount) &&
        attemptCount >= 1 &&
        attemptCount <= maxBrowserAttempts
      ) {
        normalized[country] = attemptCount;
      }

      return normalized;
    },
    {},
  );
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T, index: number) => Promise<R>,
) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(Math.max(1, concurrency), items.length) },
      () => worker(),
    ),
  );

  return results;
}

function normalizeBrowserTiming({
  delayBetweenAttempts,
  waitAfterPageLoad,
  ctaClickDelay,
}: {
  delayBetweenAttempts: unknown;
  waitAfterPageLoad: unknown;
  ctaClickDelay: unknown;
}): BrowserTiming {
  return {
    delayBetweenAttemptsMs: normalizeTimingValue(delayBetweenAttempts, [2, 4, 6], 2) * 1000,
    waitAfterPageLoadMs: normalizeTimingValue(waitAfterPageLoad, [3, 5, 8], 3) * 1000,
    ctaClickDelayMs: normalizeTimingValue(ctaClickDelay, [1, 2, 3], 1) * 1000,
  };
}

function normalizeTimingValue(value: unknown, allowed: number[], fallback: number) {
  const numericValue = Number(value);
  return allowed.includes(numericValue) ? numericValue : fallback;
}

function normalizeMissingProxyBehavior(value: unknown): MissingProxyBehavior {
  return value === "skip" ? "skip" : "direct";
}

function parseCountryProxyVault(value: unknown): CountryProxyVault {
  return parseProxyTargets(value).reduce<CountryProxyVault>((vault, target) => {
    vault[target.country] ??= target.proxy;
    return vault;
  }, {});
}

function parseProxyTargets(value: unknown): ProxyTarget[] {
  return getProxyLines(value)
    .map((line) => parseProxyTarget(line))
    .filter((target): target is ProxyTarget => Boolean(target));
}

function getProxyLines(value: unknown) {
  return typeof value === "string"
    ? value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    : [];
}

function parseProxyTarget(line: string): ProxyTarget | null {
  const trimmedLine = line.trim();

  if (!trimmedLine) {
    return null;
  }

  const countryCode = detectCountryCodeFromProxyLabel(trimmedLine) || "AUTO";
  const proxyValue = stripProxyCountryLabel(trimmedLine);
  const proxy = parseProxyInput(proxyValue);

  if (!proxy) {
    return null;
  }

  return {
    country: countryCode,
    label: countryCode,
    proxy,
  };
}

function detectCountryCodeFromProxyLabel(value: string) {
  const normalizedValue = value.toUpperCase();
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
    const country = normalizeDetectedProxyCountryCode(
      normalizedValue.match(pattern)?.[1] ?? "",
    );

    if (country && isoCountryCodes.includes(country)) {
      return country;
    }
  }

  return "";
}

function stripProxyCountryLabel(value: string) {
  const trimmedValue = value.trim();

  return trimmedValue
    .replace(/^\s*(?:country|region)\s*[:=]\s*[a-z]{2}\s*(?:[=:]\s*|\s+)?/i, "")
    .replace(/^\s*(?:zone[-_a-z0-9]*[-_])?region[-_][a-z]{2}\s*(?:[=:]\s*|\s+)?/i, "")
    .replace(/^\s*_?cr[._-]?[a-z]{2}\s*(?:[=:]\s*|\s+)/i, "")
    .replace(/^\s*[a-z]{2}\s*[=:]\s*/i, "")
    .replace(/^\s*[a-z]{2}\s+(?=\S)/i, "")
    .replace(/\s+[a-z]{2}\s*$/i, "")
    .trim();
}

async function analyzeCountry({
  country,
  initialUrl,
  proxyMode,
  manualProxy,
}: {
  country: string;
  initialUrl: string;
  proxyMode: ProxyMode;
  manualProxy: ParsedProxy | null;
}): Promise<GeoResult> {
  const proxy = getProxyForRun({
    country,
    proxyMode,
    manualProxy,
    countryProxyVault: {},
    missingProxyBehavior: "skip",
  });

  if (proxy.status === "Missing") {
    return emptyGeoResult({
      country,
      initialUrl,
      proxyStatus: "Missing",
      proxyUsedMasked: "",
      error: "Missing proxy",
    });
  }

  const chain: RedirectStep[] = [];
  const visitedUrls = new Set<string>();
  let currentUrl = initialUrl;

  try {
    for (let step = 0; step <= maxRedirects; step += 1) {
      if (visitedUrls.has(currentUrl)) {
        throw new Error("Redirect loop detected.");
      }

      visitedUrls.add(currentUrl);
      const response = await fetchWithTimeout(currentUrl, proxy.connectionUrl);

      chain.push({
        url: currentUrl,
        status: response.status,
      });

      if (!redirectStatuses.has(response.status)) {
        const finalUrl = currentUrl;
        const finalDomain = new URL(finalUrl).hostname;
        const redirectCount = Math.max(chain.length - 1, 0);
        const landingInspection = await inspectFinalLanding(
          finalUrl,
          proxy.connectionUrl,
        );

        return {
          country,
          proxyLabel: country,
          finalUrl,
          finalDomain,
          redirectCount,
          status: response.status,
          chain,
          landingSummary: landingInspection.summary,
          offerCandidates: landingInspection.candidates,
          proxyUsedMasked: proxy.masked,
          proxyStatus: proxy.status,
          verdict: getCountryVerdict(response.status, redirectCount, landingInspection),
          error: landingInspection.error,
        };
      }

      const location = response.headers.get("location");

      if (!location) {
        const finalUrl = currentUrl;
        const finalDomain = new URL(finalUrl).hostname;
        const redirectCount = Math.max(chain.length - 1, 0);
        const lastStatus = chain[chain.length - 1]?.status ?? 0;
        const landingInspection = await inspectFinalLanding(
          finalUrl,
          proxy.connectionUrl,
        );

        return {
          country,
          proxyLabel: country,
          finalUrl,
          finalDomain,
          redirectCount,
          status: lastStatus,
          chain,
          landingSummary: landingInspection.summary,
          offerCandidates: landingInspection.candidates,
          proxyUsedMasked: proxy.masked,
          proxyStatus: proxy.status,
          verdict: getCountryVerdict(lastStatus, redirectCount, landingInspection),
          error: landingInspection.error,
        };
      }

      if (step === maxRedirects) {
        throw new Error(`Redirect limit exceeded. Maximum ${maxRedirects} redirects are allowed.`);
      }

      const nextUrl = new URL(location, currentUrl);
      const redirectSafetyError = await getUrlSafetyError(nextUrl);

      if (redirectSafetyError) {
        throw new Error(redirectSafetyError);
      }

      currentUrl = nextUrl.toString();
    }
  } catch (error) {
    return emptyGeoResult({
      country,
      initialUrl,
      proxyStatus: proxy.connectionUrl ? "Failed" : proxy.status,
      proxyUsedMasked: proxy.masked,
      error: getFetchErrorMessage(error),
      chain,
    });
  }

  return emptyGeoResult({
    country,
    initialUrl,
    proxyStatus: proxy.connectionUrl ? "Failed" : proxy.status,
    proxyUsedMasked: proxy.masked,
    error: "Unable to analyze redirect chain.",
    chain,
  });
}

function emptyGeoResult({
  country,
  proxyLabel = country,
  initialUrl,
  proxyStatus,
  proxyUsedMasked,
  error,
  chain = [],
}: {
  country: string;
  proxyLabel?: string;
  initialUrl: string;
  proxyStatus: ProxyRunStatus;
  proxyUsedMasked: string;
  error: string;
  chain?: RedirectStep[];
}): GeoResult {
  const finalDomain = new URL(initialUrl).hostname;
  const failureCategory = classifyFailure(error);

  return {
    country,
    proxyLabel,
    finalUrl: initialUrl,
    finalDomain,
    redirectCount: Math.max(chain.length - 1, 0),
    status: chain[chain.length - 1]?.status ?? 0,
    chain,
    landingSummary: {
      finalLandingUrl: initialUrl,
      finalDomain,
      totalLinksFound: 0,
      offerCandidatesFound: 0,
      formsFound: 0,
      metaRefreshFound: false,
    },
    offerCandidates: [],
    proxyUsedMasked,
    proxyStatus,
    verdict: "Failed",
    error,
    attemptsRun: 0,
    offersFound: 0,
    reason: getCleanFailureReason(failureCategory, error),
    failureCategory,
    journeyTimeline: [
      {
        event: "failed_reason",
        detail: getCleanFailureReason(failureCategory, error),
      },
    ],
    offerConfidence: 0,
    attempts: 0,
    successfulAttempts: 0,
    offerCount: 0,
    bestOffer: null,
    allOfferDomains: [],
    allFinalUrls: [],
    attemptResults: [],
  };
}

async function analyzeCountryWithBrowser({
  country,
  proxyLabel,
  initialUrl,
  proxyMode,
  manualProxy,
  attempts,
  timing,
  countryProxyVault,
  missingProxyBehavior,
}: {
  country: string;
  proxyLabel: string;
  initialUrl: string;
  proxyMode: ProxyMode;
  manualProxy: ParsedProxy | null;
  attempts: number;
  timing: BrowserTiming;
  countryProxyVault: CountryProxyVault;
  missingProxyBehavior: MissingProxyBehavior;
}): Promise<GeoResult> {
  const proxy = getProxyForRun({
    country,
    proxyMode,
    manualProxy,
    countryProxyVault,
    missingProxyBehavior,
  });

  if (proxy.status === "Missing") {
    return emptyGeoResult({
      country,
      proxyLabel,
      initialUrl,
      proxyStatus: "Missing",
      proxyUsedMasked: "",
      error: "Missing proxy",
    });
  }

  try {
    const browserResult = await runBrowserInspection({
      initialUrl,
      attempts,
      proxy: proxy.parsed,
      timing,
      country,
      proxyUsedMasked: proxy.masked,
    });
    const firstAttempt = browserResult.attempts[0];
    const finalUrl = browserResult.finalRenderedUrl || initialUrl;
    const finalDomain = browserResult.finalDomain || new URL(finalUrl).hostname;
    const status = firstAttempt?.status ?? 0;
    const redirectCount = firstAttempt?.redirectCount ?? 0;
    const landingInspection = await inspectFinalLanding(finalUrl, proxy.connectionUrl);
    const successfulBrowserAttempts = browserResult.attempts.filter(
      (attempt) => attempt.resultStatus === "success",
    );
    const attemptResults = browserResult.attempts.map((attempt) => ({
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
    const allOfferDomains = Array.from(
      new Set(attemptResults.map((attempt) => attempt.domain).filter(Boolean)),
    );
    const allFinalUrls = Array.from(
      new Set(attemptResults.map((attempt) => attempt.url).filter(Boolean)),
    );
    const offersFound = allOfferDomains.length;
    const bestSuccessfulAttempt = attemptResults.find(
      (attempt) => attempt.status === "success" && attempt.domain && attempt.url,
    );
    const failureCategory = getDominantFailureCategory(browserResult.attempts, browserResult.error);

    return {
      country,
      proxyLabel,
      finalUrl,
      finalDomain,
      redirectCount,
      status,
      chain: firstAttempt?.path.map((step) => ({
        url: step.url,
        status: step.status,
      })) ?? [],
      landingSummary: landingInspection.summary,
      offerCandidates: landingInspection.candidates,
      proxyUsedMasked: proxy.masked,
      proxyStatus: proxy.status,
      verdict: browserResult.stability,
      browserResult,
      error: browserResult.error,
      attemptsRun: browserResult.debug.attemptsRun,
      offersFound,
      reason:
        firstAttempt?.reason ||
        browserResult.error ||
        (offersFound ? "Offer detected." : "No final offer found."),
      failureCategory,
      journeyTimeline: firstAttempt?.journeyTimeline ?? [],
      offerConfidence: firstAttempt?.offerConfidence ?? 0,
      detectedFields: firstAttempt?.detectedFields,
      attemptedFinalUrl: firstAttempt?.attemptedFinalUrl,
      attemptedFinalDomain: firstAttempt?.attemptedFinalDomain,
      finalNavigationStatus: firstAttempt?.finalNavigationStatus,
      attempts: browserResult.debug.attemptsRun,
      successfulAttempts: successfulBrowserAttempts.length,
      offerCount: allOfferDomains.length,
      bestOffer: bestSuccessfulAttempt
        ? { domain: bestSuccessfulAttempt.domain, url: bestSuccessfulAttempt.url }
        : null,
      allOfferDomains,
      allFinalUrls,
      attemptResults,
    };
  } catch (error) {
    const errorMessage = getBrowserErrorMessage(error);
    const failureCategory = classifyFailure(errorMessage);
    const fallbackResult = emptyGeoResult({
      country,
      proxyLabel,
      initialUrl,
      proxyStatus: proxy.connectionUrl ? "Failed" : proxy.status,
      proxyUsedMasked: proxy.masked,
      error: errorMessage,
    });
    fallbackResult.browserResult = createEmptyBrowserResult(
      initialUrl,
      {
        browserLaunched: false,
        proxyAttached: Boolean(proxy.parsed),
        firstUrlLoaded: initialUrl,
        lastUrlReached: "",
        errorMessage,
        attemptsRequested: attempts,
        attemptsRun: 0,
        attemptsFailed: 0,
        lastSuccessfulUrl: "",
        ctaExtractionRan: false,
      },
      errorMessage,
    );
    fallbackResult.failureCategory = failureCategory;
    fallbackResult.reason = getCleanFailureReason(failureCategory, errorMessage);
    fallbackResult.journeyTimeline = [
      {
        event: "failed_reason",
        detail: fallbackResult.reason,
      },
    ];
    return fallbackResult;
  }
}

async function runBrowserInspection({
  initialUrl,
  attempts,
  proxy,
  timing,
  country,
  proxyUsedMasked,
}: {
  initialUrl: string;
  attempts: number;
  proxy: ParsedProxy | null;
  timing: BrowserTiming;
  country: string;
  proxyUsedMasked: string;
}): Promise<BrowserResult> {
  const debug: BrowserDebug = {
    browserLaunched: false,
    proxyAttached: Boolean(proxy),
    firstUrlLoaded: initialUrl,
    lastUrlReached: "",
    errorMessage: "",
    attemptsRequested: attempts,
    attemptsRun: 0,
    attemptsFailed: 0,
    lastSuccessfulUrl: "",
    ctaExtractionRan: false,
  };
  const browserAttempts: BrowserAttempt[] = [];
  let browser: import("playwright").Browser;

  try {
    browser = await getReusableBrowser();
    debug.browserLaunched = true;
    console.info("[Smartlink Analyzer] Browser ready", {
      proxyAttached: debug.proxyAttached,
      attempts,
    });
  } catch (error) {
    console.error("RAW PLAYWRIGHT ERROR", error);
    const message = getBrowserErrorMessage(error);
    debug.errorMessage = message;
    console.error("[Smartlink Analyzer] Browser launch failed", {
      proxyAttached: debug.proxyAttached,
      error: message,
    });

    return createEmptyBrowserResult(initialUrl, debug, message);
  }

  for (let index = 0; index < attempts; index += 1) {
      if (index > 0) {
        await wait(timing.delayBetweenAttemptsMs);
      }

      try {
        const attemptResult = await runBrowserAttemptWithProtocolFallback({
          browser,
          proxy,
          country,
          attemptNumber: index + 1,
          initialUrl,
          timing,
        });
        browserAttempts.push(attemptResult);
        debug.attemptsRun += 1;
        debug.lastUrlReached = attemptResult.lastUrlReached;

        if (attemptResult.resultStatus === "success") {
          debug.lastSuccessfulUrl = attemptResult.finalRenderedUrl;
        } else if (attemptResult.resultStatus === "failed") {
          debug.attemptsFailed += 1;
          debug.errorMessage = attemptResult.error;
        } else {
          debug.errorMessage = attemptResult.error;
        }

        if (attemptResult.ctaCandidates.length > 0) {
          debug.ctaExtractionRan = true;
        }
      } catch (error) {
        const message = getBrowserErrorMessage(error);
        debug.attemptsRun += 1;
        debug.attemptsFailed += 1;
        debug.lastUrlReached = initialUrl;
        debug.errorMessage = message;
        browserAttempts.push(createFailedBrowserAttempt({
          attemptNumber: index + 1,
          initialUrl,
          lastUrlReached: initialUrl,
          error: message,
        }));
        console.error("[Smartlink Analyzer] Browser attempt failed", {
          attempt: index + 1,
          proxyAttached: debug.proxyAttached,
          error: message,
        });
      }
  }

  const firstAttempt =
    browserAttempts.find((attempt) => attempt.resultStatus === "success") ??
    browserAttempts[0];
  const stability = getStability(browserAttempts);
  const errorMessage = debug.errorMessage || "";
  const mainOfferPath = firstAttempt?.path ?? [];
  const offerEndpoint = getOfferEndpoint(mainOfferPath, initialUrl);
  const discoveredOffers = getDiscoveredOffers({
    attempts: browserAttempts,
    country,
    proxyUsedMasked,
  });

  return {
    attempts: browserAttempts,
    stability,
    stabilityScore: stability === "Stable" ? 100 : stability === "Partially Stable" ? 60 : 25,
    finalRenderedUrl: firstAttempt?.finalRenderedUrl ?? initialUrl,
    finalDomain: firstAttempt?.finalDomain ?? new URL(initialUrl).hostname,
    mainOfferConfidence: getMainOfferConfidence(mainOfferPath, stability),
    registerDetectionScore: getRegisterDetectionScore(mainOfferPath),
    offerEndpoint,
    mainOfferPath,
    ctaCandidates: firstAttempt?.ctaCandidates ?? [],
    discoveredOffers,
    fingerprint: firstAttempt?.fingerprint ?? "",
    debug,
    error:
      errorMessage && browserAttempts.every((attempt) => attempt.resultStatus === "failed")
        ? errorMessage
        : undefined,
  };
}

async function runBrowserAttemptWithProtocolFallback({
  browser,
  proxy,
  country,
  attemptNumber,
  initialUrl,
  timing,
}: {
  browser: import("playwright").Browser;
  proxy: ParsedProxy | null;
  country: string;
  attemptNumber: number;
  initialUrl: string;
  timing: BrowserTiming;
}) {
  const protocols = proxy?.protocolCandidates?.length
    ? proxy.protocolCandidates
    : [proxy?.protocol ?? ""].filter(Boolean);
  const protocolCandidates = protocols.length ? protocols : [""];
  let lastAttempt: BrowserAttempt | null = null;
  const protocolAttemptTimeline: JourneyTimelineEvent[] = [];

  for (const protocol of protocolCandidates) {
    const browserProfile = getBrowserProfile(country);
    const selectedUserAgent = getRandomItem(browserUserAgents);
    const selectedViewport = getRandomItem(browserViewports);
    const selectedDeviceScaleFactor = getRandomItem([1, 1.25, 1.5]);
    const browserEnvironment: BrowserEnvironmentEvidence = {
      proxyProtocol: proxy ? protocol : "direct",
      userAgent: selectedUserAgent,
      locale: browserProfile.locale,
      timezoneId: browserProfile.timezoneId,
      viewport: selectedViewport,
      headless: true,
    };
    let context: import("playwright").BrowserContext | null = null;
    let page: import("playwright").Page | null = null;
    const protocolTimeline: JourneyTimelineEvent[] = [
      {
        event: "proxy_protocol_attempt",
        domain: new URL(initialUrl).hostname,
        url: sanitizeJourneyUrl(initialUrl),
        detail: proxy ? `protocol:${protocol}` : "direct",
      },
    ];
    const attemptLifecycle: BrowserAttemptLifecycle = {
      finalCtaNavigationInProgress: false,
      lastNavigationRequest: "",
      lastResponseStatus: null,
      lastNextHopDomain: "",
    };
    protocolAttemptTimeline.push(...protocolTimeline);

    try {
      context = await browser.newContext({
        userAgent: selectedUserAgent,
        viewport: selectedViewport,
        deviceScaleFactor: selectedDeviceScaleFactor,
        isMobile: false,
        hasTouch: false,
        colorScheme: "light",
        locale: browserProfile.locale,
        timezoneId: browserProfile.timezoneId,
        proxy: proxy
          ? {
              server: `${protocol}://${proxy.host}:${proxy.port}`,
              username: proxy.username || undefined,
              password: proxy.password || undefined,
            }
          : undefined,
      });
      await applyBrowserStealth(context, browserProfile.locale);
      page = await context.newPage();

      await page.setExtraHTTPHeaders({
        "Accept-Language": `${browserProfile.locale},${browserProfile.locale.split("-")[0]};q=0.9`,
      });

      const attemptResult = await withTimeout(
        runBrowserAttempt({
          page,
          country,
          attemptNumber,
          initialUrl,
          timing,
          proxyProtocol: protocol || undefined,
          browserEnvironment,
          attemptLifecycle,
        }),
        maxBrowserAttemptDurationMs,
        "Browser attempt timed out.",
        {
          graceMs: 20_000,
          shouldUseGrace: () => attemptLifecycle.finalCtaNavigationInProgress,
          onGrace: () => {
            const graceEvent: JourneyTimelineEvent = {
              event: "final_cta_navigation_grace_started",
              url: attemptLifecycle.lastNavigationRequest,
              domain: attemptLifecycle.lastNextHopDomain || getSafeHostname(attemptLifecycle.lastNavigationRequest),
              detail: `status:${attemptLifecycle.lastResponseStatus ?? ""}`,
            };
            protocolTimeline.push(graceEvent);
            protocolAttemptTimeline.push(graceEvent);
          },
        },
      );
      attemptResult.journeyTimeline = dedupeJourneyTimeline([
        ...protocolAttemptTimeline,
        ...attemptResult.journeyTimeline,
      ]);
      lastAttempt = attemptResult;

      if (
        !proxy ||
        attemptResult.resultStatus !== "failed" ||
        !isProtocolRetryableFailure(attemptResult.failureCategory)
      ) {
        return attemptResult;
      }
    } catch (error) {
      const message = getBrowserErrorMessage(error);
      const failedAttempt = createFailedBrowserAttempt({
        attemptNumber,
        initialUrl,
        lastUrlReached: initialUrl,
        error: message,
        journeyTimeline: protocolTimeline,
      });
      failedAttempt.journeyTimeline = dedupeJourneyTimeline([
        ...protocolAttemptTimeline,
        ...failedAttempt.journeyTimeline,
      ]);
      lastAttempt = failedAttempt;
      logSanitizedJourneyTrace({
        country,
        attempt: failedAttempt,
        proxyProtocol: protocol || undefined,
        initialUrl,
      });

      if (!proxy || !isProtocolRetryableFailure(failedAttempt.failureCategory)) {
        return failedAttempt;
      }
    } finally {
      await page?.close().catch(() => undefined);
      await context?.close().catch(() => undefined);
    }
  }

  return lastAttempt ?? createFailedBrowserAttempt({
    attemptNumber,
    initialUrl,
    lastUrlReached: initialUrl,
    error: "Browser render failed.",
  });
}

async function getReusableBrowser() {
  if (!sharedBrowserPromise) {
    sharedBrowserPromise = launchReusableBrowser();
  }

  try {
    const browser = await sharedBrowserPromise;

    if (!browser.isConnected()) {
      sharedBrowserPromise = launchReusableBrowser();
      return sharedBrowserPromise;
    }

    return browser;
  } catch (error) {
    sharedBrowserPromise = null;
    throw error;
  }
}

async function launchReusableBrowser() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
    ],
  });

  browser.on("disconnected", () => {
    sharedBrowserPromise = null;
  });

  return browser;
}

const browserUserAgents = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
];

const browserViewports = [
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1536, height: 864 },
];

const browserProfiles: Record<string, { locale: string; timezoneId: string }> = {
  US: { locale: "en-US", timezoneId: "America/New_York" },
  UK: { locale: "en-GB", timezoneId: "Europe/London" },
  CA: { locale: "en-CA", timezoneId: "America/Toronto" },
  AU: { locale: "en-AU", timezoneId: "Australia/Sydney" },
  NZ: { locale: "en-NZ", timezoneId: "Pacific/Auckland" },
  DE: { locale: "de-DE", timezoneId: "Europe/Berlin" },
  FR: { locale: "fr-FR", timezoneId: "Europe/Paris" },
  IT: { locale: "it-IT", timezoneId: "Europe/Rome" },
  ES: { locale: "es-ES", timezoneId: "Europe/Madrid" },
};

function getBrowserProfile(country: string) {
  return browserProfiles[country] ?? { locale: "en-US", timezoneId: "UTC" };
}

function getRandomItem<T>(items: readonly T[]) {
  return items[Math.floor(Math.random() * items.length)];
}

async function applyBrowserStealth(
  context: import("playwright").BrowserContext,
  locale: string,
) {
  const language = locale.split("-")[0] || "en";

  await context.addInitScript(
    ({ localeValue, languageValue }) => {
      Object.defineProperty(navigator, "webdriver", {
        get: () => undefined,
      });
      Object.defineProperty(navigator, "languages", {
        get: () => [localeValue, languageValue, "en"],
      });
      Object.defineProperty(navigator, "plugins", {
        get: () => [
          { name: "Chrome PDF Plugin" },
          { name: "Chrome PDF Viewer" },
          { name: "Native Client" },
        ],
      });

      const originalQuery = window.navigator.permissions?.query?.bind(window.navigator.permissions);

      if (originalQuery) {
        window.navigator.permissions.query = (parameters) => {
          if (parameters?.name === "notifications") {
            return Promise.resolve({
              name: "notifications",
              state: Notification.permission,
              onchange: null,
              addEventListener: () => undefined,
              removeEventListener: () => undefined,
              dispatchEvent: () => false,
            } as PermissionStatus);
          }

          return originalQuery(parameters);
        };
      }
    },
    {
      localeValue: locale,
      languageValue: language,
    },
  );
}

async function performHumanStartupBehavior(page: import("playwright").Page) {
  await Promise.allSettled([
    page.mouse.move(24 + Math.floor(Math.random() * 80), 24 + Math.floor(Math.random() * 80), {
      steps: 4 + Math.floor(Math.random() * 4),
    }),
    page.waitForTimeout(180 + Math.floor(Math.random() * 320)),
  ]);

  await Promise.allSettled([
    page.mouse.wheel(0, 90 + Math.floor(Math.random() * 160)),
    page.waitForTimeout(220 + Math.floor(Math.random() * 380)),
  ]);
}

async function waitForPageSettled(
  page: import("playwright").Page,
  fallbackTimeoutMs = pageSettleTimeoutMs,
) {
  await Promise.allSettled([
    page.waitForLoadState("domcontentloaded", { timeout: Math.min(fallbackTimeoutMs, 2500) }),
    page.waitForLoadState("networkidle", { timeout: Math.min(fallbackTimeoutMs, 3500) }),
    page.evaluate(
      ({ quietMs, timeoutMs }) =>
        new Promise<void>((resolve) => {
          let settledTimer = window.setTimeout(done, quietMs);
          const timeoutTimer = window.setTimeout(done, timeoutMs);
          const observer = new MutationObserver(() => {
            window.clearTimeout(settledTimer);
            settledTimer = window.setTimeout(done, quietMs);
          });

          function done() {
            window.clearTimeout(settledTimer);
            window.clearTimeout(timeoutTimer);
            observer.disconnect();
            resolve();
          }

          observer.observe(document.documentElement, {
            attributes: true,
            childList: true,
            subtree: true,
          });
        }),
      {
        quietMs: mutationQuietMs,
        timeoutMs: Math.min(fallbackTimeoutMs, pageSettleTimeoutMs),
      },
    ),
    page.evaluate(() => document.fonts?.ready?.then(() => undefined)).catch(() => undefined),
  ]);
}

function isRecoverableNavigationEvaluationError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");

  return /execution context was destroyed|cannot find context|target page, context or browser has been closed|target closed|context.*closed|navigation/i.test(message);
}

async function waitForContextRecovery({
  page,
  journeyTimeline,
  reason,
}: {
  page: import("playwright").Page;
  journeyTimeline?: JourneyTimelineEvent[];
  reason: string;
}) {
  journeyTimeline?.push({
    event: "context_recovery_wait_started",
    url: sanitizeJourneyUrl(page.url()),
    domain: getSafeHostname(page.url()),
    detail: truncateText(reason, 120),
  });

  await Promise.allSettled([
    page.waitForLoadState("domcontentloaded", { timeout: 5000 }),
    page.waitForLoadState("load", { timeout: 7000 }),
    page.waitForLoadState("networkidle", { timeout: 7000 }),
    page.waitForFunction(
      () => Boolean(document.body) && ["interactive", "complete"].includes(document.readyState),
      { timeout: 7000 },
    ),
    page.waitForTimeout(450),
  ]);
}

async function evaluateWithContextRecovery<T, Arg>({
  page,
  pageFunction,
  arg,
  journeyTimeline,
  label,
}: {
  page: import("playwright").Page;
  pageFunction: (arg: Arg) => T | Promise<T>;
  arg: Arg;
  journeyTimeline?: JourneyTimelineEvent[];
  label: string;
}) {
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const result = await page.evaluate(pageFunction as never, arg) as T;

      if (attempt > 0) {
        journeyTimeline?.push({
          event: "context_recovery_success",
          url: sanitizeJourneyUrl(page.url()),
          domain: getSafeHostname(page.url()),
          detail: `${label}:attempt:${attempt + 1}`,
        });
      }

      return result;
    } catch (error) {
      lastError = error;

      if (!isRecoverableNavigationEvaluationError(error) || attempt >= 2) {
        break;
      }

      const message = getBrowserErrorMessage(error);
      journeyTimeline?.push({
        event: "execution_context_destroyed_detected",
        url: sanitizeJourneyUrl(page.url()),
        domain: getSafeHostname(page.url()),
        detail: `${label}:${message}`,
      });
      journeyTimeline?.push({
        event: "context_recovery_retry",
        url: sanitizeJourneyUrl(page.url()),
        domain: getSafeHostname(page.url()),
        detail: `${label}:attempt:${attempt + 2}`,
      });
      await waitForContextRecovery({ page, journeyTimeline, reason: message });
      journeyTimeline?.push({
        event: "inspect_retry_after_navigation",
        url: sanitizeJourneyUrl(page.url()),
        domain: getSafeHostname(page.url()),
        detail: label,
      });
    }
  }

  journeyTimeline?.push({
    event: "context_recovery_failed",
    url: sanitizeJourneyUrl(page.url()),
    domain: getSafeHostname(page.url()),
    detail: `${label}:${getBrowserErrorMessage(lastError)}`,
  });
  throw lastError;
}

async function waitForJourneyStability({
  page,
  timeoutMs,
  journeyTimeline,
}: {
  page: import("playwright").Page;
  timeoutMs: number;
  journeyTimeline: JourneyTimelineEvent[];
}) {
  let activePage = page;
  let lastUrl = sanitizeJourneyUrl(activePage.url());
  let lastChangeAt = Date.now();
  const startedAt = Date.now();
  let popupHandled = false;

  journeyTimeline.push({
    event: "js_redirect_wait",
    url: sanitizeJourneyUrl(activePage.url()),
    domain: getSafeHostname(activePage.url()),
    detail: String(timeoutMs),
  });

  const popupPromise = activePage
    .waitForEvent("popup", { timeout: timeoutMs })
    .then(async (popup) => {
      await popup.waitForLoadState("domcontentloaded", { timeout: 5000 }).catch(() => undefined);
      return popup;
    })
    .catch(() => null);

  while (Date.now() - startedAt < timeoutMs) {
    const popup = popupHandled ? null : await Promise.race([
      popupPromise,
      activePage.waitForTimeout(350).then(() => null),
    ]);

    if (popup) {
      popupHandled = true;
      journeyTimeline.push({
        event: "popup_opened",
        url: sanitizeJourneyUrl(popup.url()),
        domain: getSafeHostname(popup.url()),
      });
      activePage = popup;
      lastUrl = sanitizeJourneyUrl(activePage.url());
      lastChangeAt = Date.now();
    }

    await waitForPageSettled(activePage, 1800);
    const currentUrl = sanitizeJourneyUrl(activePage.url());

    if (currentUrl && currentUrl !== lastUrl) {
      journeyTimeline.push({
        event: "url_changed",
        url: currentUrl,
        domain: getSafeHostname(currentUrl),
      });
      lastUrl = currentUrl;
      lastChangeAt = Date.now();
    }

    let metadata = await getRenderedPageMetadata(activePage, journeyTimeline).catch(() => null);
    if (metadata) {
      metadata = await waitForLoaderCompletion({
        page: activePage,
        metadata,
        journeyTimeline,
        timeoutMs: Math.min(20_000, Math.max(8_000, timeoutMs)),
      });
    }

    if (metadata) {
      const challenge = getChallengeDetection(metadata);

      if (challenge.category && challenge.category !== "empty_script_page") {
        journeyTimeline.push({
          event: "challenge_detected",
          url: sanitizeJourneyUrl(activePage.url()),
          domain: getSafeHostname(activePage.url()),
          detail: challenge.reason,
        });
        break;
      }
    }

    if (metadata?.iframeCount) {
      journeyTimeline.push({
        event: "iframe_detected",
        url: sanitizeJourneyUrl(activePage.url()),
        domain: getSafeHostname(activePage.url()),
        detail: String(metadata.iframeCount),
      });
    }

    if (metadata && (metadata.iframeFormCount > 0 || metadata.iframeInputFields > 0)) {
      journeyTimeline.push({
        event: "iframe_form_detected",
        url: sanitizeJourneyUrl(activePage.url()),
        domain: getSafeHostname(activePage.url()),
        detail: `${metadata.iframeFormCount}:${metadata.iframeInputFields}`,
      });
      break;
    }

    if (metadata) {
      const finalCheck = detectFinalOfferPage({
        url: normalizePageUrl(activePage.url(), page.url()),
        title: metadata.title,
        metaText: `${metadata.metaText} ${metadata.formText}`,
        pageType: classifyPage({
          url: activePage.url(),
          title: metadata.title,
          formCount: metadata.formCount,
          emailFields: metadata.emailFields,
          passwordFields: metadata.passwordFields,
          ctaText: metadata.ctaCandidates[0]?.label ?? "",
        }),
        fields: getDetectedFields(metadata),
        initialUrl: page.url(),
        clickedSteps: 0,
        navigationError: "",
        challenge: getChallengeDetection(metadata),
        inspection: getDomInspection(metadata),
      });

      if (finalCheck.finalPageDetected) {
        break;
      }
    }

    if (Date.now() - lastChangeAt >= 1200) {
      journeyTimeline.push({
        event: "stability_reached",
        url: sanitizeJourneyUrl(activePage.url()),
        domain: getSafeHostname(activePage.url()),
      });
      break;
    }
  }

  let finalMetadata = await getRenderedPageMetadata(activePage, journeyTimeline).catch(() => null);
  if (finalMetadata) {
    finalMetadata = await waitForLoaderCompletion({
      page: activePage,
      metadata: finalMetadata,
      journeyTimeline,
      timeoutMs: Math.min(20_000, Math.max(8_000, timeoutMs)),
    });
  }

  if (finalMetadata && !finalMetadata.title && finalMetadata.visibleTextLength < 40 && finalMetadata.visibleInputs === 0) {
    journeyTimeline.push({
      event: "empty_page_waited",
      url: sanitizeJourneyUrl(activePage.url()),
      domain: getSafeHostname(activePage.url()),
      detail: String(timeoutMs),
    });
  }

  return activePage;
}

async function getJourneyDomMarker(
  page: import("playwright").Page,
  journeyTimeline?: JourneyTimelineEvent[],
) {
  return evaluateWithContextRecovery({
    page,
    journeyTimeline,
    label: "getJourneyDomMarker",
    arg: null,
    pageFunction: () => {
    const body = document.body;
    const text = (body?.innerText || body?.textContent || "").replace(/\s+/g, " ").trim();
    const controlSignature = Array.from(
      document.querySelectorAll(
        "a,button,input[type='button'],input[type='submit'],[role='button'],[onclick],[data-url],[data-href],[data-target],[data-redirect],[data-link],[data-click]",
      ),
    )
      .slice(0, 60)
      .map((element) => {
        const htmlElement = element as HTMLElement;
        const style = window.getComputedStyle(element);
        const rect = htmlElement.getBoundingClientRect();
        const visible =
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity || "1") > 0 &&
          rect.width > 0 &&
          rect.height > 0;
        const label = (htmlElement.innerText || htmlElement.textContent || htmlElement.getAttribute("aria-label") || htmlElement.getAttribute("title") || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 60);
        const target =
          htmlElement.getAttribute("href") ||
          htmlElement.getAttribute("data-url") ||
          htmlElement.getAttribute("data-href") ||
          htmlElement.getAttribute("data-target") ||
          htmlElement.getAttribute("data-redirect") ||
          htmlElement.getAttribute("data-link") ||
          htmlElement.getAttribute("data-click") ||
          "";

        return [
          element.tagName.toLowerCase(),
          htmlElement.className || "",
          visible ? "visible" : "hidden",
          style.cursor,
          label,
          target.slice(0, 80),
        ].join(":");
      })
      .join("|");

    return `${document.documentElement?.outerHTML?.length || 0}:${text.length}:${text.slice(0, 120)}:${controlSignature}`;
    },
  }).catch(() => "");
}

type JourneyDomStateFingerprint = {
  key: string;
  visibleTextFingerprint: string;
  visibleCtaLabels: string[];
  visibleButtonLinkLabels: string[];
  activeQuestionText: string;
  visibleImageSrcs: string[];
  nodeCount: number;
  documentHeight: number;
  bodyTextLength: number;
  domMarker: string;
  visibleCandidateCount: number;
  hiddenCandidateCount: number;
};

async function collectJourneyDomStateFingerprint(
  page: import("playwright").Page,
  journeyTimeline?: JourneyTimelineEvent[],
): Promise<JourneyDomStateFingerprint | null> {
  try {
    const [domMarker, state] = await Promise.all([
      getJourneyDomMarker(page, journeyTimeline),
      evaluateWithContextRecovery({
        page,
        journeyTimeline,
        label: "collectJourneyDomStateFingerprint",
        arg: null,
        pageFunction: () => {
        const normalize = (value: string | null | undefined) =>
          (value || "").replace(/\s+/g, " ").trim();
        const isVisible = (element: Element) => {
          const htmlElement = element as HTMLElement;
          const style = window.getComputedStyle(htmlElement);
          const rect = htmlElement.getBoundingClientRect();

          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity || "1") > 0 &&
            rect.width > 0 &&
            rect.height > 0
          );
        };
        const getElementLabel = (element: Element) =>
          normalize(
            (element as HTMLElement).innerText ||
              element.textContent ||
              element.getAttribute("aria-label") ||
              element.getAttribute("title") ||
              element.getAttribute("value") ||
              element.querySelector("img")?.getAttribute("alt") ||
              "",
          ).slice(0, 120);
        const sanitizeSrc = (value: string | null | undefined) => {
          if (!value) return "";

          try {
            const parsed = new URL(value, window.location.href);
            return `${parsed.hostname}${parsed.pathname}`.slice(0, 160);
          } catch {
            return value.split("?")[0].slice(0, 160);
          }
        };
        const candidateElements = Array.from(
          document.querySelectorAll(
            "a,button,input[type='button'],input[type='submit'],[role='button'],[onclick],[data-url],[data-href],[data-target],[data-redirect],[data-link],[data-click]",
          ),
        );
        const visibleCandidateElements = candidateElements.filter(isVisible);
        const visibleButtonLinkLabels = visibleCandidateElements
          .map(getElementLabel)
          .filter(Boolean)
          .slice(0, 20);
        const visibleCtaLabels = visibleButtonLinkLabels
          .filter((label) =>
            /\b(continue|weiter|fortfahren|ja|yes|ok|okay|ich stimme zu|start|next|enter|verify|proceed|claim|open|visit)\b/i.test(label),
          )
          .slice(0, 20);
        const questionElement = Array.from(
          document.querySelectorAll("h1,h2,h3,h4,[class*='question' i],[id*='question' i],[class*='step' i],[id*='step' i]"),
        )
          .filter(isVisible)
          .map(getElementLabel)
          .find(Boolean) || "";
        const bodyText = normalize(document.body?.innerText || document.body?.textContent || "");
        const visibleImageSrcs = Array.from(document.images)
          .filter(isVisible)
          .map((image) => sanitizeSrc(image.currentSrc || image.src))
          .filter(Boolean)
          .slice(0, 20);

        return {
          visibleTextFingerprint: bodyText.slice(0, 300),
          visibleCtaLabels,
          visibleButtonLinkLabels,
          activeQuestionText: questionElement || bodyText.slice(0, 160),
          visibleImageSrcs,
          nodeCount: document.querySelectorAll("*").length,
          documentHeight: Math.max(
            document.body?.scrollHeight || 0,
            document.documentElement?.scrollHeight || 0,
            document.body?.offsetHeight || 0,
            document.documentElement?.offsetHeight || 0,
          ),
          bodyTextLength: bodyText.length,
          visibleCandidateCount: visibleCandidateElements.length,
          hiddenCandidateCount: candidateElements.length - visibleCandidateElements.length,
        };
        },
      }),
    ]);

    const key = [
      state.visibleTextFingerprint,
      state.visibleCtaLabels.join("|"),
      state.visibleButtonLinkLabels.join("|"),
      state.activeQuestionText,
      state.visibleImageSrcs.join("|"),
      state.nodeCount,
      state.documentHeight,
      state.bodyTextLength,
      state.visibleCandidateCount,
      state.hiddenCandidateCount,
      domMarker,
    ].join("::");

    return {
      ...state,
      key,
      domMarker,
    };
  } catch {
    return null;
  }
}

function getDomStateTimelineDetail(state: JourneyDomStateFingerprint | null) {
  if (!state) {
    return "unavailable";
  }

  return [
    `text:${truncateText(state.visibleTextFingerprint, 80)}`,
    `ctas:${state.visibleCtaLabels.join(",").slice(0, 80) || "none"}`,
    `question:${truncateText(state.activeQuestionText, 80) || "none"}`,
    `nodes:${state.nodeCount}`,
    `height:${state.documentHeight}`,
    `body:${state.bodyTextLength}`,
    `visibleCandidates:${state.visibleCandidateCount}`,
    `hiddenCandidates:${state.hiddenCandidateCount}`,
  ].join("|");
}

function hasMeaningfulDomStateProgress(
  before: JourneyDomStateFingerprint | null,
  after: JourneyDomStateFingerprint | null,
) {
  if (!before || !after) {
    return false;
  }

  return (
    before.key !== after.key ||
    before.visibleTextFingerprint !== after.visibleTextFingerprint ||
    before.visibleCtaLabels.join("|") !== after.visibleCtaLabels.join("|") ||
    before.visibleButtonLinkLabels.join("|") !== after.visibleButtonLinkLabels.join("|") ||
    before.activeQuestionText !== after.activeQuestionText ||
    before.visibleImageSrcs.join("|") !== after.visibleImageSrcs.join("|") ||
    before.nodeCount !== after.nodeCount ||
    before.documentHeight !== after.documentHeight ||
    before.bodyTextLength !== after.bodyTextLength ||
    before.domMarker !== after.domMarker ||
    before.visibleCandidateCount !== after.visibleCandidateCount ||
    before.hiddenCandidateCount !== after.hiddenCandidateCount
  );
}

async function waitForDelayedContinuationCandidate({
  page,
  currentUrl,
  initialUrl,
  visitedUrls,
  visitedCandidateKeys,
  journeyTimeline,
}: {
  page: import("playwright").Page;
  currentUrl: string;
  initialUrl: string;
  visitedUrls: Set<string>;
  visitedCandidateKeys: Set<string>;
  journeyTimeline: JourneyTimelineEvent[];
}) {
  const maxRounds = 3;
  let lastState = await collectJourneyDomStateFingerprint(page, journeyTimeline);
  let latestMetadata = await getRenderedPageMetadata(page, journeyTimeline);
  let changed = false;

  journeyTimeline.push({
    event: "delayed_cta_wait_started",
    url: sanitizeJourneyUrl(currentUrl),
    domain: getSafeHostname(currentUrl),
    detail: `rounds:${maxRounds}`,
  });

  for (let round = 1; round <= maxRounds; round += 1) {
    journeyTimeline.push({
      event: "delayed_cta_wait_round",
      url: sanitizeJourneyUrl(page.url()),
      domain: getSafeHostname(page.url()),
      detail: `round:${round}`,
    });

    const beforeMarker = lastState?.domMarker || await getJourneyDomMarker(page, journeyTimeline);
    await Promise.race([
      page.waitForFunction(
        (marker) => {
          const body = document.body;
          const text = (body?.innerText || body?.textContent || "").replace(/\s+/g, " ").trim();
          const controls = Array.from(
            document.querySelectorAll(
              "a,button,input[type='button'],input[type='submit'],[role='button'],[onclick],[data-url],[data-href],[data-target],[data-redirect],[data-link],[data-click]",
            ),
          )
            .slice(0, 60)
            .map((element) => {
              const htmlElement = element as HTMLElement;
              const style = window.getComputedStyle(htmlElement);
              const rect = htmlElement.getBoundingClientRect();
              const visible =
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                Number(style.opacity || "1") > 0 &&
                rect.width > 0 &&
                rect.height > 0;
              const label = (htmlElement.innerText || htmlElement.textContent || htmlElement.getAttribute("aria-label") || htmlElement.getAttribute("title") || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 60);

              return [
                element.tagName.toLowerCase(),
                htmlElement.className || "",
                visible ? "visible" : "hidden",
                style.cursor,
                label,
              ].join(":");
            })
            .join("|");
          const current = `${document.documentElement?.outerHTML?.length || 0}:${text.length}:${text.slice(0, 120)}:${controls}`;

          return current !== marker;
        },
        beforeMarker,
        { timeout: 3000 + round * 300 },
      ).catch(() => null),
      page.waitForLoadState("networkidle", { timeout: 3000 + round * 300 }).catch(() => null),
    ]);

    const nextState = await collectJourneyDomStateFingerprint(page, journeyTimeline);
    const stateChanged = hasMeaningfulDomStateProgress(lastState, nextState);
    if (stateChanged) {
      changed = true;
      journeyTimeline.push({
        event: "delayed_dom_mutation_detected",
        url: sanitizeJourneyUrl(page.url()),
        domain: getSafeHostname(page.url()),
        detail: `round:${round}:${getDomStateTimelineDetail(nextState)}`,
      });
    }

    latestMetadata = await getRenderedPageMetadata(page, journeyTimeline);
    const candidate = await discoverContinuationCandidate({
      metadata: latestMetadata,
      currentUrl: page.url(),
      initialUrl,
      visitedUrls,
      visitedCandidateKeys,
      currentDomStateKey: nextState?.key,
      journeyTimeline,
    });

    if (candidate) {
      journeyTimeline.push({
        event: "delayed_cta_detected",
        url: sanitizeJourneyUrl(candidate.url || page.url()),
        domain: getSafeHostname(candidate.url || page.url()),
        detail: `round:${round}:${truncateText(candidate.label, 80)}`,
      });
      return {
        candidate,
        metadata: latestMetadata,
        changed,
      };
    }

    lastState = nextState;
  }

  journeyTimeline.push({
    event: "delayed_cta_wait_exhausted",
    url: sanitizeJourneyUrl(page.url()),
    domain: getSafeHostname(page.url()),
    detail: changed ? "dom_changed_no_candidate" : "no_dom_change_after_wait",
  });

  return {
    candidate: null,
    metadata: latestMetadata,
    changed,
  };
}

async function installHistoryApiTracker(page: import("playwright").Page) {
  await page.evaluate(() => {
    const state = window as Window & {
      __rkbHistoryChanged?: boolean;
      __rkbHistoryTrackerInstalled?: boolean;
    };

    state.__rkbHistoryChanged = false;

    if (state.__rkbHistoryTrackerInstalled) {
      return;
    }

    state.__rkbHistoryTrackerInstalled = true;
    const markChanged = () => {
      state.__rkbHistoryChanged = true;
    };
    const pushState = history.pushState.bind(history);
    const replaceState = history.replaceState.bind(history);
    history.pushState = (...args) => {
      const beforeUrl = window.location.href;
      const result = pushState(...args);
      if (window.location.href !== beforeUrl) {
        markChanged();
      }
      return result;
    };
    history.replaceState = (...args) => {
      const beforeUrl = window.location.href;
      const result = replaceState(...args);
      if (window.location.href !== beforeUrl) {
        markChanged();
      }
      return result;
    };
    window.addEventListener("popstate", markChanged);
  }).catch(() => undefined);
}

async function didHistoryApiChange(page: import("playwright").Page) {
  return page.evaluate(() => Boolean((window as Window & { __rkbHistoryChanged?: boolean }).__rkbHistoryChanged))
    .catch(() => false);
}

function getPlaywrightRedirectCount(response: import("playwright").Response | null) {
  let count = 0;
  let request: import("playwright").Request | null | undefined = response?.request();

  while (request?.redirectedFrom()) {
    count += 1;
    request = request.redirectedFrom();
  }

  return count;
}

function sanitizeJourneyUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}

function getSafeHostname(value: string) {
  try {
    return new URL(value).hostname;
  } catch {
    return "";
  }
}

function isInvalidCtaHref(value: string) {
  const normalized = value.trim().toLowerCase();

  return (
    !normalized ||
    normalized === "#" ||
    normalized === "javascript:;" ||
    normalized === "javascript:void(0)" ||
    normalized === "javascript:void(0);" ||
    normalized === "void(0)" ||
    normalized === "void(0);" ||
    normalized === "null:void(0)" ||
    normalized === "null:void(0);" ||
    normalized.startsWith("javascript:void") ||
    normalized.startsWith("javascript:;") ||
    normalized.startsWith("data:") ||
    normalized.startsWith("blob:") ||
    normalized.startsWith("mailto:") ||
    normalized.startsWith("tel:")
  );
}

function attachJourneyNetworkInspector(
  page: import("playwright").Page,
  networkDomains: Set<string>,
) {
  const recordUrl = (value: string) => {
    try {
      const url = new URL(value);

      if (url.protocol === "http:" || url.protocol === "https:") {
        networkDomains.add(url.hostname);
      }
    } catch {
      // Ignore malformed network records.
    }
  };
  const onRequest = (request: import("playwright").Request) => recordUrl(request.url());
  const onResponse = (response: import("playwright").Response) => recordUrl(response.url());

  page.on("request", onRequest);
  page.on("response", onResponse);

  return () => {
    page.off("request", onRequest);
    page.off("response", onResponse);
  };
}

function isSafeContinuationLabel(label: string) {
  const normalized = label.toLowerCase();

  if (/\b(download|install|apk|payment|pay|buy|purchase|checkout|login|log in|sign in|subscribe|unsubscribe|submit|delete|remove|cancel)\b/.test(normalized)) {
    return false;
  }

  return ctaWords.some((word) => normalized.includes(word));
}

function isNeutralContinuationLabel(label: string) {
  const normalized = label.trim().toLowerCase();

  return /^(ja|yes|ok|okay|continue|weiter|fortfahren|start)$/.test(normalized);
}

function isSameDomainContinuationUrl(candidateUrl: string, currentUrl: string) {
  try {
    const candidate = new URL(candidateUrl);
    const current = new URL(currentUrl);
    const continuationPathPattern = /^\/(site\/)?(redirectpage|redirect|go|out|continue|next|click|start)(\/|$)/i;

    return (
      (candidate.protocol === "http:" || candidate.protocol === "https:") &&
      candidate.hostname === current.hostname &&
      sanitizeJourneyUrl(candidate.toString()) !== sanitizeJourneyUrl(current.toString()) &&
      continuationPathPattern.test(candidate.pathname)
    );
  } catch {
    return false;
  }
}

function isHardBlockCategory(category: FailureCategory | "") {
  return (
    category === "bot_challenge_detected" ||
    category === "captcha_detected" ||
    category === "access_denied" ||
    category === "javascript_required"
  );
}

function isNonTerminalNoOfferReason(reason: string) {
  return [
    "intermediate_no_offer_after_inspection",
    "cta_followed_no_offer",
    "reached_landing_no_form",
    "redirect_chain_ended_no_form",
    "no_cta_found",
  ].includes(reason);
}

function isContinuationPage(pageType: PageType) {
  return pageType === "Bridge Page" || pageType === "Landing Page";
}

type ContinuationRejectionReason =
  | "invalid_href"
  | "unsafe_protocol"
  | "same_page_no_change"
  | "blocked_domain"
  | "unsafe_label"
  | "submit_lead_form"
  | "missing_selector"
  | "unsupported_phase";

async function discoverContinuationCandidate({
  metadata,
  currentUrl,
  initialUrl,
  visitedUrls,
  visitedCandidateKeys,
  currentDomStateKey,
  journeyTimeline,
}: {
  metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>;
  currentUrl: string;
  initialUrl: string;
  visitedUrls: Set<string>;
  visitedCandidateKeys: Set<string>;
  currentDomStateKey?: string;
  journeyTimeline: JourneyTimelineEvent[];
}) {
  const hintCandidates: CtaCandidate[] = [
    ...metadata.metaRefreshHints.map((url) => ({
      label: "meta refresh",
      url,
      domain: getSafeHostname(url),
      confidence: "High" as const,
      reason: "meta refresh",
      safeToOpen: true,
      source: "meta_refresh" as const,
      score: 8,
    })),
    ...metadata.scriptRedirectHints.map((url) => ({
      label: "script redirect",
      url,
      domain: getSafeHostname(url),
      confidence: "High" as const,
      reason: "script location redirect",
      safeToOpen: true,
      source: "script_redirect" as const,
      score: 7,
    })),
  ];
  const candidates: CtaCandidate[] = [...metadata.ctaCandidates as CtaCandidate[], ...hintCandidates]
    .sort((first, second) => (second.score ?? 0) - (first.score ?? 0));

  for (const iframeUrl of metadata.iframeUrls) {
    journeyTimeline.push({
      event: "continuation_candidate_found",
      url: sanitizeJourneyUrl(iframeUrl),
      domain: getSafeHostname(iframeUrl),
      detail: "iframe:phase_2a",
    });
    journeyTimeline.push({
      event: "continuation_candidate_rejected",
      url: sanitizeJourneyUrl(iframeUrl),
      domain: getSafeHostname(iframeUrl),
      detail: "iframe:unsupported_phase",
    });
  }

  for (const candidate of candidates) {
    const source = candidate.source || "dom";
    const isJavaScriptCandidate = source === "onclick" || source === "script_redirect" || Boolean(candidate.jsStateCandidate);
    const sanitizedCandidateUrl = sanitizeJourneyUrl(candidate.url || "");
    const statefulCandidateKey =
      candidate.selector && !candidate.url && currentDomStateKey
        ? `:${currentDomStateKey}`
        : "";
    const candidateKey = `${sanitizeJourneyUrl(currentUrl)}:${source}:${candidate.label.toLowerCase()}:${sanitizedCandidateUrl}${statefulCandidateKey}`;
    journeyTimeline.push({
      event: "continuation_candidate_found",
      url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
      domain: getSafeHostname(candidate.url || currentUrl),
      detail: `${source}:${truncateText(candidate.label, 80)}`,
    });
    if (isJavaScriptCandidate) {
      journeyTimeline.push({
        event: "js_continuation_found",
        url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
        domain: getSafeHostname(candidate.url || currentUrl),
        detail: `${source}:${truncateText(candidate.label, 80)}`,
      });
    }
    if (candidate.url && (source === "onclick" || source === "script_redirect")) {
      journeyTimeline.push({
        event: "extracted_js_continuation_url",
        url: sanitizedCandidateUrl,
        domain: getSafeHostname(candidate.url),
        detail: `${source}:${truncateText(candidate.label, 80)}`,
      });
    }

    let rejectionReason: ContinuationRejectionReason | "" = "";
    const sameDomainContinuationAllowed =
      Boolean(candidate.url) &&
      isSameDomainContinuationUrl(candidate.url, currentUrl) &&
      isNeutralContinuationLabel(candidate.label);
    const urlProtocol = (() => {
      try {
        return candidate.url ? new URL(candidate.url).protocol : "";
      } catch {
        return "";
      }
    })();

    if (candidate.submitLeadForm) {
      rejectionReason = "submit_lead_form";
    } else if (candidate.unsafeProtocol) {
      rejectionReason = "unsafe_protocol";
    } else if (candidate.unsafeDestructive) {
      rejectionReason = "unsafe_label";
    } else if (candidate.url && urlProtocol && urlProtocol !== "http:" && urlProtocol !== "https:") {
      rejectionReason = "unsafe_protocol";
    } else if (candidate.invalidHrefIgnored && !candidate.url && !candidate.selector) {
      rejectionReason = "invalid_href";
    } else if (!candidate.url && !candidate.selector) {
      rejectionReason = "missing_selector";
    } else if (
      !candidate.jsStateCandidate &&
      !["meta_refresh", "script_redirect", "form_action"].includes(source) &&
      !isSafeContinuationLabel(candidate.label) &&
      !candidate.reason.includes("offer URL") &&
      !sameDomainContinuationAllowed
    ) {
      rejectionReason = "unsafe_label";
    } else if (visitedCandidateKeys.has(candidateKey)) {
      rejectionReason = "same_page_no_change";
    } else if (
      candidate.url &&
      visitedUrls.has(sanitizeJourneyUrl(candidate.url)) &&
      !candidate.selector
    ) {
      rejectionReason = "same_page_no_change";
    } else if (candidate.url && !isFollowableJourneyUrl(candidate.url, currentUrl, initialUrl) && !candidate.selector) {
      rejectionReason = "same_page_no_change";
    } else if (candidate.url) {
      const safetyError = await getUrlSafetyError(new URL(candidate.url)).catch(() => "blocked");

      if (safetyError) {
        rejectionReason = "blocked_domain";
      }
    }

    if (sameDomainContinuationAllowed && !rejectionReason) {
      journeyTimeline.push({
        event: "continuation_candidate_found",
        url: sanitizedCandidateUrl,
        domain: getSafeHostname(candidate.url),
        detail: `same_domain_redirectpage_allowed:${truncateText(candidate.label, 80)}`,
      });
    }
    if (candidate.surveyOptionCandidate && !rejectionReason) {
      journeyTimeline.push({
        event: "survey_option_cta_allowed",
        url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
        domain: getSafeHostname(candidate.url || currentUrl),
        detail: `${source}:${truncateText(candidate.label, 80)}`,
      });
    }
    if (candidate.positiveChildButton && !rejectionReason) {
      journeyTimeline.push({
        event: "positive_child_button_selected",
        url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
        domain: getSafeHostname(candidate.url || currentUrl),
        detail: `${source}:${truncateText(candidate.label, 80)}`,
      });
    }

    if (rejectionReason) {
      journeyTimeline.push({
        event: "continuation_candidate_rejected",
        url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
        domain: getSafeHostname(candidate.url || currentUrl),
        detail: `${source}:${rejectionReason}:${truncateText(candidate.label, 80)}`,
      });
      if (isJavaScriptCandidate) {
        journeyTimeline.push({
          event: "js_continuation_rejected",
          url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
          domain: getSafeHostname(candidate.url || currentUrl),
          detail: `${source}:${rejectionReason}:${truncateText(candidate.label, 80)}`,
        });
      }
      if (candidate.unsafeDestructive) {
        journeyTimeline.push({
          event: "unsafe_destructive_cta_rejected",
          url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
          domain: getSafeHostname(candidate.url || currentUrl),
          detail: `${source}:${truncateText(candidate.label, 80)}`,
        });
      }
      continue;
    }

    visitedCandidateKeys.add(candidateKey);
    journeyTimeline.push({
      event: "continuation_candidate_selected",
      url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
      domain: getSafeHostname(candidate.url || currentUrl),
      detail: `${source}:${truncateText(candidate.label, 80)}`,
    });
    if (candidate.surveyOptionCandidate) {
      journeyTimeline.push({
        event: "survey_option_selected",
        url: sanitizedCandidateUrl || sanitizeJourneyUrl(currentUrl),
        domain: getSafeHostname(candidate.url || currentUrl),
        detail: `${source}:${truncateText(candidate.label, 80)}`,
      });
    }
    return candidate;
  }

  return null;
}

function isFollowableJourneyUrl(candidate: string, currentUrl: string, initialUrl: string) {
  try {
    const candidateUrl = new URL(candidate);
    const current = new URL(currentUrl);
    const initial = new URL(initialUrl);

    if (candidateUrl.protocol !== "http:" && candidateUrl.protocol !== "https:") {
      return false;
    }

    if (sanitizeJourneyUrl(candidateUrl.toString()) === sanitizeJourneyUrl(current.toString())) {
      return false;
    }

    return (
      candidateUrl.hostname !== current.hostname ||
      candidateUrl.pathname !== current.pathname ||
      candidateUrl.hostname !== initial.hostname
    );
  } catch {
    return false;
  }
}

function getDetectedInputTypes(fields: DetectedFields) {
  return [
    fields.email ? "email" : "",
    fields.username ? "username" : "",
    fields.phone ? "phone" : "",
    fields.password ? "password" : "",
    fields.firstName ? "first_name" : "",
    fields.lastName ? "last_name" : "",
    fields.dateOfBirth ? "date_of_birth" : "",
    fields.zip ? "zip_postcode" : "",
    fields.registrationForm ? "registration_form" : "",
  ].filter(Boolean);
}

function logSanitizedJourneyTrace({
  country,
  attempt,
  proxyProtocol,
  initialUrl,
}: {
  country: string;
  attempt: BrowserAttempt;
  proxyProtocol?: string;
  initialUrl: string;
}) {
  const inputTypes = getDetectedInputTypes(attempt.detectedFields);

  console.info("[Smartlink Analyzer] Journey trace", {
    country,
    attempt: attempt.attempt,
    protocol: proxyProtocol || "direct",
    startDomain: new URL(initialUrl).hostname,
    reached: attempt.journeyTimeline
      .filter((event) => event.url || event.domain)
      .map((event) => ({
        event: event.event,
        domain: event.domain,
        path: event.url ? sanitizeJourneyUrl(event.url) : "",
      })),
    redirectCount: attempt.redirectCount,
    clickedCtas: attempt.journeyTimeline
      .filter((event) => event.event === "cta_clicked")
      .map((event) => event.detail || ""),
    detectedInputs: {
      count: attempt.detectedFields.visibleInputs,
      required: attempt.detectedFields.requiredInputs,
      types: inputTypes,
    },
    pageTitle: truncateText(attempt.pageTitle || "", 120),
    offerConfidence: attempt.offerConfidence,
    finalPageDetected: attempt.finalPageDetected,
    failureCategory: attempt.failureCategory || undefined,
    reason: attempt.noOfferReason || attempt.reason,
    blockedDiagnostics: shouldLogBlockedDiagnostics(attempt)
      ? attempt.pageDiagnostics
      : undefined,
  });
}

function shouldLogBlockedDiagnostics(attempt: BrowserAttempt) {
  return Boolean(
    (attempt.failureCategory &&
      ([
        "target_blocked",
        "bot_challenge_detected",
        "captcha_detected",
        "access_denied",
        "javascript_required",
        "empty_script_page",
      ].includes(attempt.failureCategory) ||
        attempt.noOfferReason === "intermediate_no_offer_after_inspection")) ||
      attempt.noOfferReason === "intermediate_no_offer_after_inspection",
  );
}

async function saveLocalFailureScreenshotIfNeeded({
  page,
  attempt,
  country,
}: {
  page: import("playwright").Page;
  attempt: BrowserAttempt;
  country: string;
}) {
  if (process.env.NODE_ENV === "production" || !shouldLogBlockedDiagnostics(attempt)) {
    return;
  }

  const safeCountry = country.replace(/[^a-z0-9_-]/gi, "").toUpperCase() || "AUTO";
  const safeReason = (attempt.noOfferReason || attempt.failureCategory || "blocked")
    .replace(/[^a-z0-9_-]/gi, "_")
    .slice(0, 60);
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const debugDir = join(process.cwd(), ".debug", "analyzer");
  const screenshotPath = join(
    debugDir,
    `${timestamp}_${safeCountry}_attempt-${attempt.attempt}_${safeReason}.png`,
  );

  try {
    await mkdir(debugDir, { recursive: true });
    await page.screenshot({
      path: screenshotPath,
      fullPage: true,
      timeout: 5000,
    });
    attempt.journeyTimeline = dedupeJourneyTimeline([
      ...attempt.journeyTimeline,
      {
        event: "screenshot_saved",
        detail: screenshotPath,
      },
    ]);
    console.info("[Smartlink Analyzer] Debug screenshot saved", {
      path: screenshotPath,
      country: safeCountry,
      attempt: attempt.attempt,
      reason: safeReason,
    });
  } catch (error) {
    console.warn("[Smartlink Analyzer] Debug screenshot failed", {
      country: safeCountry,
      attempt: attempt.attempt,
      error: getBrowserErrorMessage(error),
    });
  }
}

async function saveLocalHtmlSummaryIfNeeded({
  attempt,
  country,
}: {
  attempt: BrowserAttempt;
  country: string;
}) {
  if (process.env.NODE_ENV === "production" || !shouldLogBlockedDiagnostics(attempt)) {
    return;
  }

  const safeCountry = country.replace(/[^a-z0-9_-]/gi, "").toUpperCase() || "AUTO";
  const safeReason = (attempt.noOfferReason || attempt.failureCategory || "no_offer")
    .replace(/[^a-z0-9_-]/gi, "_")
    .slice(0, 60);
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const debugDir = join(process.cwd(), ".debug", "analyzer");
  const summaryPath = join(
    debugDir,
    `${timestamp}_${safeCountry}_attempt-${attempt.attempt}_${safeReason}.json`,
  );

  try {
    await mkdir(debugDir, { recursive: true });
    await writeFile(
      summaryPath,
      JSON.stringify(
        {
          country: safeCountry,
          attempt: attempt.attempt,
          resultStatus: attempt.resultStatus,
          failureCategory: attempt.failureCategory || "",
          reason: attempt.noOfferReason || attempt.reason,
          finalUrl: sanitizeJourneyUrl(attempt.finalRenderedUrl),
          finalDomain: attempt.finalDomain,
          pageTitle: truncateText(attempt.pageTitle || "", 120),
          offerConfidence: attempt.offerConfidence,
          detectedFields: attempt.detectedFields,
          diagnostics: attempt.pageDiagnostics,
          journeyTimeline: attempt.journeyTimeline.map((event) => ({
            event: event.event,
            url: event.url ? sanitizeJourneyUrl(event.url) : "",
            domain: event.domain || "",
            detail: event.detail || "",
          })),
        },
        null,
        2,
      ),
      "utf8",
    );
    console.info("[Smartlink Analyzer] Debug HTML summary saved", {
      path: summaryPath,
      country: safeCountry,
      attempt: attempt.attempt,
      reason: safeReason,
    });
  } catch (error) {
    console.warn("[Smartlink Analyzer] Debug HTML summary failed", {
      country: safeCountry,
      attempt: attempt.attempt,
      error: getBrowserErrorMessage(error),
    });
  }
}

type CtaExecutionPageState = {
  url: string;
  title: string;
  cookieCount: number;
  cookieNames: string[];
  localStorageKeys: string[];
  sessionStorageKeys: string[];
  frameCount: number;
  historyLength: number;
  domMarker: string;
};

type CtaExecutionNetworkRecord = {
  type: "request" | "response";
  url: string;
  domain: string;
  method?: string;
  status?: number;
};

type BrowserEnvironmentEvidence = {
  proxyProtocol: string;
  userAgent: string;
  locale: string;
  timezoneId: string;
  viewport: { width: number; height: number } | null;
  headless: boolean;
};

type BrowserAttemptLifecycle = {
  finalCtaNavigationInProgress: boolean;
  lastNavigationRequest: string;
  lastResponseStatus: number | null;
  lastNextHopDomain: string;
};

type CtaExecutionEvidence = {
  reason: string;
  country: string;
  attempt: number;
  depth: number;
  label: string;
  candidate: Record<string, unknown>;
  before: CtaExecutionPageState | null;
  after: CtaExecutionPageState | null;
  clickRawError: string;
  clickSanitizedError: string;
  gotoRawError: string;
  gotoSanitizedError: string;
  network: CtaExecutionNetworkRecord[];
  popupOpened: boolean;
  popupUrl: string;
  navigationResponseStatus: number | null;
  urlChanged: boolean;
  domChanged: boolean;
  historyChanged: boolean;
  cookiesChanged: boolean;
  localStorageChanged: boolean;
  sessionStorageChanged: boolean;
};

async function collectCtaExecutionPageState(
  page: import("playwright").Page,
): Promise<CtaExecutionPageState | null> {
  try {
    const [cookies, storageState, domMarker] = await Promise.all([
      page.context().cookies().catch(() => []),
      page
        .evaluate(() => ({
          title: document.title || "",
          localStorageKeys: Object.keys(window.localStorage || {}),
          sessionStorageKeys: Object.keys(window.sessionStorage || {}),
          historyLength: window.history.length || 0,
        }))
        .catch(() => ({
          title: "",
          localStorageKeys: [] as string[],
          sessionStorageKeys: [] as string[],
          historyLength: 0,
        })),
      getJourneyDomMarker(page),
    ]);

    return {
      url: sanitizeJourneyUrl(page.url()),
      title: truncateText(storageState.title || "", 160),
      cookieCount: cookies.length,
      cookieNames: Array.from(new Set(cookies.map((cookie) => cookie.name))).sort().slice(0, 80),
      localStorageKeys: storageState.localStorageKeys.sort().slice(0, 80),
      sessionStorageKeys: storageState.sessionStorageKeys.sort().slice(0, 80),
      frameCount: page.frames().length,
      historyLength: storageState.historyLength,
      domMarker,
    };
  } catch {
    return null;
  }
}

async function collectCtaCandidateEvidence({
  page,
  candidate,
  label,
  ctaHref,
}: {
  page: import("playwright").Page;
  candidate: CtaCandidate;
  label: string;
  ctaHref: string;
}) {
  const baseEvidence: Record<string, unknown> = {
    label,
    selector: candidate.selector || "",
    source: candidate.source || "",
    resolvedUrl: sanitizeJourneyUrl(ctaHref || candidate.url || ""),
    rawCandidateUrl: sanitizeJourneyUrl(candidate.url || ""),
    confidence: candidate.confidence,
    reason: candidate.reason,
    safeToOpen: candidate.safeToOpen,
    invalidHrefIgnored: Boolean(candidate.invalidHrefIgnored),
    extractedUrl: Boolean(candidate.extractedUrl),
  };

  if (!candidate.selector) {
    return baseEvidence;
  }

  try {
    const locator = page.locator(candidate.selector).first();
    const [elementEvidence, isVisible, isEnabled, boundingBox] = await Promise.all([
      locator
        .evaluate((element) => {
          const htmlElement = element as HTMLElement;
          const anchor = htmlElement.closest("a") as HTMLAnchorElement | null;
          const form = htmlElement.closest("form") as HTMLFormElement | null;
          const dataset: Record<string, string> = {};

          for (const [key, value] of Object.entries(htmlElement.dataset || {})) {
            dataset[key] = String(value);
          }

          return {
            tagName: htmlElement.tagName.toLowerCase(),
            rawHref:
              htmlElement.getAttribute("href") ||
              anchor?.getAttribute("href") ||
              "",
            rawOnclick: htmlElement.getAttribute("onclick") || "",
            dataset,
            outerHTML: (htmlElement.outerHTML || "").slice(0, 1000),
            parentFormAction: form?.getAttribute("action") || "",
            parentFormMethod: form?.getAttribute("method") || "",
            parentFormOuterHTML: (form?.outerHTML || "").slice(0, 1000),
          };
        })
        .catch(() => null),
      locator.isVisible({ timeout: 1000 }).catch(() => false),
      locator.isEnabled({ timeout: 1000 }).catch(() => false),
      locator.boundingBox({ timeout: 1000 }).catch(() => null),
    ]);

    return {
      ...baseEvidence,
      ...(elementEvidence || {}),
      isVisible,
      isEnabled,
      boundingBox,
    };
  } catch {
    return baseEvidence;
  }
}

async function resolvePointerInterceptorContainerSelector(
  page: import("playwright").Page,
  selector: string,
) {
  return page.locator(selector).first().evaluate((element) => {
    const actionableSelector = ".option-item,.tr-next-button,.submit-btn,.js-step--next,.js-next,.btn,.button,button,a,[role='button'],[onclick],[data-url],[data-href]";
    const unsafePattern = /\b(download|install|payment|pay|buy|purchase|checkout|login|sign in|delete|remove|cancel|decline|reject|logout|filter|menu|no|lÃ¶schen|loeschen|stornieren|ablehnen|nein)\b/i;
    const unsafeClassPattern = /\b(delete|remove|cancel|decline|logout|filter|menu|trash|danger)\b/i;
    const candidates = [
      element.closest(actionableSelector),
      element.parentElement?.closest(actionableSelector),
      ...Array.from(element.parentElement?.querySelectorAll(actionableSelector) || []),
    ].filter(Boolean) as HTMLElement[];

    for (const candidate of candidates) {
      const rect = candidate.getBoundingClientRect();
      const style = window.getComputedStyle(candidate);
      const label = (candidate.innerText || candidate.textContent || candidate.getAttribute("aria-label") || candidate.getAttribute("title") || "")
        .replace(/\s+/g, " ")
        .trim();
      const classText = typeof candidate.className === "string" ? candidate.className : "";

      if (
        candidate === element ||
        rect.width <= 0 ||
        rect.height <= 0 ||
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity || "1") <= 0 ||
        style.pointerEvents === "none" ||
        candidate.hasAttribute("disabled") ||
        candidate.getAttribute("aria-disabled") === "true" ||
        unsafePattern.test(label) ||
        unsafeClassPattern.test(classText)
      ) {
        continue;
      }

      const id = `rkb-analyzer-interceptor-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
      candidate.setAttribute("data-rkb-analyzer-cta-id", id);
      return `[data-rkb-analyzer-cta-id="${id}"]`;
    }

    return "";
  }).catch(() => "");
}

function isPopupOrOverlayClickError(message: string) {
  return /intercepts pointer events|element is obscured|element is not clickable/i.test(message);
}

async function recoverBlockingPopupOrOverlay({
  page,
  journeyTimeline,
  currentUrl,
  maxAttempts = 2,
  allowOverlayRemoval = true,
}: {
  page: import("playwright").Page;
  journeyTimeline: JourneyTimelineEvent[];
  currentUrl: string;
  maxAttempts?: number;
  allowOverlayRemoval?: boolean;
}) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const recoveryTarget = await page.evaluate(({ allowOverlayRemoval: canRemoveOverlay }) => {
      const normalize = (value: string | null | undefined) => (value || "").replace(/\s+/g, " ").trim();
      const safePositivePattern = /^(ok|continue|next|start|enter|proceed|accept|accept all|allow|got it|i understand|yes|ja|oui|weiter|agree|i agree|close|dismiss|×|x)$/i;
      const optionalDismissPattern = /^(no thanks|skip|continue without)$/i;
      const unsafePattern = /\b(delete|remove|logout|decline|cancel|reject|no|nein|subscribe|unsubscribe|pay|buy|checkout|login|sign in|filter|menu|lÃƒÂ¶schen|loeschen|stornieren)\b/i;
      const blockerSelector = [
        "[role='dialog']",
        ".modal",
        ".popup",
        ".pop-up",
        ".overlay",
        ".backdrop",
        ".cookie",
        ".consent",
        ".age",
        ".warning",
        ".timer",
        ".intro",
        ".welcome",
        ".modal-backdrop",
        ".cookie-overlay",
      ].join(",");
      const controlSelector = [
        "button",
        "a",
        "[role='button']",
        "input[type='button']",
        "input[type='submit']",
        "[onclick]",
        "[data-action]",
        "[data-url]",
        "[data-href]",
      ].join(",");

      const getElementLabel = (element: Element) => normalize(
        (element as HTMLElement).innerText ||
          element.textContent ||
          element.getAttribute("aria-label") ||
          element.getAttribute("title") ||
          (element as HTMLInputElement).value ||
          element.getAttribute("alt"),
      );
      const getClassText = (element: Element) =>
        typeof (element as HTMLElement).className === "string" ? String((element as HTMLElement).className) : "";
      const isVisible = (element: Element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity || "1") > 0.05 &&
          style.pointerEvents !== "none"
        );
      };
      const isEnabled = (element: Element) =>
        !(element as HTMLElement).hasAttribute("disabled") &&
        element.getAttribute("aria-disabled") !== "true";
      const isSafeLabel = (label: string, classText = "") => {
        const normalizedLabel = normalize(label);
        if (!normalizedLabel) {
          return false;
        }
        const optionalDismiss = optionalDismissPattern.test(normalizedLabel);
        const unsafe = unsafePattern.test(normalizedLabel) || unsafePattern.test(classText);
        return (safePositivePattern.test(normalizedLabel) || optionalDismiss) && (!unsafe || optionalDismiss);
      };
      const blockerLabel = (element: Element) => normalize(getElementLabel(element)).slice(0, 120);
      const containsLeadFields = (element: Element) =>
        Boolean(element.querySelector("form,input,textarea,select,[contenteditable='true']"));
      const isCosmeticOverlay = (element: Element) => {
        const classText = getClassText(element);
        return /(overlay|backdrop|modal-backdrop|cookie-overlay)/i.test(classText);
      };
      const viewportArea = Math.max(1, window.innerWidth * window.innerHeight);
      const explicitBlockers = Array.from(document.querySelectorAll(blockerSelector));
      const fixedBlockers = Array.from(document.body?.querySelectorAll("body *") || [])
        .filter((element) => {
          const style = window.getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          const zIndex = Number.parseInt(style.zIndex || "0", 10);
          const area = Math.max(0, rect.width) * Math.max(0, rect.height);
          return (
            (style.position === "fixed" || style.position === "sticky") &&
            Number.isFinite(zIndex) &&
            zIndex >= 10 &&
            area / viewportArea >= 0.18 &&
            isVisible(element)
          );
        });
      const blockers = Array.from(new Set([...explicitBlockers, ...fixedBlockers]))
        .filter((element) => isVisible(element) && window.getComputedStyle(element).pointerEvents !== "none")
        .slice(0, 8);

      for (const blocker of blockers) {
        const controls = Array.from(blocker.querySelectorAll(controlSelector)).filter((control) =>
          isVisible(control) && isEnabled(control)
        );

        for (const control of controls) {
          const label = getElementLabel(control);
          const classText = getClassText(control);
          const type = (control.getAttribute("type") || "").toLowerCase();
          const parentForm = control.closest("form");
          const formHasInputs = Boolean(parentForm?.querySelector("input,textarea,select"));

          if (
            type === "submit" && formHasInputs ||
            !isSafeLabel(label, classText)
          ) {
            continue;
          }

          const id = `rkb-popup-control-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
          control.setAttribute("data-rkb-popup-control-id", id);
          return {
            action: "click",
            blockerFound: true,
            selector: `[data-rkb-popup-control-id="${id}"]`,
            label: normalize(label).slice(0, 80),
            blockerLabel: blockerLabel(blocker),
          };
        }
      }

      if (canRemoveOverlay) {
        const removable = blockers.find((blocker) =>
          isCosmeticOverlay(blocker) &&
          !containsLeadFields(blocker) &&
          window.getComputedStyle(blocker).pointerEvents !== "none"
        );

        if (removable) {
          const id = `rkb-popup-overlay-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
          removable.setAttribute("data-rkb-popup-overlay-id", id);
          return {
            action: "remove",
            blockerFound: true,
            selector: `[data-rkb-popup-overlay-id="${id}"]`,
            label: getClassText(removable).slice(0, 80),
            blockerLabel: blockerLabel(removable),
          };
        }
      }

      return {
        action: "none",
        blockerFound: blockers.length > 0,
        selector: "",
        label: "",
        blockerLabel: blockers[0] ? blockerLabel(blockers[0]) : "",
      };
    }, { allowOverlayRemoval });

    if (!recoveryTarget.blockerFound) {
      return false;
    }

    journeyTimeline.push({
      event: "popup_recovery_started",
      url: sanitizeJourneyUrl(currentUrl),
      domain: getSafeHostname(currentUrl),
      detail: `attempt:${attempt}`,
    });
    journeyTimeline.push({
      event: "popup_detected",
      url: sanitizeJourneyUrl(page.url() || currentUrl),
      domain: getSafeHostname(page.url() || currentUrl),
      detail: recoveryTarget.blockerLabel || recoveryTarget.action,
    });

    if (recoveryTarget.action === "click" && recoveryTarget.selector) {
      journeyTimeline.push({
        event: "popup_positive_selected",
        url: sanitizeJourneyUrl(page.url() || currentUrl),
        domain: getSafeHostname(page.url() || currentUrl),
        detail: recoveryTarget.label,
      });

      try {
        await page.locator(recoveryTarget.selector).first().click({ timeout: 3000 });
        await Promise.race([
          page.waitForLoadState("domcontentloaded", { timeout: 1500 }).catch(() => null),
          page.waitForTimeout(600),
        ]);
        journeyTimeline.push({
          event: "popup_closed",
          url: sanitizeJourneyUrl(page.url() || currentUrl),
          domain: getSafeHostname(page.url() || currentUrl),
          detail: recoveryTarget.label,
        });
        journeyTimeline.push({
          event: "popup_recovery_success",
          url: sanitizeJourneyUrl(page.url() || currentUrl),
          domain: getSafeHostname(page.url() || currentUrl),
          detail: `attempt:${attempt}:${recoveryTarget.label}`,
        });
        return true;
      } catch (error) {
        journeyTimeline.push({
          event: "popup_recovery_failed",
          url: sanitizeJourneyUrl(page.url() || currentUrl),
          domain: getSafeHostname(page.url() || currentUrl),
          detail: truncateText(getRawPlaywrightErrorMessage(error), 200),
        });
      }
    }

    if (recoveryTarget.action === "remove" && recoveryTarget.selector) {
      try {
        await page.evaluate((selector) => {
          document.querySelector(selector)?.remove();
        }, recoveryTarget.selector);
        await page.waitForTimeout(300);
        journeyTimeline.push({
          event: "popup_overlay_removed",
          url: sanitizeJourneyUrl(page.url() || currentUrl),
          domain: getSafeHostname(page.url() || currentUrl),
          detail: recoveryTarget.label || recoveryTarget.blockerLabel,
        });
        journeyTimeline.push({
          event: "popup_recovery_success",
          url: sanitizeJourneyUrl(page.url() || currentUrl),
          domain: getSafeHostname(page.url() || currentUrl),
          detail: `attempt:${attempt}:overlay_removed`,
        });
        return true;
      } catch (error) {
        journeyTimeline.push({
          event: "popup_recovery_failed",
          url: sanitizeJourneyUrl(page.url() || currentUrl),
          domain: getSafeHostname(page.url() || currentUrl),
          detail: truncateText(getRawPlaywrightErrorMessage(error), 200),
        });
      }
    }
  }

  journeyTimeline.push({
    event: "popup_recovery_failed",
    url: sanitizeJourneyUrl(page.url() || currentUrl),
    domain: getSafeHostname(page.url() || currentUrl),
    detail: "no_safe_popup_action",
  });
  return false;
}

function createCtaExecutionNetworkRecorder(
  page: import("playwright").Page,
  attemptLifecycle?: BrowserAttemptLifecycle,
) {
  const records: CtaExecutionNetworkRecord[] = [];
  let popupOpened = false;
  let popupUrl = "";

  const addRecord = (record: CtaExecutionNetworkRecord) => {
    if (records.length >= 80) {
      return;
    }

    records.push(record);
  };
  const onRequest = (request: import("playwright").Request) => {
    const url = sanitizeJourneyUrl(request.url());
    addRecord({
      type: "request",
      url,
      domain: getSafeHostname(url),
      method: request.method(),
    });
    if (attemptLifecycle?.finalCtaNavigationInProgress && request.isNavigationRequest()) {
      attemptLifecycle.lastNavigationRequest = url;
      attemptLifecycle.lastNextHopDomain = getSafeHostname(url);
    }
  };
  const onResponse = (response: import("playwright").Response) => {
    const url = sanitizeJourneyUrl(response.url());
    addRecord({
      type: "response",
      url,
      domain: getSafeHostname(url),
      status: response.status(),
    });
    if (attemptLifecycle?.finalCtaNavigationInProgress) {
      attemptLifecycle.lastResponseStatus = response.status();
      attemptLifecycle.lastNavigationRequest = url;
      attemptLifecycle.lastNextHopDomain = getSafeHostname(url);
    }
  };
  const onPopup = (popup: import("playwright").Page) => {
    popupOpened = true;
    popupUrl = sanitizeJourneyUrl(popup.url());
    popup.once("load", () => {
      popupUrl = sanitizeJourneyUrl(popup.url());
    });
  };

  page.on("request", onRequest);
  page.on("response", onResponse);
  page.on("popup", onPopup);

  return {
    getEvidence: () => ({
      records: [...records],
      popupOpened,
      popupUrl,
    }),
    detach: () => {
      page.off("request", onRequest);
      page.off("response", onResponse);
      page.off("popup", onPopup);
    },
  };
}

function getRawPlaywrightErrorMessage(error: unknown) {
  const message =
    error instanceof Error
      ? `${error.name ? `${error.name}: ` : ""}${error.message || ""}`
      : String(error || "");

  return sanitizeSensitiveDebugText(message || "Unknown Playwright error.", 4000);
}

function sanitizeSensitiveDebugText(value: string, maxLength = 1000) {
  return value
    .replace(/\u001b\[[0-9;]*m/g, "")
    .replace(/\/\/([^:\s/@]+):([^@\s/]+)@/g, "//****:****@")
    .replace(/(password|pass|pwd|token|secret|key)=([^&\s]+)/gi, "$1=****")
    .replace(/(authorization|cookie):\s*[^\n\r]+/gi, "$1: ****")
    .trim()
    .slice(0, maxLength);
}

function didStringListChange(first: string[], second: string[]) {
  return first.join("\n") !== second.join("\n");
}

function isFinalCtaNavigationCandidate({
  candidate,
  ctaHref,
  currentUrl,
}: {
  candidate: CtaCandidate;
  ctaHref: string;
  currentUrl: string;
}) {
  if (candidate.reason.includes("offer URL")) {
    return true;
  }

  if (!ctaHref) {
    return false;
  }

  try {
    const target = new URL(ctaHref);
    const current = new URL(currentUrl);
    const offerLikePath = /\/(?:adx|ad|openrtb|track|click|redirect|out|go|c|lp|offer|site\/redirectpage)(?:\/|-|$)/i.test(target.pathname);

    return target.hostname !== current.hostname || offerLikePath;
  } catch {
    return false;
  }
}

function getAttemptedFinalHopFromNetworkRecords(
  records: CtaExecutionNetworkRecord[],
  currentUrl: string,
) {
  const currentDomain = getSafeHostname(currentUrl);
  const httpRecords = records.filter((record) => record.url && record.domain);
  const externalRecords = httpRecords.filter((record) => record.domain !== currentDomain);
  const likelyFinalRecord =
    [...externalRecords].reverse().find((record) =>
      /\/(?:c|click|track|redirect|out|go|lp|offer)(?:\/|-|$)/i.test(sanitizeJourneyUrl(record.url)),
    ) ||
    [...externalRecords].reverse()[0] ||
    [...httpRecords].reverse()[0];

  return {
    url: likelyFinalRecord?.url || "",
    domain: likelyFinalRecord?.domain || "",
    status: likelyFinalRecord?.status ?? null,
  };
}

function isContextClosedDuringNavigationError(message: string) {
  return /target page, context or browser has been closed|browser has been closed|context.*closed|target.*closed/i.test(message);
}

async function saveCtaExecutionEvidenceIfNeeded({
  evidence,
  journeyTimeline,
}: {
  evidence: CtaExecutionEvidence;
  journeyTimeline: JourneyTimelineEvent[];
}) {
  if (process.env.NODE_ENV === "production") {
    return "";
  }

  const safeCountry = evidence.country.replace(/[^a-z0-9_-]/gi, "").toUpperCase() || "AUTO";
  const safeReason = evidence.reason.replace(/[^a-z0-9_-]/gi, "_").slice(0, 60) || "cta_execution_failed";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const debugDir = join(process.cwd(), ".debug", "analyzer");
  const evidencePath = join(
    debugDir,
    `${timestamp}_${safeCountry}_attempt-${evidence.attempt}_step-${evidence.depth}_${safeReason}_cta-evidence.json`,
  );

  try {
    await mkdir(debugDir, { recursive: true });
    await writeFile(evidencePath, JSON.stringify(evidence, null, 2), "utf8");
    journeyTimeline.push({
      event: "cta_execution_evidence_saved",
      url: evidence.before?.url || "",
      domain: getSafeHostname(evidence.before?.url || ""),
      detail: evidencePath,
    });
    console.warn("[Smartlink Analyzer] CTA execution failure evidence saved", {
      reason: evidence.reason,
      clickRawError: truncateText(evidence.clickRawError || "", 240),
      gotoRawError: truncateText(evidence.gotoRawError || "", 240),
      path: evidencePath,
    });

    return evidencePath;
  } catch (error) {
    console.warn("[Smartlink Analyzer] CTA execution evidence save failed", {
      reason: evidence.reason,
      error: getBrowserErrorMessage(error),
    });

    return "";
  }
}

type InterlayerNetworkEvent =
  | {
      event: "request";
      atMs: number;
      url: string;
      domain: string;
      method: string;
      resourceType: string;
      isNavigationRequest: boolean;
    }
  | {
      event: "response";
      atMs: number;
      url: string;
      domain: string;
      status: number;
      statusText: string;
      contentType: string;
      location: string;
      server: string;
      method: string;
      resourceType: string;
    }
  | {
      event: "requestfailed";
      atMs: number;
      url: string;
      domain: string;
      method: string;
      resourceType: string;
      errorText: string;
      frameUrl: string;
    }
  | {
      event: "pageerror" | "console";
      atMs: number;
      type?: string;
      message: string;
      stack?: string;
      locationUrl?: string;
    }
  | {
      event:
        | "crash"
        | "page_close"
        | "context_close"
        | "popup"
        | "download"
        | "frameattached"
        | "framedetached"
        | "framenavigated";
      atMs: number;
      url?: string;
      parentUrl?: string;
      suggestedFilename?: string;
    };

function attachInterlayerNetworkEvidenceRecorder({
  page,
  context,
  browserEnvironment,
  journeyTimeline,
}: {
  page: import("playwright").Page;
  context: import("playwright").BrowserContext;
  browserEnvironment: BrowserEnvironmentEvidence;
  journeyTimeline: JourneyTimelineEvent[];
}) {
  const startedAt = Date.now();
  const events: InterlayerNetworkEvent[] = [];
  let lastSuccessfulResponse: InterlayerNetworkEvent | null = null;
  let lastFailedRequest: InterlayerNetworkEvent | null = null;
  let lastNavigationRequest: InterlayerNetworkEvent | null = null;
  let firstInterlayerReachedAt = 0;
  let crashed = false;
  let pageClosed = false;
  let contextClosed = false;
  let popupOpened = false;
  let popupUrl = "";
  let downloadDetected = false;

  const addEvent = (event: InterlayerNetworkEvent) => {
    if (events.length >= 250) {
      return;
    }

    events.push(event);
  };
  const getElapsedMs = () => Date.now() - startedAt;
  const getFrameUrl = (request: import("playwright").Request) => {
    try {
      return sanitizeJourneyUrl(request.frame().url());
    } catch {
      return "";
    }
  };
  const getResourceType = (request: import("playwright").Request) => {
    try {
      return request.resourceType();
    } catch {
      return "";
    }
  };
  const getRequestMethod = (request: import("playwright").Request) => {
    try {
      return request.method();
    } catch {
      return "";
    }
  };
  const getIsNavigationRequest = (request: import("playwright").Request) => {
    try {
      return request.isNavigationRequest();
    } catch {
      return false;
    }
  };
  const onRequest = (request: import("playwright").Request) => {
    const safeUrl = sanitizeJourneyUrl(request.url());
    const event: InterlayerNetworkEvent = {
      event: "request",
      atMs: getElapsedMs(),
      url: safeUrl,
      domain: getSafeHostname(safeUrl),
      method: getRequestMethod(request),
      resourceType: getResourceType(request),
      isNavigationRequest: getIsNavigationRequest(request),
    };

    if (event.isNavigationRequest) {
      lastNavigationRequest = event;
    }

    addEvent(event);
  };
  const onResponse = (response: import("playwright").Response) => {
    const request = response.request();
    const headers = response.headers();
    const safeUrl = sanitizeJourneyUrl(response.url());
    const event: InterlayerNetworkEvent = {
      event: "response",
      atMs: getElapsedMs(),
      url: safeUrl,
      domain: getSafeHostname(safeUrl),
      status: response.status(),
      statusText: truncateText(response.statusText() || "", 120),
      contentType: truncateText(headers["content-type"] || "", 160),
      location: sanitizeJourneyUrl(headers.location || ""),
      server: truncateText(headers.server || "", 120),
      method: getRequestMethod(request),
      resourceType: getResourceType(request),
    };

    if (response.status() >= 200 && response.status() < 400) {
      lastSuccessfulResponse = event;
    }

    if (!firstInterlayerReachedAt && event.domain === "xkqa.hs-wb-qvl.com") {
      firstInterlayerReachedAt = Date.now();
    }

    addEvent(event);
  };
  const onRequestFailed = (request: import("playwright").Request) => {
    const safeUrl = sanitizeJourneyUrl(request.url());
    const event: InterlayerNetworkEvent = {
      event: "requestfailed",
      atMs: getElapsedMs(),
      url: safeUrl,
      domain: getSafeHostname(safeUrl),
      method: getRequestMethod(request),
      resourceType: getResourceType(request),
      errorText: truncateText(request.failure()?.errorText || "", 240),
      frameUrl: getFrameUrl(request),
    };
    lastFailedRequest = event;
    journeyTimeline.push({
      event: "request_failed_detected",
      url: event.url,
      domain: event.domain,
      detail: event.errorText,
    });
    addEvent(event);
  };
  const onPageError = (error: Error) => {
    addEvent({
      event: "pageerror",
      atMs: getElapsedMs(),
      message: sanitizeSensitiveDebugText(error.message || String(error), 500),
      stack: sanitizeSensitiveDebugText(error.stack || "", 1000),
    });
  };
  const onConsole = (message: import("playwright").ConsoleMessage) => {
    const location = message.location();
    addEvent({
      event: "console",
      atMs: getElapsedMs(),
      type: message.type(),
      message: sanitizeSensitiveDebugText(message.text(), 500),
      locationUrl: sanitizeJourneyUrl(location.url || ""),
    });
  };
  const onCrash = () => {
    crashed = true;
    journeyTimeline.push({
      event: "page_crash_detected",
      url: sanitizeJourneyUrl(page.url()),
      domain: getSafeHostname(page.url()),
    });
    addEvent({
      event: "crash",
      atMs: getElapsedMs(),
      url: sanitizeJourneyUrl(page.url()),
    });
  };
  const onPageClose = () => {
    pageClosed = true;
    journeyTimeline.push({
      event: "page_closed_detected",
      url: sanitizeJourneyUrl(page.url()),
      domain: getSafeHostname(page.url()),
    });
    addEvent({
      event: "page_close",
      atMs: getElapsedMs(),
      url: sanitizeJourneyUrl(page.url()),
    });
  };
  const onContextClose = () => {
    contextClosed = true;
    addEvent({
      event: "context_close",
      atMs: getElapsedMs(),
    });
  };
  const onPopup = (popup: import("playwright").Page) => {
    popupOpened = true;
    popupUrl = sanitizeJourneyUrl(popup.url());
    journeyTimeline.push({
      event: "popup_detected",
      url: popupUrl,
      domain: getSafeHostname(popupUrl),
    });
    addEvent({
      event: "popup",
      atMs: getElapsedMs(),
      url: popupUrl,
    });
    popup.once("load", () => {
      popupUrl = sanitizeJourneyUrl(popup.url());
    });
  };
  const onDownload = (download: import("playwright").Download) => {
    downloadDetected = true;
    journeyTimeline.push({
      event: "download_detected",
      url: sanitizeJourneyUrl(download.url()),
      domain: getSafeHostname(download.url()),
      detail: truncateText(download.suggestedFilename(), 160),
    });
    addEvent({
      event: "download",
      atMs: getElapsedMs(),
      url: sanitizeJourneyUrl(download.url()),
      suggestedFilename: truncateText(download.suggestedFilename(), 160),
    });
  };
  const getParentUrl = (frame: import("playwright").Frame) => {
    try {
      return sanitizeJourneyUrl(frame.parentFrame()?.url() || "");
    } catch {
      return "";
    }
  };
  const onFrameAttached = (frame: import("playwright").Frame) => {
    addEvent({
      event: "frameattached",
      atMs: getElapsedMs(),
      url: sanitizeJourneyUrl(frame.url()),
      parentUrl: getParentUrl(frame),
    });
  };
  const onFrameDetached = (frame: import("playwright").Frame) => {
    addEvent({
      event: "framedetached",
      atMs: getElapsedMs(),
      url: sanitizeJourneyUrl(frame.url()),
      parentUrl: getParentUrl(frame),
    });
  };
  const onFrameNavigated = (frame: import("playwright").Frame) => {
    addEvent({
      event: "framenavigated",
      atMs: getElapsedMs(),
      url: sanitizeJourneyUrl(frame.url()),
      parentUrl: getParentUrl(frame),
    });
  };

  page.on("request", onRequest);
  page.on("response", onResponse);
  page.on("requestfailed", onRequestFailed);
  page.on("pageerror", onPageError);
  page.on("console", onConsole);
  page.on("crash", onCrash);
  page.on("close", onPageClose);
  page.on("popup", onPopup);
  page.on("download", onDownload);
  page.on("frameattached", onFrameAttached);
  page.on("framedetached", onFrameDetached);
  page.on("framenavigated", onFrameNavigated);
  context.on("close", onContextClose);

  return {
    getEvidence: () => ({
      browserEnvironment,
      summary: {
        lastSuccessfulResponse,
        lastFailedRequest,
        lastNavigationRequest,
        timingFromInterlayerToCaptureMs: firstInterlayerReachedAt ? Date.now() - firstInterlayerReachedAt : null,
        crashed,
        pageClosed,
        contextClosed,
        popupOpened,
        popupUrl,
        downloadDetected,
      },
      events: [...events],
    }),
    detach: () => {
      page.off("request", onRequest);
      page.off("response", onResponse);
      page.off("requestfailed", onRequestFailed);
      page.off("pageerror", onPageError);
      page.off("console", onConsole);
      page.off("crash", onCrash);
      page.off("close", onPageClose);
      page.off("popup", onPopup);
      page.off("download", onDownload);
      page.off("frameattached", onFrameAttached);
      page.off("framedetached", onFrameDetached);
      page.off("framenavigated", onFrameNavigated);
      context.off("close", onContextClose);
    },
  };
}

async function saveInterlayerNetworkEvidenceIfNeeded({
  country,
  attemptNumber,
  depth,
  reason,
  previousRealUrl,
  internalUrl,
  htmlLength,
  bodyTextLength,
  inputCount,
  clickableCount,
  ctaLabel,
  candidateUrl,
  recorder,
  journeyTimeline,
}: {
  country: string;
  attemptNumber: number;
  depth: number;
  reason: string;
  previousRealUrl: string;
  internalUrl: string;
  htmlLength: number;
  bodyTextLength: number;
  inputCount: number;
  clickableCount: number;
  ctaLabel: string;
  candidateUrl: string;
  recorder: ReturnType<typeof attachInterlayerNetworkEvidenceRecorder> | null;
  journeyTimeline: JourneyTimelineEvent[];
}) {
  if (process.env.NODE_ENV === "production" || !recorder) {
    return "";
  }

  const safeCountry = country.replace(/[^a-z0-9_-]/gi, "").toUpperCase() || "AUTO";
  const safeReason = reason.replace(/[^a-z0-9_-]/gi, "_").slice(0, 60) || "interlayer_failure";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const debugDir = join(process.cwd(), ".debug", "analyzer");
  const evidencePath = join(
    debugDir,
    `${timestamp}_${safeCountry}_attempt-${attemptNumber}_step-${depth}_${safeReason}_interlayer-network-evidence.json`,
  );
  const evidence = recorder.getEvidence();

  try {
    await mkdir(debugDir, { recursive: true });
    await writeFile(
      evidencePath,
      JSON.stringify(
        {
          reason,
          country: safeCountry,
          attempt: attemptNumber,
          depth,
          previousRealUrl,
          internalUrl,
          htmlLength,
          bodyTextLength,
          inputCount,
          clickableCount,
          ctaLabel: truncateText(ctaLabel, 160),
          candidateUrl: sanitizeJourneyUrl(candidateUrl),
          ...evidence,
        },
        null,
        2,
      ),
      "utf8",
    );
    journeyTimeline.push({
      event: "interlayer_network_evidence_saved",
      url: internalUrl,
      domain: getSafeHostname(internalUrl),
      detail: evidencePath,
    });
    console.warn("[Smartlink Analyzer] Interlayer network evidence saved", {
      path: evidencePath,
      reason,
      previousRealUrl,
      internalUrl,
      lastFailedRequest: evidence.summary.lastFailedRequest,
      lastSuccessfulResponse: evidence.summary.lastSuccessfulResponse,
    });

    return evidencePath;
  } catch (error) {
    console.warn("[Smartlink Analyzer] Interlayer network evidence save failed", {
      reason,
      error: getBrowserErrorMessage(error),
    });

    return "";
  }
}

async function saveClickableElementDumpIfNeeded({
  metadata,
  country,
  attemptNumber,
  depth,
  pageUrl,
  journeyTimeline,
}: {
  metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>;
  country: string;
  attemptNumber: number;
  depth: number;
  pageUrl: string;
  journeyTimeline: JourneyTimelineEvent[];
}) {
  if (
    process.env.NODE_ENV === "production" ||
    metadata.clickableCount <= 0 ||
    metadata.ctaCandidates.length > 0
  ) {
    return "";
  }

  const safeCountry = country.replace(/[^a-z0-9_-]/gi, "").toUpperCase() || "AUTO";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const debugDir = join(process.cwd(), ".debug", "analyzer");
  const dumpPath = join(
    debugDir,
    `${timestamp}_${safeCountry}_attempt-${attemptNumber}_step-${depth}_clickable-elements.json`,
  );

  journeyTimeline.push({
    event: "clickable_dump_started",
    url: sanitizeJourneyUrl(pageUrl),
    domain: getSafeHostname(pageUrl),
    detail: String(metadata.clickableCount),
  });

  try {
    await mkdir(debugDir, { recursive: true });
    await writeFile(
      dumpPath,
      JSON.stringify(
        {
          country: safeCountry,
          attempt: attemptNumber,
          depth,
          pageUrl: sanitizeJourneyUrl(pageUrl),
          pageDomain: getSafeHostname(pageUrl),
          clickableCount: metadata.clickableCount,
          linkCount: metadata.linkCount,
          buttonCount: metadata.buttonCount,
          promotedCandidates: metadata.ctaCandidates.length,
          elements: metadata.clickableElementDump || [],
        },
        null,
        2,
      ),
      "utf8",
    );
    journeyTimeline.push({
      event: "clickable_dump_saved",
      url: sanitizeJourneyUrl(pageUrl),
      domain: getSafeHostname(pageUrl),
      detail: dumpPath,
    });
    console.info("[Smartlink Analyzer] Clickable elements dump saved", {
      path: dumpPath,
      country: safeCountry,
      attempt: attemptNumber,
      depth,
      clickableCount: metadata.clickableCount,
    });

    return dumpPath;
  } catch (error) {
    console.warn("[Smartlink Analyzer] Clickable elements dump failed", {
      country: safeCountry,
      attempt: attemptNumber,
      depth,
      error: getBrowserErrorMessage(error),
    });

    return "";
  }
}

async function runBrowserAttempt({
  page,
  country,
  attemptNumber,
  initialUrl,
  timing,
  proxyProtocol,
  browserEnvironment,
  attemptLifecycle,
}: {
  page: import("playwright").Page;
  country: string;
  attemptNumber: number;
  initialUrl: string;
  timing: BrowserTiming;
  proxyProtocol?: string;
  browserEnvironment: BrowserEnvironmentEvidence;
  attemptLifecycle: BrowserAttemptLifecycle;
}): Promise<BrowserAttempt> {
  page.setDefaultTimeout(requestTimeoutMs);
  page.setDefaultNavigationTimeout(requestTimeoutMs);
  const startedUrl = page.url();
  const networkDomains = new Set<string>();
  const detachNetworkInspector = attachJourneyNetworkInspector(page, networkDomains);
  let response: import("playwright").Response | null = null;
  let navigationError = "";
  let redirectCount = 0;
  const journeyTimeline: JourneyTimelineEvent[] = [
    {
      event: "open_start",
      domain: new URL(initialUrl).hostname,
      url: sanitizeJourneyUrl(initialUrl),
      detail: proxyProtocol ? `protocol:${proxyProtocol}` : "direct",
    },
  ];
  const interlayerNetworkEvidenceRecorder = attachInterlayerNetworkEvidenceRecorder({
    page,
    context: page.context(),
    browserEnvironment,
    journeyTimeline,
  });

  console.info("[Smartlink Analyzer] Browser attempt start", {
    country,
    attempt: attemptNumber,
    protocol: proxyProtocol || "direct",
    initialDomain: new URL(initialUrl).hostname,
  });

  try {
    response = await page.goto(initialUrl, {
      waitUntil: "domcontentloaded",
      timeout: requestTimeoutMs,
    });
    redirectCount = getPlaywrightRedirectCount(response);
    await waitForPageSettled(page);
    await performHumanStartupBehavior(page);
    const reachedUrl = normalizePageUrl(page.url(), initialUrl);
    journeyTimeline.push({
      event: "navigation_reached",
      url: sanitizeJourneyUrl(reachedUrl),
      domain: new URL(reachedUrl).hostname,
      detail: String(response?.status() ?? 0),
    });

    if (redirectCount > 0) {
      journeyTimeline.push({
        event: "redirect_detected",
        url: sanitizeJourneyUrl(reachedUrl),
        domain: new URL(reachedUrl).hostname,
        detail: String(redirectCount),
      });
    }
    console.info("[Smartlink Analyzer] Browser navigation reached", {
      attempt: attemptNumber,
      domain: new URL(normalizePageUrl(page.url(), initialUrl)).hostname,
      status: response?.status() ?? 0,
      redirects: redirectCount,
    });
  } catch (error) {
    navigationError = getBrowserErrorMessage(error);
    const failureCategory = classifyFailure(navigationError);
    journeyTimeline.push({
      event: failureCategory === "navigation_timeout" || failureCategory === "proxy_timeout" ? "timeout" : "failed_reason",
      detail: getCleanFailureReason(failureCategory, navigationError),
    });
    console.warn("[Smartlink Analyzer] Browser navigation warning", {
      attempt: attemptNumber,
      error: navigationError,
    });
  }

  let activePage = await waitForJourneyStability({
    page,
    timeoutMs: Math.max(8000, Math.min(timing.waitAfterPageLoadMs + 5000, 12000)),
    journeyTimeline,
  });
  const detachActiveNetworkInspector =
    activePage === page ? detachNetworkInspector : attachJourneyNetworkInspector(activePage, networkDomains);
  await performHumanStartupBehavior(activePage);
  let finalRenderedUrl = normalizePageUrl(activePage.url(), initialUrl);
  const reachedChromiumErrorPage = isChromiumInternalErrorPage(finalRenderedUrl);

  if (reachedChromiumErrorPage) {
    const chromiumErrorMessage =
      "Browser reached Chromium internal error page. Proxy or target navigation failed.";

    const failedAttempt = createFailedBrowserAttempt({
      attemptNumber,
      initialUrl,
      lastUrlReached: "",
      error: navigationError
        ? `${chromiumErrorMessage} ${navigationError}`
        : chromiumErrorMessage,
      journeyTimeline,
    });
    logSanitizedJourneyTrace({
      country,
      attempt: failedAttempt,
      proxyProtocol,
      initialUrl,
    });
    detachActiveNetworkInspector();
    return failedAttempt;
  }

  const hasReachedPage = finalRenderedUrl !== initialUrl || activePage.url() !== "about:blank";

  if (navigationError && !hasReachedPage) {
    const failedAttempt = createFailedBrowserAttempt({
      attemptNumber,
      initialUrl,
      lastUrlReached: finalRenderedUrl,
      error: navigationError,
      journeyTimeline,
    });
    logSanitizedJourneyTrace({
      country,
      attempt: failedAttempt,
      proxyProtocol,
      initialUrl,
    });
    detachActiveNetworkInspector();
    return failedAttempt;
  }

  const metadata = await getRenderedPageMetadata(activePage, journeyTimeline);
  const pageType = classifyPage({
    url: finalRenderedUrl,
    title: metadata.title,
    formCount: metadata.formCount,
    emailFields: metadata.emailFields,
    passwordFields: metadata.passwordFields,
    ctaText: metadata.ctaCandidates[0]?.label ?? "",
  });
  const mainCta = metadata.ctaCandidates[0];
  const path: OfferPathStep[] = [
    {
      step: "Smartlink",
      url: initialUrl,
      domain: new URL(initialUrl).hostname,
      pageType: "Unknown",
      status: 0,
      redirectCount: startedUrl && startedUrl !== "about:blank" ? 1 : 0,
    },
    {
      step: "Landing Page",
      url: finalRenderedUrl,
      domain: new URL(finalRenderedUrl).hostname,
      pageType,
      status: response?.status() ?? (navigationError ? 0 : 200),
      redirectCount,
    },
  ];
  const traversal = await inspectCtaPath({
    page: activePage,
    initialPath: path,
    initialPageType: pageType,
    timing,
    initialUrl,
    navigationError,
    journeyTimeline,
    networkDomains,
    country,
    attemptNumber,
    interlayerNetworkEvidenceRecorder,
    attemptLifecycle,
  });
  activePage = traversal.activePage ?? activePage;
  finalRenderedUrl = normalizePageUrl(activePage.url(), finalRenderedUrl);
  const stopReason =
    traversal.stopReason ||
    (navigationError ? "Navigation ended after redirect." : "Read-only inspection complete.");
  const ctaCandidates = traversal.ctaCandidates.length
    ? traversal.ctaCandidates
    : metadata.ctaCandidates;
  const finalMetadata = traversal.finalMetadata ?? metadata;
  const terminalPath = traversal.path[traversal.path.length - 1] ?? path[path.length - 1];
  const terminalUrl = terminalPath?.url ?? finalRenderedUrl;
  const detectedFields = getDetectedFields(finalMetadata);
  const finalChallenge = getChallengeDetection(finalMetadata);
  const detectedFinalPage = detectFinalOfferPage({
    url: terminalUrl,
    title: finalMetadata.title,
    metaText: `${finalMetadata.metaText} ${finalMetadata.formText}`,
    pageType: terminalPath?.pageType ?? pageType,
    fields: detectedFields,
    initialUrl,
    clickedSteps: traversal.clickedSteps,
    navigationError,
    challenge: finalChallenge,
    inspection: getDomInspection(finalMetadata),
  });
  const campaignDisabled = isCampaignDisabledPage({
    url: terminalUrl,
    title: finalMetadata.title,
    text: `${finalMetadata.metaText} ${finalMetadata.formText} ${finalMetadata.visibleTextSample}`,
  });
  const finalPage = campaignDisabled
    ? {
        ...detectedFinalPage,
        finalPageDetected: false,
        noOfferReason: "campaign_disabled",
        reason: "campaign_disabled",
      }
    : detectedFinalPage;
  const pageDiagnostics = getPageDiagnostics(
    finalMetadata,
    terminalUrl,
    Array.from(networkDomains).sort(),
  );

  if (finalChallenge.category) {
    journeyTimeline.push({
      event: "challenge_detected",
      url: sanitizeJourneyUrl(terminalUrl),
      domain: new URL(terminalUrl).hostname,
      detail: finalChallenge.reason,
    });
  }

  const fingerprint = createFingerprint({
    title: finalMetadata.title,
    finalDomain: new URL(terminalUrl).hostname,
    ctaText: mainCta?.label ?? "",
    ctaDestination: mainCta?.url ?? "",
  });
  const offerEndpoint = getOfferEndpoint(traversal.path, initialUrl);
  const journeyStopCategory: JourneyStopCategory =
    finalPage.finalPageDetected
      ? "lead_form_detected"
      : traversal.journeyStopCategory ||
        (navigationError
          ? classifyFailure(navigationError) === "navigation_timeout"
            ? "timeout"
            : "navigation_failed"
          : "continuation_needed");
  const terminalNoOfferReason =
    !finalPage.finalPageDetected &&
    (stopReason === "cta_execution_failed" ||
      stopReason === "max_steps_reached_no_offer" ||
      stopReason === "internal_empty_after_navigation" ||
      stopReason === "context_closed_during_navigation" ||
      stopReason === "navigation_context_recovery_failed")
      ? stopReason
      : finalPage.noOfferReason;
  const terminalReason =
    !finalPage.finalPageDetected &&
    (stopReason === "cta_execution_failed" ||
      stopReason === "max_steps_reached_no_offer" ||
      stopReason === "internal_empty_after_navigation" ||
      stopReason === "context_closed_during_navigation" ||
      stopReason === "navigation_context_recovery_failed")
      ? stopReason
      : finalPage.reason || stopReason;
  const resultStatus: BrowserAttempt["resultStatus"] = finalPage.finalPageDetected
    ? "success"
    : navigationError
      ? "partial"
      : "partial";

  if (finalPage.finalPageDetected) {
    if (finalPage.reason === "reached_offer_app_or_member_area") {
      journeyTimeline.push({
        event: "member_area_detected",
        url: sanitizeJourneyUrl(terminalUrl),
        domain: new URL(terminalUrl).hostname,
        detail: terminalPath?.pageType ?? pageType,
      });
      journeyTimeline.push({
        event: "final_domain_preserved",
        url: sanitizeJourneyUrl(terminalUrl),
        domain: new URL(terminalUrl).hostname,
        detail: "reached_offer_app_or_member_area",
      });
    }
    journeyTimeline.push({
      event: "offer_detected",
      url: sanitizeJourneyUrl(terminalUrl),
      domain: new URL(terminalUrl).hostname,
      detail: String(finalPage.offerConfidence),
    });
    console.info("[Smartlink Analyzer] Final offer page detected", {
      attempt: attemptNumber,
      domain: offerEndpoint.finalDomain,
      clickedSteps: traversal.clickedSteps,
      reason: finalPage.reason,
    });
  }

  const attemptResult: BrowserAttempt = {
    attempt: attemptNumber,
    resultStatus,
    error: navigationError,
    lastUrlReached: terminalUrl,
    finalRenderedUrl: terminalUrl,
    finalDomain: new URL(terminalUrl).hostname,
    offerEndpoint,
    pageTitle: finalMetadata.title,
    mainCtaText: mainCta?.label ?? "",
    mainCtaDestination: mainCta?.url ?? "",
    fingerprint,
    pageType: terminalPath?.pageType ?? pageType,
    path: traversal.path,
    ctaCandidates,
    status: response?.status() ?? (navigationError ? 0 : 200),
    redirectCount: traversal.redirectCount + redirectCount,
    stopReason,
    detectedFields,
    finalPageDetected: finalPage.finalPageDetected,
    clickedSteps: traversal.clickedSteps,
    reason: terminalReason,
    noOfferReason: finalPage.finalPageDetected ? "" : terminalNoOfferReason,
    offerConfidence: finalPage.offerConfidence,
    journeyCompleted: finalPage.finalPageDetected,
    failureCategory: finalPage.finalPageDetected
      ? ""
      : classifyFailure(navigationError || terminalReason),
    journeyTimeline: dedupeJourneyTimeline(journeyTimeline),
    pageDiagnostics,
    journeyStopCategory,
    attemptedFinalUrl: traversal.attemptedFinalUrl,
    attemptedFinalDomain: traversal.attemptedFinalDomain,
    finalNavigationStatus: traversal.finalNavigationStatus,
  };

  await saveLocalFailureScreenshotIfNeeded({
    page: activePage,
    attempt: attemptResult,
    country,
  });
  await saveLocalHtmlSummaryIfNeeded({
    attempt: attemptResult,
    country,
  });

  logSanitizedJourneyTrace({
    country,
    attempt: attemptResult,
    proxyProtocol,
    initialUrl,
  });

  detachActiveNetworkInspector();
  interlayerNetworkEvidenceRecorder.detach();
  return attemptResult;
}

async function getRenderedPageMetadata(
  page: import("playwright").Page,
  journeyTimeline?: JourneyTimelineEvent[],
) {
  const metadata = await evaluateWithContextRecovery({
    page,
    journeyTimeline,
    label: "getRenderedPageMetadata",
    arg: ctaWords,
    pageFunction: (words) => {
    const normalizeText = (value: string | null | undefined) =>
      (value || "").replace(/\s+/g, " ").trim();
    const toAbsoluteUrl = (value: string | null) => {
      if (!value || isInvalidCtaHref(value)) return "";

      try {
        return new URL(value, window.location.href).toString();
      } catch {
        return "";
      }
    };
    const isInvalidCtaHref = (value: string | null | undefined) => {
      const normalized = (value || "").trim().toLowerCase();

      return (
        !normalized ||
        normalized === "#" ||
        normalized === "javascript:;" ||
        normalized === "javascript:void(0)" ||
        normalized === "javascript:void(0);" ||
        normalized === "void(0)" ||
        normalized === "void(0);" ||
        normalized === "null:void(0)" ||
        normalized === "null:void(0);" ||
        normalized.startsWith("javascript:void") ||
        normalized.startsWith("javascript:;") ||
        normalized.startsWith("data:") ||
        normalized.startsWith("blob:") ||
        normalized.startsWith("mailto:") ||
        normalized.startsWith("tel:")
      );
    };
    const extractUrlFromText = (value: string | null | undefined) => {
      const text = value || "";
      const jsNavigationMatch = text.match(
        /(?:(?:window\.)?open\s*\(|(?:window\.|document\.)?location(?:\.href)?\s*=\s*|(?:window\.|document\.)?location\.(?:assign|replace)\s*\()\s*["']([^"']+)["']/i,
      );

      if (jsNavigationMatch?.[1]) {
        return toAbsoluteUrl(jsNavigationMatch[1]);
      }

      const directMatch = text.match(/https?:\/\/[^\s"'<>),;]+/i);

      if (directMatch?.[0]) {
        return toAbsoluteUrl(directMatch[0]);
      }

      const quotedPathMatch = text.match(/["']((?:\/|\.\/|\.\.\/)[^"']+)["']/);

      if (quotedPathMatch?.[1]) {
        return toAbsoluteUrl(quotedPathMatch[1]);
      }

      return "";
    };
    const ctaEnumerationDepthLimitEvents: Array<{ event: string; label: string; url: string; source: string; reason: string }> = [];
    const getBoundedAncestors = (element: Element, maxDepth = 5) => {
      const ancestors: Element[] = [];
      const visited = new WeakSet<Element>();
      let current = element.parentElement;
      let depth = 0;

      while (current && depth < maxDepth && !visited.has(current)) {
        visited.add(current);
        ancestors.push(current);
        current = current.parentElement;
        depth += 1;
      }

      if (current && depth >= maxDepth) {
        ctaEnumerationDepthLimitEvents.push({
          event: "cta_enumeration_depth_limit",
          label: normalizeText(element.textContent).slice(0, 80),
          url: "",
          source: "ancestor",
          reason: `maxDepth:${maxDepth}`,
        });
      }

      return ancestors;
    };
    const getBoundedSiblings = (element: Element, maxSiblings = 10) => {
      const siblings: Element[] = [];
      const visited = new WeakSet<Element>();
      let previous = element.previousElementSibling;
      let next = element.nextElementSibling;

      while ((previous || next) && siblings.length < maxSiblings) {
        if (previous && !visited.has(previous)) {
          visited.add(previous);
          siblings.push(previous);
          previous = previous.previousElementSibling;
        } else {
          previous = null;
        }

        if (next && siblings.length < maxSiblings && !visited.has(next)) {
          visited.add(next);
          siblings.push(next);
          next = next.nextElementSibling;
        } else {
          next = null;
        }
      }

      if (previous || next) {
        ctaEnumerationDepthLimitEvents.push({
          event: "cta_enumeration_depth_limit",
          label: normalizeText(element.textContent).slice(0, 80),
          url: "",
          source: "sibling",
          reason: `maxSiblings:${maxSiblings}`,
        });
      }

      return siblings;
    };
    const getBoundedDescendants = (element: Element, selector: string, maxDescendants = 10) =>
      Array.from(element.querySelectorAll(selector)).slice(0, maxDescendants);
    const getElementTargetUrl = (element: Element) => {
      const attributes = [
        "href",
        "data-url",
        "data-href",
        "data-link",
        "data-click",
        "data-target",
        "data-redirect",
        "formaction",
      ];
      const directUrl = attributes
        .map((attribute) => toAbsoluteUrl(element.getAttribute(attribute)))
        .find(Boolean);

      if (directUrl) {
        return directUrl;
      }

      for (const ancestor of getBoundedAncestors(element)) {
        const parentAnchorUrl = ancestor instanceof HTMLAnchorElement
          ? toAbsoluteUrl(ancestor.getAttribute("href") || "")
          : "";

        if (parentAnchorUrl) {
          return parentAnchorUrl;
        }

        const parentTargetUrl = [
            "data-url",
            "data-href",
            "data-link",
            "data-click",
            "data-target",
            "data-redirect",
          ].map((attribute) => toAbsoluteUrl(ancestor.getAttribute(attribute))).find(Boolean);

        if (parentTargetUrl) {
          return parentTargetUrl;
        }

        const parentOnclickUrl = extractUrlFromText(ancestor.getAttribute("onclick"));

        if (parentOnclickUrl) {
          return parentOnclickUrl;
        }
      }

      const onclickUrl = extractUrlFromText(element.getAttribute("onclick"));

      if (onclickUrl) {
        return onclickUrl;
      }

      return "";
    };
    const getFallbackLabelFromUrl = (value: string) => {
      try {
        const parsedUrl = new URL(value, window.location.href);
        const pathParts = parsedUrl.pathname.split("/").filter(Boolean);
        return normalizeText(pathParts[pathParts.length - 1] || pathParts[pathParts.length - 2] || parsedUrl.hostname);
      } catch {
        return "";
      }
    };
    const getSimpleElementLabel = (element: Element) =>
      normalizeText((element as HTMLElement).innerText) ||
      normalizeText(element.textContent) ||
      normalizeText(element.getAttribute("aria-label")) ||
      normalizeText(element.getAttribute("title")) ||
      normalizeText(element.getAttribute("value")) ||
      normalizeText(element.getAttribute("alt")) ||
      normalizeText(getBoundedDescendants(element, "img[alt]", 10)[0]?.getAttribute("alt")) ||
      normalizeText(element.getAttribute("data-action"));
    const positiveActionPattern = /^(accept|yes|yeah!*!*|continue|ok|okay|weiter|ja|ich stimme zu|i agree|agree|zustimmen|fortfahren)$/i;
    const negativeOrDestructivePattern = /\b(download|install|apk|payment|pay|buy|purchase|checkout|login|log in|sign in|unsubscribe|submit|delete|remove|cancel|decline|logout|log out|filter|menu|no|löschen|loeschen|stornieren|ablehnen|nein)\b/i;
    const destructiveClassPattern = /\b(delete|remove|cancel|decline|logout|filter|menu|trash|destroy|danger)\b/i;
    const actionableContainerSelector = "button,a,[role='button'],.option-item,.tr-next-button,.submit-btn,.js-step--next,.js-next,.btn,.button,[onclick],[data-url],[data-href]";
    const getActionableContainer = (element: Element) => {
      const container = element.closest(actionableContainerSelector);

      if (!container || container === element) {
        return null;
      }

      const htmlContainer = container as HTMLElement;
      const rect = htmlContainer.getBoundingClientRect();
      const style = window.getComputedStyle(htmlContainer);

      if (
        rect.width <= 0 ||
        rect.height <= 0 ||
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity || "1") <= 0 ||
        style.pointerEvents === "none" ||
        container.hasAttribute("disabled") ||
        container.getAttribute("aria-disabled") === "true"
      ) {
        return null;
      }

      return container;
    };
    const getVisibleActionChildren = (element: Element) =>
      Array.from(element.querySelectorAll("a,button,input[type='button'],input[type='submit'],[role='button'],[onclick],[data-action],[data-url],[data-href]"))
        .filter((child) => child !== element)
        .filter((child) => {
          const htmlChild = child as HTMLElement;
          const rect = htmlChild.getBoundingClientRect();
          const style = window.getComputedStyle(htmlChild);

          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity || "1") > 0 &&
            style.pointerEvents !== "none" &&
            !child.hasAttribute("disabled") &&
            child.getAttribute("aria-disabled") !== "true"
          );
        });
    const hasPositiveNegativeChildControls = (element: Element) => {
      const labels = getVisibleActionChildren(element)
        .map(getSimpleElementLabel)
        .filter(Boolean);
      const hasPositive = labels.some((label) => positiveActionPattern.test(label.trim()));
      const hasNegative = labels.some((label) => /^(no|decline|nein|ablehnen|cancel|stornieren)$/i.test(label.trim()));

      return hasPositive && hasNegative;
    };
    const getElementLabel = (element: Element, href: string) => {
      const ownLabel = getSimpleElementLabel(element);

      if (ownLabel) {
        return ownLabel;
      }

      const parentLabel = getBoundedAncestors(element)
        .map((parent) =>
          hasPositiveNegativeChildControls(parent)
            ? ""
            : normalizeText(parent.getAttribute("aria-label")) ||
              normalizeText(parent.getAttribute("title")) ||
              normalizeText(parent.textContent),
        )
        .find((label) => label && label.length <= 120) || "";

      if (parentLabel && parentLabel.length <= 120) {
        return parentLabel;
      }

      const siblingLabel = getBoundedSiblings(element)
        .map((sibling) => normalizeText(sibling.textContent))
        .find((label) => label && label.length <= 120) || "";

      if (siblingLabel && siblingLabel.length <= 120) {
        return siblingLabel;
      }

      return getFallbackLabelFromUrl(href) || "CTA";
    };
    const isStrongContinuationPath = (href: string) => {
      try {
        const parsedUrl = new URL(href, window.location.href);
        return /(?:^|\/)(redirect|redirectpage|go|out|continue|next|click|start|enter|age|verify)(?:\/|$)|\/tg\/s\/|\/site\/redirectpage/i.test(parsedUrl.pathname);
      } catch {
        return false;
      }
    };
    const metaText = Array.from(
      document.querySelectorAll("meta[name='description'], meta[property='og:title'], meta[property='og:description']"),
    )
      .map((element) => normalizeText(element.getAttribute("content")))
      .filter(Boolean)
      .join(" ");
    const inputSelector = [
      "input:not([type='hidden'])",
      "textarea",
      "select",
    ].join(",");
    const visibleInputs = Array.from(document.querySelectorAll(inputSelector)).filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const requiredInputs = visibleInputs.filter((element) =>
      element.hasAttribute("required") ||
      element.getAttribute("aria-required") === "true",
    ).length;
    const formText = Array.from(document.forms)
      .map((form) => normalizeText(form.textContent || form.getAttribute("aria-label")))
      .join(" ");
    const registrationForms = Array.from(document.forms).filter((form) =>
      /\b(register|registration|sign up|signup|create account|join|lead|continue registration)\b/i.test(
        `${form.getAttribute("id") || ""} ${form.getAttribute("class") || ""} ${form.getAttribute("name") || ""} ${formText}`,
      ),
    ).length;
    const visibleLinks = Array.from(document.querySelectorAll("a[href]")).filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const visibleButtons = Array.from(document.querySelectorAll("button, input[type='button'], input[type='submit'], [role='button']")).filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const baseElements = Array.from(
      document.querySelectorAll(
        "a[href], button, input[type='submit'], input[type='button'], [role='button'], [aria-label], [data-action], [data-url], [data-href], [data-target], [data-redirect], [data-link], [data-click], [onclick], [formaction], div[onclick], span[onclick], div[data-action], span[data-action], div[role='button'], span[role='button'], div[title], span[title], img[alt]",
      ),
    );
    const pointerElements = Array.from(document.querySelectorAll("a, button, div, span, img, section, article, li"))
      .filter((element) => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.cursor === "pointer" && rect.width > 0 && rect.height > 0;
      });
    const elements = Array.from(new Set([...baseElements, ...pointerElements]));
    const clickableElements = elements.filter((element) => {
      const rect = element.getBoundingClientRect();
      const tagName = element.tagName.toLowerCase();
      const label = normalizeText(element.textContent) ||
        normalizeText(element.getAttribute("value")) ||
        normalizeText(element.getAttribute("aria-label")) ||
        normalizeText(element.getAttribute("title")) ||
        normalizeText(element.getAttribute("data-action"));
      const actionableText = /\b(continue|continue now|view offer|open offer|claim|claim offer|get started|start|next|proceed|visit|access|unlock|reveal|enter|verify|join|open|activate|i am 18 or older|i am over 18|yes, i am 18\+|18 or older|over 18|18\+)\b/i.test(label);

      if (rect.width <= 0 || rect.height <= 0) {
        return false;
      }

      if (tagName === "div" || tagName === "span") {
        return Boolean(
          actionableText &&
            (element.hasAttribute("onclick") ||
              element.hasAttribute("data-action") ||
              element.getAttribute("role") === "button"),
        );
      }

      return true;
    });
    const ctaEnumerationEvents: Array<{ event: string; label: string; url: string; source: string; reason: string }> = [
      {
        event: "cta_enumeration_started",
        label: "",
        url: window.location.href,
        source: "dom",
        reason: `elements:${elements.length}`,
      },
    ];
    const seenCandidateKeys = new Set<string>();
    const allEnumeratedCandidates = elements
      .map((element, index) => {
        const tagName = element.tagName.toLowerCase();
        const selectorId = `rkb-analyzer-cta-${index}`;
        const actionableContainer = tagName === "img" ? getActionableContainer(element) : null;
        const selectorTarget = actionableContainer || element;
        const targetSelectorId = actionableContainer ? `${selectorId}-container` : selectorId;
        selectorTarget.setAttribute("data-rkb-analyzer-cta-id", targetSelectorId);
        const rawHref =
          selectorTarget instanceof HTMLAnchorElement
            ? selectorTarget.getAttribute("href")
            : selectorTarget.getAttribute("data-url") ||
              selectorTarget.getAttribute("data-href") ||
              selectorTarget.getAttribute("data-link") ||
              selectorTarget.getAttribute("data-click") ||
              selectorTarget.getAttribute("data-target") ||
              selectorTarget.getAttribute("data-redirect") ||
              selectorTarget.getAttribute("formaction");
        const directHref = toAbsoluteUrl(rawHref);
        const href = directHref || getElementTargetUrl(selectorTarget);
        const label = getElementLabel(selectorTarget, href);
        const invalidHrefIgnored = Boolean(rawHref && isInvalidCtaHref(rawHref));
        const unsafeProtocol = /^(?:mailto|tel|data|blob):/i.test((rawHref || "").trim());
        const extractedUrl = Boolean(!directHref && href);
        const isSubmit =
          selectorTarget instanceof HTMLInputElement
            ? selectorTarget.type === "submit"
            : selectorTarget instanceof HTMLButtonElement
              ? (selectorTarget.type || "submit") === "submit"
              : false;
        const insideForm = Boolean(selectorTarget.closest("form"));
        const closestForm = selectorTarget.closest("form");
        const submitLeadForm = Boolean(isSubmit && closestForm && (
          closestForm.querySelector("input[type='email'], input[type='tel'], input[type='password'], input[name*='user' i], input[name*='phone' i], input[name*='first' i], input[name*='last' i], input[name*='birth' i], input[name*='dob' i], input[name*='zip' i], input[name*='postal' i]") ||
          /register|registration|sign up|signup|create account|lead/i.test(`${closestForm.id} ${closestForm.className} ${closestForm.getAttribute("name") || ""} ${normalizeText(closestForm.textContent)}`)
        ));
        const lowerLabel = label.toLowerCase();
        const ctaMatch = words.some((word) => lowerLabel.includes(word));
        const jsStateLabelMatch = /\b(continue|continue now|view offer|open offer|claim|claim offer|get started|start|next|proceed|visit|access|unlock|reveal|enter|verify|join|i am 18 or older|i am over 18|yes, i am 18\+|18 or older|over 18|18\+|ich stimme zu|ja|yes|ok|okay|weiter|fortfahren)\b/.test(lowerLabel);
        const strongCtaMatch = jsStateLabelMatch;
        const urlMatch = href
          ? [
              "redirect",
              "redirectpage",
              "offer",
              "go",
              "out",
              "click",
              "track",
              "join",
              "register",
              "signup",
              "lp",
              "campaign",
              "aff",
              "continue",
              "next",
              "start",
              "enter",
              "age",
              "verify",
              "tg/s",
              "site/redirectpage",
            ].some((keyword) => href.toLowerCase().includes(keyword))
          : false;
        const strongContinuationUrl = href ? isStrongContinuationPath(href) : false;
        const roleButton = selectorTarget.getAttribute("role") === "button";
        const visible = clickableElements.includes(element) || Boolean(actionableContainer);
        const classText = typeof (selectorTarget as HTMLElement).className === "string" ? (selectorTarget as HTMLElement).className : "";
        const cursorPointer = window.getComputedStyle(selectorTarget).cursor === "pointer";
        const jsClass = /\bjs[-_][a-z0-9_-]+|(?:^|\s)js-[^\s]+/.test(classText);
        const enabled =
          !selectorTarget.hasAttribute("disabled") &&
          selectorTarget.getAttribute("aria-disabled") !== "true" &&
          window.getComputedStyle(selectorTarget).pointerEvents !== "none";
        const unsafeDestructive =
          negativeOrDestructivePattern.test(label) ||
          /\breject\b/i.test(label) ||
          destructiveClassPattern.test(classText);
        const unsafeLabel = unsafeDestructive;
        const actionChildren = getVisibleActionChildren(selectorTarget);
        const parentWrapperWithChildActions =
          actionChildren.length >= 2 &&
          hasPositiveNegativeChildControls(selectorTarget) &&
          !positiveActionPattern.test(label.trim());
        const positiveChildButton =
          visible &&
          enabled &&
          positiveActionPattern.test(label.trim()) &&
          !unsafeDestructive &&
          (
            selectorTarget instanceof HTMLAnchorElement ||
            selectorTarget instanceof HTMLButtonElement ||
            selectorTarget instanceof HTMLInputElement ||
            roleButton ||
            cursorPointer ||
            jsClass
          );
        const noLeadFormOnPage = visibleInputs.length === 0 && registrationForms === 0;
        const surveyClass = /\b(js-step--next|js-next|btn|option|answer|step-buttons(?:--link)?)\b/i.test(classText);
        const meaningfulSurveyLabel =
          label.length >= 2 &&
          label.length <= 160 &&
          !/^\d+$/.test(label.trim()) &&
          /[a-zäöüß+]/i.test(label);
        const surveyOptionCandidate =
          visible &&
          enabled &&
          !unsafeLabel &&
          !isSubmit &&
          !submitLeadForm &&
          noLeadFormOnPage &&
          (invalidHrefIgnored || !href) &&
          (cursorPointer || surveyClass || jsClass || roleButton || selectorTarget instanceof HTMLAnchorElement || positiveChildButton) &&
          meaningfulSurveyLabel;
        const jsStateCandidate =
          visible &&
          enabled &&
          !unsafeLabel &&
          !isSubmit &&
          !insideForm &&
          (invalidHrefIgnored || !href) &&
          (jsClass || cursorPointer || selectorTarget.hasAttribute("onclick") || roleButton || positiveChildButton) &&
          (jsStateLabelMatch || surveyOptionCandidate || positiveChildButton);
        const score =
          (strongCtaMatch ? 5 : ctaMatch ? 3 : 0) +
          (strongContinuationUrl ? 4 : urlMatch ? 2 : 0) +
          (href ? 1 : 0) +
          (roleButton ? 1 : 0) +
          (visible ? 1 : 0) +
          (jsStateCandidate ? 3 : 0) +
          (surveyOptionCandidate ? 3 : 0) +
          (positiveChildButton ? 5 : 0);
        const blockedHref = isInvalidCtaHref(rawHref) && !href;
        const source = selectorTarget.getAttribute("data-url")
          ? "data-url"
          : selectorTarget.getAttribute("data-href")
            ? "data-href"
              : selectorTarget.getAttribute("data-target")
                ? "data-target"
                : selectorTarget.getAttribute("data-redirect")
                  ? "data-redirect"
                  : selectorTarget.getAttribute("data-link")
                    ? "data-link"
                    : selectorTarget.getAttribute("data-click")
                      ? "data-click"
                      : selectorTarget.getAttribute("formaction")
                        ? "formaction"
                        : selectorTarget.getAttribute("onclick") || selectorTarget.closest("[onclick]")
                          ? "onclick"
                          : selectorTarget instanceof HTMLAnchorElement
                            ? "href"
                            : "dom";
        const sameExactUrl = href && toAbsoluteUrl(href) === toAbsoluteUrl(window.location.href);
        const duplicateKey = `${source}:${label.toLowerCase()}:${toAbsoluteUrl(href)}`;
        const safeToOpen =
          (ctaMatch || strongContinuationUrl || jsStateCandidate || surveyOptionCandidate || positiveChildButton) &&
          visible &&
          enabled &&
          !unsafeLabel &&
          !isSubmit &&
          (!insideForm || surveyOptionCandidate) &&
          !blockedHref;
        let rejectionReason = "";

        if (parentWrapperWithChildActions) {
          rejectionReason = "parent_wrapper_cta_rejected";
        } else if (unsafeDestructive) {
          rejectionReason = "unsafe_label";
        } else if (!label && !href) {
          rejectionReason = "empty_label_no_url";
        } else if (unsafeLabel) {
          rejectionReason = "unsafe_label";
        } else if (unsafeProtocol) {
          rejectionReason = "unsafe_url";
        } else if (sameExactUrl) {
          rejectionReason = "same_exact_url";
        } else if (submitLeadForm) {
          rejectionReason = "lead_form_submit";
        } else if (!visible) {
          rejectionReason = "hidden_or_disabled";
        } else if (seenCandidateKeys.has(duplicateKey)) {
          rejectionReason = "duplicate_candidate";
        } else if (score < 2 && !safeToOpen && !jsStateCandidate && !surveyOptionCandidate && !positiveChildButton) {
          rejectionReason = "unsupported_element";
        }

        ctaEnumerationEvents.push({
          event: "cta_element_seen",
          label,
          url: href,
          source,
          reason: `${tagName}:${visible ? "visible" : "hidden"}:score:${score}`,
        });

        if (rejectionReason) {
          ctaEnumerationEvents.push({
            event: rejectionReason === "parent_wrapper_cta_rejected"
              ? "parent_wrapper_cta_rejected"
              : unsafeDestructive
                ? "unsafe_destructive_cta_rejected"
                : "cta_element_rejected",
            label,
            url: href,
            source,
            reason: rejectionReason,
          });
        } else {
          seenCandidateKeys.add(duplicateKey);
          if (actionableContainer) {
            ctaEnumerationEvents.push({
              event: "image_candidate_resolved_to_container",
              label,
              url: href,
              source,
              reason: `${tagName}:${classText}`,
            });
          }
          ctaEnumerationEvents.push({
            event: "cta_element_promoted",
            label,
            url: href,
            source,
            reason: `score:${score}`,
          });
        }

        return {
          label,
          url: href,
          domain: href ? new URL(href).hostname : window.location.hostname,
          confidence: score >= 3 ? "High" : score === 2 ? "Medium" : "Low",
          reason: [
            ctaMatch ? "CTA text" : "",
            urlMatch || strongContinuationUrl ? "offer URL" : "",
            jsStateCandidate ? "js state CTA" : "",
            surveyOptionCandidate ? "survey option CTA" : "",
            positiveChildButton ? "positive child button" : "",
            isSubmit || insideForm ? "form control" : "",
          ]
            .filter(Boolean)
            .join(", "),
          safeToOpen,
          tagName,
          selector: `[data-rkb-analyzer-cta-id="${targetSelectorId}"]`,
          invalidHrefIgnored,
          extractedUrl,
          source,
          score,
          submitLeadForm,
          unsafeProtocol,
          jsStateCandidate,
          surveyOptionCandidate,
          unsafeDestructive,
          positiveChildButton,
          resolvedFromImage: Boolean(actionableContainer),
          rejectionReason,
        };
      })
    const ctaCandidates = allEnumeratedCandidates
      .filter((candidate) => !candidate.rejectionReason && (candidate.confidence !== "Low" || candidate.safeToOpen))
      .sort((first, second) => second.score - first.score)
      .slice(0, 15);
    const candidateBySelector = new Map(
      allEnumeratedCandidates.map((candidate) => [candidate.selector, candidate]),
    );
    const clickableElementDump = clickableElements.map((element, index) => {
      const htmlElement = element as HTMLElement;
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      const dataset: Record<string, string> = {};

      for (const [key, value] of Object.entries(htmlElement.dataset || {})) {
        dataset[key] = String(value);
      }

      const selectorId = element.getAttribute("data-rkb-analyzer-cta-id") || "";
      const selector = selectorId ? `[data-rkb-analyzer-cta-id="${selectorId}"]` : "";
      const candidate = selector ? candidateBySelector.get(selector) : undefined;
      const enabled =
        !element.hasAttribute("disabled") &&
        element.getAttribute("aria-disabled") !== "true" &&
        style.pointerEvents !== "none";
      const visible =
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity || "1") > 0;
      const promoted = Boolean(candidate && !candidate.rejectionReason && (candidate.confidence !== "Low" || candidate.safeToOpen));
      const notPromotedReason =
        promoted
          ? ""
          : candidate?.rejectionReason ||
            (!visible ? "hidden" : !enabled ? "disabled" : !candidate?.url ? "no_target" : "score_too_low");

      return {
        index,
        tagName: element.tagName.toLowerCase(),
        role: element.getAttribute("role") || "",
        id: element.id || "",
        className: typeof htmlElement.className === "string" ? htmlElement.className : "",
        textContent: normalizeText(element.textContent).slice(0, 500),
        innerText: normalizeText(htmlElement.innerText).slice(0, 500),
        ariaLabel: element.getAttribute("aria-label") || "",
        title: element.getAttribute("title") || "",
        value: element.getAttribute("value") || "",
        alt: element.getAttribute("alt") || element.querySelector("img")?.getAttribute("alt") || "",
        href: toAbsoluteUrl(element.getAttribute("href")) || candidate?.url || "",
        onclick: (element.getAttribute("onclick") || "").slice(0, 500),
        dataset,
        cursor: style.cursor,
        visibility: {
          visible,
          display: style.display,
          visibility: style.visibility,
          opacity: style.opacity,
          pointerEvents: style.pointerEvents,
        },
        enabled,
        boundingBox: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
        outerHTML: (htmlElement.outerHTML || "").slice(0, 500),
        promoted,
        rejectionReason: notPromotedReason,
        candidate: candidate
          ? {
              label: candidate.label,
              url: candidate.url,
              source: candidate.source,
              score: candidate.score,
              confidence: candidate.confidence,
              safeToOpen: candidate.safeToOpen,
              reason: candidate.reason,
            }
          : null,
      };
    });
    ctaEnumerationEvents.push({
      event: "cta_enumeration_summary",
      label: "",
      url: window.location.href,
      source: "dom",
      reason: `seen:${elements.length}:promoted:${ctaCandidates.length}:clickable:${clickableElements.length}`,
    });
    const formActionCandidates = Array.from(document.forms)
      .map((form, index) => {
        const selectorId = `rkb-analyzer-form-${index}`;
        form.setAttribute("data-rkb-analyzer-form-id", selectorId);
        const submitControl = form.querySelector("button[type='submit'], input[type='submit'], button:not([type])");
        const label = normalizeText(submitControl?.textContent) ||
          normalizeText(submitControl?.getAttribute("value")) ||
          normalizeText(submitControl?.getAttribute("aria-label")) ||
          normalizeText(form.getAttribute("aria-label")) ||
          "Continue";
        const action = toAbsoluteUrl(form.getAttribute("action"));
        const formInputs = Array.from(form.querySelectorAll("input:not([type='hidden']), textarea, select"));
        const submitLeadForm = formInputs.some((input) => {
          const identity = `${input.getAttribute("type") || ""} ${input.getAttribute("name") || ""} ${input.getAttribute("id") || ""} ${input.getAttribute("autocomplete") || ""}`;
          return /email|user|login|phone|tel|password|first|last|fname|lname|birth|dob|zip|postal/i.test(identity);
        }) || /register|registration|sign up|signup|create account|lead/i.test(`${form.id} ${form.className} ${form.getAttribute("name") || ""} ${normalizeText(form.textContent)}`);

        return {
          label,
          url: action,
          domain: action ? new URL(action).hostname : window.location.hostname,
          confidence: "Medium",
          reason: "form action",
          safeToOpen: Boolean(action && !submitLeadForm),
          selector: submitControl ? `[data-rkb-analyzer-form-id="${selectorId}"] button[type='submit'], [data-rkb-analyzer-form-id="${selectorId}"] input[type='submit'], [data-rkb-analyzer-form-id="${selectorId}"] button:not([type])` : undefined,
          source: "form_action",
          score: 2,
          submitLeadForm,
        };
      })
      .filter((candidate) => candidate.url || candidate.submitLeadForm);

    const visibleText = normalizeText(document.body?.innerText || document.body?.textContent || "");
    const htmlLength = document.documentElement?.outerHTML?.length || 0;
    const scriptCount = document.scripts.length;
    const metaRefreshHints = Array.from(document.querySelectorAll("meta[http-equiv]"))
      .filter((element) => /refresh/i.test(element.getAttribute("http-equiv") || ""))
      .map((element) => {
        const content = element.getAttribute("content") || "";
        const match = content.match(/url\s*=\s*([^;]+)/i);
        return toAbsoluteUrl(match?.[1]?.trim() || "");
      })
      .filter(Boolean)
      .slice(0, 5);
    const scriptRedirectHints = Array.from(document.scripts)
      .flatMap((script) => {
        const text = script.textContent || "";
        const matches = Array.from(
          text.matchAll(
            /(?:window\.|document\.)?location(?:\.(?:href|assign|replace))?\s*(?:=|\()\s*["']([^"']+)["']/gi,
          ),
        );
        return matches.map((match) => toAbsoluteUrl(match[1]));
      })
      .filter(Boolean)
      .slice(0, 8);
    const challengeSource = `${document.title || ""} ${metaText} ${visibleText} ${document.documentElement?.outerHTML?.slice(0, 12000) || ""}`.toLowerCase();
    const challengePatterns = [
      { category: "bot_challenge_detected", reason: "bot_challenge_detected", pattern: /\b(cloudflare|just a moment|checking your browser|browser check|bot detection|bot protection|automated traffic|verify you are human|security check|datadome|perimeterx|px-captcha|imperva|incapsula|akamai|kasada)\b/ },
      { category: "captcha_detected", reason: "captcha_detected", pattern: /\b(captcha|recaptcha|hcaptcha|turnstile|cf-turnstile|g-recaptcha)\b/ },
      { category: "access_denied", reason: "access_denied", pattern: /\b(access denied|forbidden|request blocked|blocked request|you have been blocked|not authorized|403 forbidden)\b/ },
      { category: "javascript_required", reason: "javascript_required", pattern: /\b(enable javascript|javascript is required|requires javascript|please enable js)\b/ },
    ];
    const challengeMatch = challengePatterns.find((item) => item.pattern.test(challengeSource));
    const emptyScriptPage =
      !document.title &&
      visibleText.length < 40 &&
      visibleInputs.length === 0 &&
      document.forms.length === 0 &&
      scriptCount > 0;

    return {
      title: document.title || "",
      metaText,
      formCount: document.forms.length,
      emailFields: document.querySelectorAll("input[type='email'], input[name*='email' i], input[id*='email' i], input[placeholder*='email' i], input[autocomplete='email']").length,
      usernameFields: document.querySelectorAll("input[name*='user' i], input[id*='user' i], input[name*='login' i], input[id*='login' i], input[autocomplete='username']").length,
      phoneFields: document.querySelectorAll("input[type='tel'], input[name*='phone' i], input[id*='phone' i], input[placeholder*='phone' i], input[name*='mobile' i], input[id*='mobile' i], input[name*='tel' i], input[id*='tel' i], input[autocomplete='tel']").length,
      passwordFields: document.querySelectorAll("input[type='password']").length,
      firstNameFields: document.querySelectorAll("input[name*='first' i], input[id*='first' i], input[placeholder*='first' i], input[name*='fname' i], input[id*='fname' i], input[autocomplete='given-name']").length,
      lastNameFields: document.querySelectorAll("input[name*='last' i], input[id*='last' i], input[placeholder*='last' i], input[name*='lname' i], input[id*='lname' i], input[autocomplete='family-name']").length,
      dateOfBirthFields: document.querySelectorAll("input[type='date'], input[name*='birth' i], input[id*='birth' i], input[placeholder*='birth' i], input[name*='dob' i], input[id*='dob' i], select[name*='birth' i], select[id*='birth' i], select[name*='dob' i], select[id*='dob' i]").length,
      zipFields: document.querySelectorAll("input[name*='zip' i], input[id*='zip' i], input[placeholder*='zip' i], input[name*='postal' i], input[id*='postal' i], input[placeholder*='postal' i], input[autocomplete='postal-code']").length,
      visibleInputs: visibleInputs.length,
      requiredInputs,
      registrationForms,
      formText: formText.slice(0, 500),
      visibleTextSample: visibleText.slice(0, 500),
      visibleTextLength: visibleText.length,
      htmlLength,
      scriptCount,
      challengeCategory: challengeMatch?.category || (emptyScriptPage ? "empty_script_page" : ""),
      challengeReason: challengeMatch?.reason || (emptyScriptPage ? "empty_script_page" : ""),
      challengeMatch: challengeMatch?.reason || (emptyScriptPage ? "scripts_only_empty_page" : ""),
      linkCount: visibleLinks.length,
      buttonCount: visibleButtons.length,
      clickableCount: clickableElements.length,
      bestCtaLabel: ctaCandidates[0]?.label || "",
      bestCtaHref: ctaCandidates[0]?.url || "",
      clickableElementDump: clickableElementDump.slice(0, 50),
      ctaEnumerationEvents: [...ctaEnumerationDepthLimitEvents, ...ctaEnumerationEvents].slice(0, 80),
      scriptRedirectHints,
      metaRefreshHints,
      ctaCandidates: [...ctaCandidates, ...formActionCandidates].slice(0, 25),
    };
    },
  });

  const iframeSignals = await getIframeSignals(page);

  return {
    ...metadata,
    ...iframeSignals,
    ctaCandidates: metadata.ctaCandidates.map((candidate) => ({
      ...candidate,
      confidence: normalizeConfidence(candidate.confidence),
    })) as CtaCandidate[],
  };
}

async function getIframeSignals(page: import("playwright").Page) {
  const frames = page.frames().filter((frame) => frame !== page.mainFrame());
  let iframeInputFields = 0;
  let iframeFormCount = 0;
  const iframeUrls: string[] = [];

  for (const frame of frames) {
    const frameUrl = frame.url();

    if (frameUrl && frameUrl !== "about:blank") {
      iframeUrls.push(sanitizeJourneyUrl(frameUrl));
    }

    iframeInputFields += await frame
      .locator("input:not([type='hidden']), textarea, select")
      .count()
      .catch(() => 0);
    iframeFormCount += await frame
      .locator("form")
      .count()
      .catch(() => 0);
  }

  return {
    iframeCount: frames.length,
    iframeInputFields,
    iframeFormCount,
    iframeUrls,
  };
}

async function inspectCtaPath({
  page,
  initialPath,
  initialPageType,
  timing,
  initialUrl,
  navigationError,
  journeyTimeline,
  networkDomains,
  country,
  attemptNumber,
  interlayerNetworkEvidenceRecorder,
  attemptLifecycle,
}: {
  page: import("playwright").Page;
  initialPath: OfferPathStep[];
  initialPageType: PageType;
  timing: BrowserTiming;
  initialUrl: string;
  navigationError: string;
  journeyTimeline: JourneyTimelineEvent[];
  networkDomains: Set<string>;
  country: string;
  attemptNumber: number;
  interlayerNetworkEvidenceRecorder: ReturnType<typeof attachInterlayerNetworkEvidenceRecorder> | null;
  attemptLifecycle: BrowserAttemptLifecycle;
}) {
  const path = [...initialPath];
  const allCtaCandidates: CtaCandidate[] = [];
  let currentPageType = initialPageType;
  let stopReason = "";
  let journeyStopCategory: JourneyStopCategory | undefined;
  let clickedSteps = 0;
  let redirectCount = 0;
  let activeJourneyPage = page;
  let finalMetadata = await getRenderedPageMetadata(activeJourneyPage, journeyTimeline);
  const visitedUrls = new Set<string>();
  const visitedCandidateKeys = new Set<string>();
  let attemptedFinalUrl = "";
  let attemptedFinalDomain = "";
  let finalNavigationStatus = "";

  for (let depth = 1; depth <= maxCtaDepth && !stopReason; depth += 1) {
    visitedUrls.add(sanitizeJourneyUrl(activeJourneyPage.url()));
    let metadata = await getRenderedPageMetadata(activeJourneyPage, journeyTimeline);
    finalMetadata = metadata;
    allCtaCandidates.push(...metadata.ctaCandidates);
    const challenge = getChallengeDetection(metadata);
    const currentFinalPage = detectFinalOfferPage({
      url: normalizePageUrl(activeJourneyPage.url(), initialUrl),
      title: metadata.title,
      metaText: `${metadata.metaText} ${metadata.formText}`,
      pageType: currentPageType,
      fields: getDetectedFields(metadata),
      initialUrl,
      clickedSteps,
      navigationError,
      challenge,
      inspection: getDomInspection(metadata),
    });

    if (currentFinalPage.finalPageDetected) {
      stopReason = currentFinalPage.reason;
      journeyStopCategory = "lead_form_detected";
      if (currentFinalPage.reason === "reached_offer_app_or_member_area") {
        journeyTimeline.push({
          event: "member_area_detected",
          url: sanitizeJourneyUrl(normalizePageUrl(activeJourneyPage.url(), initialUrl)),
          domain: new URL(normalizePageUrl(activeJourneyPage.url(), initialUrl)).hostname,
          detail: currentPageType,
        });
        journeyTimeline.push({
          event: "final_domain_preserved",
          url: sanitizeJourneyUrl(normalizePageUrl(activeJourneyPage.url(), initialUrl)),
          domain: new URL(normalizePageUrl(activeJourneyPage.url(), initialUrl)).hostname,
          detail: "reached_offer_app_or_member_area",
        });
      }
      journeyTimeline.push({
        event: "offer_detected",
        url: sanitizeJourneyUrl(normalizePageUrl(activeJourneyPage.url(), initialUrl)),
        domain: new URL(normalizePageUrl(activeJourneyPage.url(), initialUrl)).hostname,
        detail: String(currentFinalPage.offerConfidence),
      });
      journeyTimeline.push({
        event: "journey_stop_decision",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: "lead_form_detected",
      });
      break;
    }

    if (isHardBlockCategory(challenge.category)) {
      stopReason = challenge.reason;
      journeyStopCategory = "blocked";
      journeyTimeline.push({
        event: "journey_stop_decision",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: `blocked:${challenge.reason}`,
      });
      break;
    }

    journeyTimeline.push({
      event: "dom_inspected",
      url: sanitizeJourneyUrl(activeJourneyPage.url()),
      domain: getSafeHostname(activeJourneyPage.url()),
      detail: `${metadata.linkCount}:${metadata.buttonCount}:${metadata.clickableCount}`,
    });
    for (const event of metadata.ctaEnumerationEvents || []) {
      journeyTimeline.push({
        event: event.event as JourneyTimelineEvent["event"],
        url: sanitizeJourneyUrl(event.url || activeJourneyPage.url()),
        domain: getSafeHostname(event.url || activeJourneyPage.url()),
        detail: [
          event.source,
          event.reason,
          truncateText(event.label || "", 80),
        ].filter(Boolean).join(":"),
      });
    }
    await saveClickableElementDumpIfNeeded({
      metadata,
      country,
      attemptNumber,
      depth,
      pageUrl: activeJourneyPage.url(),
      journeyTimeline,
    });
    journeyTimeline.push({
      event: "continuation_search_started",
      url: sanitizeJourneyUrl(activeJourneyPage.url()),
      domain: getSafeHostname(activeJourneyPage.url()),
      detail: `${currentPageType}:${currentFinalPage.noOfferReason}`,
    });

    if (
      isContinuationPage(currentPageType) ||
      isNonTerminalNoOfferReason(currentFinalPage.noOfferReason)
    ) {
      journeyTimeline.push({
        event: "journey_continue_decision",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: `continue:${currentPageType}:${currentFinalPage.noOfferReason}`,
      });
    }

    const currentDomState = await collectJourneyDomStateFingerprint(activeJourneyPage, journeyTimeline);
    let continuationCandidate = await discoverContinuationCandidate({
      metadata,
      currentUrl: activeJourneyPage.url(),
      initialUrl,
      visitedUrls,
      visitedCandidateKeys,
      currentDomStateKey: currentDomState?.key,
      journeyTimeline,
    });
    const currentDetectedFields = getDetectedFields(metadata);
    const hasLeadFormSignals =
      currentDetectedFields.email ||
      currentDetectedFields.username ||
      currentDetectedFields.phone ||
      currentDetectedFields.password ||
      currentDetectedFields.firstName ||
      currentDetectedFields.lastName ||
      currentDetectedFields.dateOfBirth ||
      currentDetectedFields.zip ||
      currentDetectedFields.registrationForm;
    let delayedChanged = false;
    if (!continuationCandidate && !hasLeadFormSignals) {
      const delayedResult = await waitForDelayedContinuationCandidate({
        page: activeJourneyPage,
        currentUrl: activeJourneyPage.url(),
        initialUrl,
        visitedUrls,
        visitedCandidateKeys,
        journeyTimeline,
      });
      metadata = delayedResult.metadata;
      continuationCandidate = delayedResult.candidate;
      delayedChanged = delayedResult.changed;

      if (continuationCandidate) {
        finalMetadata = metadata;
        allCtaCandidates.push(...metadata.ctaCandidates);
      }
    }

    if (!continuationCandidate) {
      const hasAnyUnverifiedContinuationSignal =
        metadata.ctaCandidates.length > 0 ||
        metadata.scriptRedirectHints.length > 0 ||
        metadata.metaRefreshHints.length > 0 ||
        metadata.linkCount > 0 ||
        metadata.buttonCount > 0 ||
        metadata.clickableCount > 0 ||
        metadata.scriptCount >= 5;
      const stopDiagnosticReason = getContinuationStopDiagnosticReason({
        metadata,
        delayedChanged,
        fallbackReason: hasAnyUnverifiedContinuationSignal ? "continuation_not_found_unverified" : "verified_dead_end",
      });
      stopReason = hasAnyUnverifiedContinuationSignal
        ? "continuation_not_found_unverified"
        : "verified_dead_end";
      journeyStopCategory = hasAnyUnverifiedContinuationSignal
        ? "continuation_not_found_unverified"
        : "verified_dead_end";
      journeyTimeline.push({
        event: "continuation_search_exhausted_unverified",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: `${metadata.ctaCandidates.length}:${metadata.scriptRedirectHints.length}:${metadata.metaRefreshHints.length}:${stopDiagnosticReason}`,
      });
      journeyTimeline.push({
        event: "stop_reason_recorded",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: stopDiagnosticReason,
      });
      journeyTimeline.push({
        event: "journey_stop_decision",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: stopReason,
      });
      if (journeyStopCategory === "verified_dead_end") {
        journeyTimeline.push({
          event: "verified_dead_end",
          url: sanitizeJourneyUrl(activeJourneyPage.url()),
          domain: getSafeHostname(activeJourneyPage.url()),
          detail: "phase_2a_channels_exhausted",
        });
      }
      break;
    }

    const isRedirectHint = continuationCandidate?.source === "meta_refresh" || continuationCandidate?.source === "script_redirect";
    const nextCta = continuationCandidate && !isRedirectHint ? continuationCandidate : undefined;
    const bestCtaHref = nextCta && !nextCta.selector ? nextCta.url : "";
    const redirectHint = isRedirectHint ? continuationCandidate?.url || "" : "";

    if (nextCta?.selector) {
      await recoverBlockingPopupOrOverlay({
        page: activeJourneyPage,
        journeyTimeline,
        currentUrl: activeJourneyPage.url(),
        maxAttempts: 1,
        allowOverlayRemoval: true,
      });
    }

    const beforeClickUrl = activeJourneyPage.url();
    const beforeDomMarker = await getJourneyDomMarker(activeJourneyPage, journeyTimeline);
    const beforeClickDomState = await collectJourneyDomStateFingerprint(activeJourneyPage, journeyTimeline);
    let response: import("playwright").Response | null = null;
    const ctaLabel =
      nextCta?.label ||
      (bestCtaHref ? metadata.bestCtaLabel || "best_cta_href" : redirectHint ? "redirect_hint" : "CTA");
    const rawCtaHref = nextCta?.url || bestCtaHref || redirectHint;
    const ctaHref = rawCtaHref && !isInvalidCtaHref(rawCtaHref) ? rawCtaHref : "";
    const isJavaScriptExecution = continuationCandidate.source === "onclick" || Boolean(nextCta?.invalidHrefIgnored);
    const isFinalCtaNavigation = isFinalCtaNavigationCandidate({
      candidate: continuationCandidate,
      ctaHref,
      currentUrl: beforeClickUrl,
    });
    const ctaCandidateEvidence = await collectCtaCandidateEvidence({
      page: activeJourneyPage,
      candidate: continuationCandidate,
      label: ctaLabel,
      ctaHref,
    });
    const ctaExecutionBeforeState = await collectCtaExecutionPageState(activeJourneyPage);
    const ctaExecutionNetworkRecorder = createCtaExecutionNetworkRecorder(activeJourneyPage, attemptLifecycle);
    let clickRawError = "";
    let clickSanitizedError = "";
    let gotoRawError = "";
    let gotoSanitizedError = "";
    let navigationResponseStatus: number | null = null;

    if (rawCtaHref && !ctaHref) {
      journeyTimeline.push({
        event: "invalid_cta_href_ignored",
        url: sanitizeJourneyUrl(beforeClickUrl),
        domain: getSafeHostname(beforeClickUrl),
        detail: ctaLabel,
      });
    }

    if (nextCta?.extractedUrl && ctaHref) {
      journeyTimeline.push({
        event: "extracted_real_cta_url",
        url: sanitizeJourneyUrl(ctaHref),
        domain: getSafeHostname(ctaHref),
        detail: ctaLabel,
      });
    }

    journeyTimeline.push({
      event: "cta_candidate_found",
      url: sanitizeJourneyUrl(ctaHref || beforeClickUrl),
      domain: getSafeHostname(ctaHref || beforeClickUrl),
      detail: ctaLabel,
    });
    journeyTimeline.push({
      event: "cta_candidate_selected",
      url: sanitizeJourneyUrl(ctaHref || beforeClickUrl),
      domain: getSafeHostname(ctaHref || beforeClickUrl),
      detail: `step:${depth}:${ctaLabel}`,
    });
    journeyTimeline.push({
      event: "continuation_execute_start",
      url: sanitizeJourneyUrl(ctaHref || beforeClickUrl),
      domain: getSafeHostname(ctaHref || beforeClickUrl),
      detail: `step:${depth}:${continuationCandidate.source || "dom"}:${ctaLabel}`,
    });
    if (isFinalCtaNavigation) {
      attemptLifecycle.finalCtaNavigationInProgress = true;
      attemptLifecycle.lastNavigationRequest = sanitizeJourneyUrl(ctaHref || beforeClickUrl);
      attemptLifecycle.lastResponseStatus = null;
      attemptLifecycle.lastNextHopDomain = getSafeHostname(ctaHref || beforeClickUrl);
      journeyTimeline.push({
        event: "final_cta_navigation_started",
        url: sanitizeJourneyUrl(ctaHref || beforeClickUrl),
        domain: getSafeHostname(ctaHref || beforeClickUrl),
        detail: `step:${depth}:${ctaLabel}`,
      });
    }

    try {
      let ctaExecuted = false;
      let ctaExecutionError = "";
      let stateProgressDetected = false;

      if (redirectHint && !nextCta) {
        journeyTimeline.push({
          event: "redirect_hint_found",
          url: sanitizeJourneyUrl(redirectHint),
          domain: getSafeHostname(redirectHint),
          detail: "script_or_meta",
        });
      }

      if (nextCta?.selector) {
        journeyTimeline.push({
          event: "dom_state_before",
          url: sanitizeJourneyUrl(beforeClickUrl),
          domain: getSafeHostname(beforeClickUrl),
          detail: getDomStateTimelineDetail(beforeClickDomState),
        });
        await installHistoryApiTracker(activeJourneyPage);
        const navigationPromise = activeJourneyPage
          .waitForNavigation({ waitUntil: "domcontentloaded", timeout: requestTimeoutMs })
          .catch(() => null);
        const urlChangePromise = activeJourneyPage
          .waitForURL((url) => url.toString() !== beforeClickUrl, { timeout: Math.min(requestTimeoutMs, 8000) })
          .catch(() => null);
        const domChangePromise = beforeDomMarker
          ? activeJourneyPage.waitForFunction(
              (marker) => {
                const body = document.body;
                const text = (body?.innerText || body?.textContent || "").replace(/\s+/g, " ").trim();
                const current = `${document.documentElement?.outerHTML?.length || 0}:${text.length}:${text.slice(0, 120)}`;
                return current !== marker;
              },
              beforeDomMarker,
              { timeout: Math.min(requestTimeoutMs, 5000) },
            ).catch(() => null)
          : Promise.resolve(null);

        journeyTimeline.push({
          event: "cta_click_start",
          url: sanitizeJourneyUrl(beforeClickUrl),
          domain: getSafeHostname(beforeClickUrl),
          detail: ctaLabel,
        });
        journeyTimeline.push({
          event: "cta_click_attempt",
          url: sanitizeJourneyUrl(beforeClickUrl),
          domain: getSafeHostname(beforeClickUrl),
          detail: `step:${depth}:${ctaLabel}`,
        });
        if (isJavaScriptExecution) {
          journeyTimeline.push({
            event: "js_click_execute_start",
            url: sanitizeJourneyUrl(beforeClickUrl),
            domain: getSafeHostname(beforeClickUrl),
            detail: `step:${depth}:${ctaLabel}`,
          });
        }
        if (!ctaHref || nextCta.invalidHrefIgnored) {
          journeyTimeline.push({
            event: "dom_click_for_js_cta",
            url: sanitizeJourneyUrl(beforeClickUrl),
            domain: getSafeHostname(beforeClickUrl),
            detail: `step:${depth}:${ctaLabel}`,
          });
        }

        try {
          await activeJourneyPage.locator(nextCta.selector).first().click({ timeout: Math.min(requestTimeoutMs, 8000) });

          journeyTimeline.push({
            event: "js_cta_navigation_wait",
            url: sanitizeJourneyUrl(beforeClickUrl),
            domain: getSafeHostname(beforeClickUrl),
            detail: `step:${depth}:${ctaLabel}`,
          });
          const navigationResult = await Promise.race([
            navigationPromise,
            urlChangePromise.then(() => null),
            domChangePromise.then(() => null),
            activeJourneyPage.waitForTimeout(2500).then(() => null),
          ]);
          response = response ?? navigationResult;
          const afterClickDomMarker = await getJourneyDomMarker(activeJourneyPage, journeyTimeline);
          const afterClickDomState = await collectJourneyDomStateFingerprint(activeJourneyPage, journeyTimeline);
          stateProgressDetected = hasMeaningfulDomStateProgress(beforeClickDomState, afterClickDomState);
          journeyTimeline.push({
            event: "dom_state_after",
            url: sanitizeJourneyUrl(activeJourneyPage.url()),
            domain: getSafeHostname(activeJourneyPage.url()),
            detail: getDomStateTimelineDetail(afterClickDomState),
          });
          journeyTimeline.push({
            event: stateProgressDetected ? "state_progress_detected" : "state_progress_none",
            url: sanitizeJourneyUrl(activeJourneyPage.url()),
            domain: getSafeHostname(activeJourneyPage.url()),
            detail: `step:${depth}:${ctaLabel}`,
          });
          const historyApiChanged = await didHistoryApiChange(activeJourneyPage);
          ctaExecuted =
            activeJourneyPage.url() !== beforeClickUrl ||
            Boolean(navigationResult) ||
            Boolean(beforeDomMarker && afterClickDomMarker && beforeDomMarker !== afterClickDomMarker) ||
            stateProgressDetected ||
            historyApiChanged;

          if (historyApiChanged) {
            journeyTimeline.push({
              event: "history_api_change_detected",
              url: sanitizeJourneyUrl(activeJourneyPage.url()),
              domain: getSafeHostname(activeJourneyPage.url()),
              detail: `step:${depth}:${ctaLabel}`,
            });
          }

          if (ctaExecuted) {
            journeyTimeline.push({
              event: "cta_click_success",
              url: sanitizeJourneyUrl(activeJourneyPage.url()),
              domain: getSafeHostname(activeJourneyPage.url()),
              detail: ctaLabel,
            });
            journeyTimeline.push({
              event: "cta_click_navigated",
              url: sanitizeJourneyUrl(activeJourneyPage.url()),
              domain: getSafeHostname(activeJourneyPage.url()),
              detail: `step:${depth}:${ctaLabel}`,
            });
            if (isJavaScriptExecution) {
              journeyTimeline.push({
                event: "js_click_execute_success",
                url: sanitizeJourneyUrl(activeJourneyPage.url()),
                domain: getSafeHostname(activeJourneyPage.url()),
                detail: `step:${depth}:${ctaLabel}`,
              });
            }
          } else {
            journeyTimeline.push({
              event: "js_cta_no_navigation",
              url: sanitizeJourneyUrl(activeJourneyPage.url()),
              domain: getSafeHostname(activeJourneyPage.url()),
              detail: `step:${depth}:${ctaLabel}`,
            });
            if (isJavaScriptExecution) {
              journeyTimeline.push({
                event: "js_click_execute_failed",
                url: sanitizeJourneyUrl(activeJourneyPage.url()),
                domain: getSafeHostname(activeJourneyPage.url()),
                detail: `step:${depth}:same_page_no_change:${ctaLabel}`,
              });
              journeyTimeline.push({
                event: "js_continuation_rejected",
                url: sanitizeJourneyUrl(activeJourneyPage.url()),
                domain: getSafeHostname(activeJourneyPage.url()),
                detail: `onclick:same_page_no_change:${ctaLabel}`,
              });
              journeyTimeline.push({
                event: "continuation_no_change",
                url: sanitizeJourneyUrl(activeJourneyPage.url()),
                domain: getSafeHostname(activeJourneyPage.url()),
                detail: `step:${depth}:onclick:${ctaLabel}`,
              });
            }
          }
        } catch (error) {
          clickRawError = getRawPlaywrightErrorMessage(error);
          if (isPopupOrOverlayClickError(clickRawError)) {
            journeyTimeline.push({
              event: "popup_pointer_intercept_detected",
              url: sanitizeJourneyUrl(beforeClickUrl),
              domain: getSafeHostname(beforeClickUrl),
              detail: `step:${depth}:${ctaLabel}`,
            });
            const popupRecovered = await recoverBlockingPopupOrOverlay({
              page: activeJourneyPage,
              journeyTimeline,
              currentUrl: beforeClickUrl,
              maxAttempts: 2,
              allowOverlayRemoval: true,
            });

            if (popupRecovered) {
              journeyTimeline.push({
                event: "popup_retry_original_cta",
                url: sanitizeJourneyUrl(activeJourneyPage.url() || beforeClickUrl),
                domain: getSafeHostname(activeJourneyPage.url() || beforeClickUrl),
                detail: `step:${depth}:${ctaLabel}`,
              });

              try {
                await activeJourneyPage.locator(nextCta.selector).first().click({ timeout: Math.min(requestTimeoutMs, 5000) });
                const navigationResult = await Promise.race([
                  navigationPromise,
                  urlChangePromise.then(() => null),
                  domChangePromise.then(() => null),
                  activeJourneyPage.waitForTimeout(2500).then(() => null),
                ]);
                response = response ?? navigationResult;
                const afterClickDomMarker = await getJourneyDomMarker(activeJourneyPage, journeyTimeline);
                const afterClickDomState = await collectJourneyDomStateFingerprint(activeJourneyPage, journeyTimeline);
                stateProgressDetected = hasMeaningfulDomStateProgress(beforeClickDomState, afterClickDomState);
                const historyApiChanged = await didHistoryApiChange(activeJourneyPage);
                ctaExecuted =
                  activeJourneyPage.url() !== beforeClickUrl ||
                  Boolean(navigationResult) ||
                  Boolean(beforeDomMarker && afterClickDomMarker && beforeDomMarker !== afterClickDomMarker) ||
                  stateProgressDetected ||
                  historyApiChanged;

                if (ctaExecuted) {
                  journeyTimeline.push({
                    event: "popup_recovery_success",
                    url: sanitizeJourneyUrl(activeJourneyPage.url()),
                    domain: getSafeHostname(activeJourneyPage.url()),
                    detail: `retry_original_cta:${depth}:${ctaLabel}`,
                  });
                  clickRawError = "";
                  clickSanitizedError = "";
                  ctaExecutionError = "";
                } else {
                  journeyTimeline.push({
                    event: "popup_recovery_failed",
                    url: sanitizeJourneyUrl(activeJourneyPage.url()),
                    domain: getSafeHostname(activeJourneyPage.url()),
                    detail: `retry_no_movement:${depth}:${ctaLabel}`,
                  });
                }
              } catch (retryError) {
                journeyTimeline.push({
                  event: "popup_recovery_failed",
                  url: sanitizeJourneyUrl(activeJourneyPage.url() || beforeClickUrl),
                  domain: getSafeHostname(activeJourneyPage.url() || beforeClickUrl),
                  detail: truncateText(getRawPlaywrightErrorMessage(retryError), 200),
                });
              }
            }
          }
          if (!ctaExecuted && /intercepts pointer events/i.test(clickRawError)) {
            journeyTimeline.push({
              event: "pointer_interceptor_detected",
              url: sanitizeJourneyUrl(beforeClickUrl),
              domain: getSafeHostname(beforeClickUrl),
              detail: `step:${depth}:${ctaLabel}`,
            });
            const interceptorSelector = await resolvePointerInterceptorContainerSelector(
              activeJourneyPage,
              nextCta.selector,
            );

            if (interceptorSelector) {
              journeyTimeline.push({
                event: "pointer_interceptor_container_click_start",
                url: sanitizeJourneyUrl(beforeClickUrl),
                domain: getSafeHostname(beforeClickUrl),
                detail: `step:${depth}:${ctaLabel}`,
              });

              try {
                await activeJourneyPage.locator(interceptorSelector).first().click({ timeout: Math.min(requestTimeoutMs, 5000) });
                const navigationResult = await Promise.race([
                  navigationPromise,
                  urlChangePromise.then(() => null),
                  domChangePromise.then(() => null),
                  activeJourneyPage.waitForTimeout(2500).then(() => null),
                ]);
                response = response ?? navigationResult;
                const afterClickDomMarker = await getJourneyDomMarker(activeJourneyPage, journeyTimeline);
                const afterClickDomState = await collectJourneyDomStateFingerprint(activeJourneyPage, journeyTimeline);
                stateProgressDetected = hasMeaningfulDomStateProgress(beforeClickDomState, afterClickDomState);
                const historyApiChanged = await didHistoryApiChange(activeJourneyPage);
                ctaExecuted =
                  activeJourneyPage.url() !== beforeClickUrl ||
                  Boolean(navigationResult) ||
                  Boolean(beforeDomMarker && afterClickDomMarker && beforeDomMarker !== afterClickDomMarker) ||
                  stateProgressDetected ||
                  historyApiChanged;

                if (ctaExecuted) {
                  journeyTimeline.push({
                    event: "pointer_interceptor_container_click_success",
                    url: sanitizeJourneyUrl(activeJourneyPage.url()),
                    domain: getSafeHostname(activeJourneyPage.url()),
                    detail: `step:${depth}:${ctaLabel}`,
                  });
                  clickRawError = "";
                  clickSanitizedError = "";
                  ctaExecutionError = "";
                } else {
                  journeyTimeline.push({
                    event: "pointer_interceptor_container_click_failed",
                    url: sanitizeJourneyUrl(activeJourneyPage.url()),
                    domain: getSafeHostname(activeJourneyPage.url()),
                    detail: `step:${depth}:no_movement:${ctaLabel}`,
                  });
                }
              } catch (fallbackError) {
                journeyTimeline.push({
                  event: "pointer_interceptor_container_click_failed",
                  url: sanitizeJourneyUrl(beforeClickUrl),
                  domain: getSafeHostname(beforeClickUrl),
                  detail: truncateText(getRawPlaywrightErrorMessage(fallbackError), 200),
                });
              }
            }
          }
          if (ctaExecuted) {
            // The safe interceptor-container fallback moved the journey forward.
          } else {
          ctaExecutionError = getBrowserErrorMessage(error);
          clickSanitizedError = ctaExecutionError;
          journeyTimeline.push({
            event: "cta_click_failed",
            url: sanitizeJourneyUrl(beforeClickUrl),
            domain: getSafeHostname(beforeClickUrl),
            detail: ctaExecutionError,
          });
          journeyTimeline.push({
            event: "cta_click_error_detail",
            url: sanitizeJourneyUrl(beforeClickUrl),
            domain: getSafeHostname(beforeClickUrl),
            detail: truncateText(clickRawError, 300),
          });
          if (isJavaScriptExecution) {
            journeyTimeline.push({
              event: "js_click_execute_failed",
              url: sanitizeJourneyUrl(beforeClickUrl),
              domain: getSafeHostname(beforeClickUrl),
              detail: `step:${depth}:${getCleanFailureReason(classifyFailure(ctaExecutionError), ctaExecutionError)}`,
            });
          }
          }
        }
      }

      if (!ctaExecuted && ctaHref && ctaHref !== beforeClickUrl && !isChromiumInternalErrorPage(ctaHref)) {
        const hrefSafetyError = await getUrlSafetyError(new URL(ctaHref)).catch((error) =>
          getBrowserErrorMessage(error),
        );

        if (!hrefSafetyError) {
          journeyTimeline.push({
            event: "cta_goto_start",
            url: sanitizeJourneyUrl(ctaHref),
            domain: getSafeHostname(ctaHref),
            detail: ctaLabel,
          });
          journeyTimeline.push({
            event: "cta_goto_fallback",
            url: sanitizeJourneyUrl(ctaHref),
            domain: getSafeHostname(ctaHref),
            detail: `step:${depth}:${ctaLabel}`,
          });

          try {
            response = await activeJourneyPage.goto(ctaHref, {
              waitUntil: "domcontentloaded",
              timeout: requestTimeoutMs,
            });
            navigationResponseStatus = response?.status() ?? null;
            ctaExecuted = true;
            journeyTimeline.push({
              event: "cta_goto_success",
              url: sanitizeJourneyUrl(activeJourneyPage.url()),
              domain: getSafeHostname(activeJourneyPage.url()),
              detail: ctaLabel,
            });
          } catch (error) {
            gotoRawError = getRawPlaywrightErrorMessage(error);
            ctaExecutionError = getBrowserErrorMessage(error);
            gotoSanitizedError = ctaExecutionError;
            journeyTimeline.push({
              event: "cta_goto_failed",
              url: sanitizeJourneyUrl(ctaHref),
              domain: getSafeHostname(ctaHref),
              detail: getCleanFailureReason(classifyFailure(ctaExecutionError), ctaExecutionError),
            });
            journeyTimeline.push({
              event: "cta_goto_error_detail",
              url: sanitizeJourneyUrl(ctaHref),
              domain: getSafeHostname(ctaHref),
              detail: truncateText(gotoRawError, 300),
            });
          }
        } else {
          ctaExecutionError = hrefSafetyError;
        }
      }

      if (!ctaExecuted) {
        throw new Error(ctaExecutionError || "cta_execution_failed");
      }
    } catch (error) {
      const ctaExecutionAfterState = await collectCtaExecutionPageState(activeJourneyPage);
      const networkEvidence = ctaExecutionNetworkRecorder.getEvidence();
      ctaExecutionNetworkRecorder.detach();
      const rawExecutionError = getRawPlaywrightErrorMessage(error);
      const contextClosedDuringNavigation = isFinalCtaNavigation && isContextClosedDuringNavigationError(rawExecutionError);
      const attemptedFinalHop = contextClosedDuringNavigation
        ? getAttemptedFinalHopFromNetworkRecords(networkEvidence.records, beforeClickUrl)
        : { url: "", domain: "", status: null };
      if (contextClosedDuringNavigation) {
        stopReason = "context_closed_during_navigation";
        journeyStopCategory = "navigation_failed";
        finalNavigationStatus = "context_closed_during_navigation";
        attemptedFinalUrl = attemptedFinalHop.url || attemptLifecycle.lastNavigationRequest;
        attemptedFinalDomain =
          attemptedFinalHop.domain ||
          attemptLifecycle.lastNextHopDomain ||
          getSafeHostname(attemptedFinalUrl);
        attemptLifecycle.lastNavigationRequest = attemptedFinalUrl;
        attemptLifecycle.lastNextHopDomain = attemptedFinalDomain;
        attemptLifecycle.lastResponseStatus = attemptedFinalHop.status ?? attemptLifecycle.lastResponseStatus;
        if (attemptedFinalDomain) {
          journeyTimeline.push({
            event: "final_cta_network_activity",
            url: attemptedFinalUrl,
            domain: attemptedFinalDomain,
            detail: `status:${attemptLifecycle.lastResponseStatus ?? ""}`,
          });
        }
        journeyTimeline.push({
          event: "context_closed_during_navigation",
          url: attemptedFinalUrl || sanitizeJourneyUrl(beforeClickUrl),
          domain: attemptedFinalDomain || getSafeHostname(beforeClickUrl),
          detail: `step:${depth}:${ctaLabel}:${truncateText(rawExecutionError, 160)}`,
        });
        if (attemptedFinalDomain) {
          journeyTimeline.push({
            event: "attempted_final_domain_preserved",
            url: attemptedFinalUrl,
            domain: attemptedFinalDomain,
            detail: `status:${attemptLifecycle.lastResponseStatus ?? ""}`,
          });
          path.push({
            step: `CTA ${depth}: ${ctaLabel} attempted final navigation`,
            url: attemptedFinalUrl || beforeClickUrl,
            domain: attemptedFinalDomain,
            pageType: "Unknown",
            status: attemptLifecycle.lastResponseStatus ?? 0,
            redirectCount: getPlaywrightRedirectCount(response) + 1,
          });
        }
      } else {
        stopReason = "cta_execution_failed";
        journeyStopCategory = "navigation_failed";
      }
      await saveCtaExecutionEvidenceIfNeeded({
        evidence: {
          reason: contextClosedDuringNavigation ? "context_closed_during_navigation" : getBrowserErrorMessage(error),
          country,
          attempt: attemptNumber,
          depth,
          label: ctaLabel,
          candidate: ctaCandidateEvidence,
          before: ctaExecutionBeforeState,
          after: ctaExecutionAfterState,
          clickRawError,
          clickSanitizedError,
          gotoRawError,
          gotoSanitizedError,
          network: networkEvidence.records,
          popupOpened: networkEvidence.popupOpened,
          popupUrl: networkEvidence.popupUrl,
          navigationResponseStatus,
          urlChanged: Boolean(
            ctaExecutionBeforeState &&
              ctaExecutionAfterState &&
              ctaExecutionBeforeState.url !== ctaExecutionAfterState.url,
          ),
          domChanged: Boolean(
            ctaExecutionBeforeState &&
              ctaExecutionAfterState &&
              ctaExecutionBeforeState.domMarker !== ctaExecutionAfterState.domMarker,
          ),
          historyChanged: Boolean(
            ctaExecutionBeforeState &&
              ctaExecutionAfterState &&
              ctaExecutionBeforeState.historyLength !== ctaExecutionAfterState.historyLength,
          ),
          cookiesChanged: Boolean(
            ctaExecutionBeforeState &&
              ctaExecutionAfterState &&
              didStringListChange(ctaExecutionBeforeState.cookieNames, ctaExecutionAfterState.cookieNames),
          ),
          localStorageChanged: Boolean(
            ctaExecutionBeforeState &&
              ctaExecutionAfterState &&
              didStringListChange(ctaExecutionBeforeState.localStorageKeys, ctaExecutionAfterState.localStorageKeys),
          ),
          sessionStorageChanged: Boolean(
            ctaExecutionBeforeState &&
              ctaExecutionAfterState &&
              didStringListChange(ctaExecutionBeforeState.sessionStorageKeys, ctaExecutionAfterState.sessionStorageKeys),
          ),
        },
        journeyTimeline,
      });
      journeyTimeline.push({
        event: contextClosedDuringNavigation ? "context_closed_during_navigation" : "cta_click_failed",
        url: sanitizeJourneyUrl(beforeClickUrl),
        domain: getSafeHostname(beforeClickUrl),
        detail: contextClosedDuringNavigation ? attemptedFinalDomain || "final_navigation" : getBrowserErrorMessage(error),
      });
      journeyTimeline.push({
        event: "cta_execution_failed",
        url: sanitizeJourneyUrl(beforeClickUrl),
        domain: getSafeHostname(beforeClickUrl),
        detail: `step:${depth}:${ctaLabel}`,
      });
      journeyTimeline.push({
        event: "continuation_execute_failed",
        url: sanitizeJourneyUrl(beforeClickUrl),
        domain: getSafeHostname(beforeClickUrl),
        detail: `step:${depth}:${continuationCandidate.source || "dom"}:${ctaLabel}`,
      });
      journeyTimeline.push({
        event: "journey_stop_decision",
        url: attemptedFinalUrl || sanitizeJourneyUrl(beforeClickUrl),
        domain: attemptedFinalDomain || getSafeHostname(beforeClickUrl),
        detail: contextClosedDuringNavigation
          ? "navigation_failed:context_closed_during_navigation"
          : "navigation_failed:cta_execution_failed",
      });
      console.warn("[Smartlink Analyzer] Safe CTA click failed", {
        depth,
        label: ctaLabel,
        error: contextClosedDuringNavigation ? "context_closed_during_navigation" : getBrowserErrorMessage(error),
        attemptedFinalDomain,
      });
      attemptLifecycle.finalCtaNavigationInProgress = false;
      break;
    }

    let activePage: import("playwright").Page;
    let currentUrl = beforeClickUrl;
    let afterExecutionDomMarker = "";
    let afterExecutionDomState: JourneyDomStateFingerprint | null = null;
    let nextMetadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>;
    try {
      activePage = await waitForJourneyStability({
        page: activeJourneyPage,
        timeoutMs: Math.max(8000, Math.min(timing.waitAfterPageLoadMs + 5000, 12000)),
        journeyTimeline,
      });
      activeJourneyPage = activePage;
      attachJourneyNetworkInspector(activeJourneyPage, networkDomains);
      currentUrl = activePage.url();
      afterExecutionDomMarker = await getJourneyDomMarker(activePage, journeyTimeline);
      afterExecutionDomState = await collectJourneyDomStateFingerprint(activePage, journeyTimeline);
      nextMetadata = await getRenderedPageMetadata(activePage, journeyTimeline);
      nextMetadata = await waitForLoaderCompletion({
        page: activePage,
        metadata: nextMetadata,
        journeyTimeline,
        timeoutMs: 20_000,
      });
    } catch (error) {
      const rawPostNavigationError = getRawPlaywrightErrorMessage(error);
      const networkEvidence = ctaExecutionNetworkRecorder.getEvidence();
      ctaExecutionNetworkRecorder.detach();
      const contextClosedDuringNavigation = isFinalCtaNavigation && isContextClosedDuringNavigationError(rawPostNavigationError);
      const contextRecoveryFailed = isRecoverableNavigationEvaluationError(error);

      if (!contextClosedDuringNavigation && !contextRecoveryFailed) {
        throw error;
      }

      const attemptedFinalHop = getAttemptedFinalHopFromNetworkRecords(networkEvidence.records, beforeClickUrl);
      stopReason = contextClosedDuringNavigation
        ? "context_closed_during_navigation"
        : "navigation_context_recovery_failed";
      journeyStopCategory = "navigation_failed";
      finalNavigationStatus = stopReason;
      attemptedFinalUrl = attemptedFinalHop.url || attemptLifecycle.lastNavigationRequest;
      attemptedFinalDomain =
        attemptedFinalHop.domain ||
        attemptLifecycle.lastNextHopDomain ||
        getSafeHostname(attemptedFinalUrl);
      attemptLifecycle.lastNavigationRequest = attemptedFinalUrl;
      attemptLifecycle.lastNextHopDomain = attemptedFinalDomain;
      attemptLifecycle.lastResponseStatus = attemptedFinalHop.status ?? attemptLifecycle.lastResponseStatus;
      attemptLifecycle.finalCtaNavigationInProgress = false;
      if (attemptedFinalDomain) {
        journeyTimeline.push({
          event: "final_cta_network_activity",
          url: attemptedFinalUrl,
          domain: attemptedFinalDomain,
          detail: `status:${attemptLifecycle.lastResponseStatus ?? ""}`,
        });
      }
      journeyTimeline.push({
        event: contextClosedDuringNavigation ? "context_closed_during_navigation" : "context_recovery_failed",
        url: attemptedFinalUrl || sanitizeJourneyUrl(beforeClickUrl),
        domain: attemptedFinalDomain || getSafeHostname(beforeClickUrl),
        detail: `post_navigation:${truncateText(rawPostNavigationError, 160)}`,
      });
      if (attemptedFinalDomain) {
        journeyTimeline.push({
          event: "attempted_final_domain_preserved",
          url: attemptedFinalUrl,
          domain: attemptedFinalDomain,
          detail: `status:${attemptLifecycle.lastResponseStatus ?? ""}`,
        });
        path.push({
          step: `CTA ${depth}: ${ctaLabel} attempted final navigation`,
          url: attemptedFinalUrl || beforeClickUrl,
          domain: attemptedFinalDomain,
          pageType: "Unknown",
          status: attemptLifecycle.lastResponseStatus ?? 0,
          redirectCount: getPlaywrightRedirectCount(response) + 1,
        });
      }
      journeyTimeline.push({
        event: "journey_stop_decision",
        url: attemptedFinalUrl || sanitizeJourneyUrl(beforeClickUrl),
        domain: attemptedFinalDomain || getSafeHostname(beforeClickUrl),
        detail: `navigation_failed:${stopReason}`,
      });
      break;
    }

    const postExecutionNetworkEvidence = ctaExecutionNetworkRecorder.getEvidence();
    ctaExecutionNetworkRecorder.detach();
    if (isFinalCtaNavigation) {
      const attemptedFinalHop = getAttemptedFinalHopFromNetworkRecords(postExecutionNetworkEvidence.records, beforeClickUrl);
      attemptedFinalUrl = attemptedFinalHop.url || attemptedFinalUrl;
      attemptedFinalDomain = attemptedFinalHop.domain || attemptedFinalDomain;
      finalNavigationStatus = attemptedFinalDomain ? "navigation_observed" : finalNavigationStatus;
      if (attemptedFinalDomain) {
        journeyTimeline.push({
          event: "final_cta_network_activity",
          url: attemptedFinalUrl,
          domain: attemptedFinalDomain,
          detail: `status:${attemptedFinalHop.status ?? attemptLifecycle.lastResponseStatus ?? ""}`,
        });
      }
      attemptLifecycle.finalCtaNavigationInProgress = false;
    }
    finalMetadata = nextMetadata;
    const executionStateProgressDetected = hasMeaningfulDomStateProgress(beforeClickDomState, afterExecutionDomState);
    const pageChanged =
      currentUrl !== beforeClickUrl ||
      Boolean(beforeDomMarker && afterExecutionDomMarker && beforeDomMarker !== afterExecutionDomMarker) ||
      executionStateProgressDetected;
    journeyTimeline.push({
      event: pageChanged ? "continuation_page_changed" : "continuation_no_change",
      url: sanitizeJourneyUrl(currentUrl),
      domain: getSafeHostname(currentUrl),
      detail: `step:${depth}:${continuationCandidate.source || "dom"}:${ctaLabel}`,
    });
    if (executionStateProgressDetected) {
      journeyTimeline.push({
        event: "cta_reenumeration_after_state_change",
        url: sanitizeJourneyUrl(currentUrl),
        domain: getSafeHostname(currentUrl),
        detail: `step:${depth}:${nextMetadata.ctaCandidates.length}:${nextMetadata.clickableCount}`,
      });
    }

    if (isInternalEmptyNavigation({ url: currentUrl, metadata: nextMetadata })) {
      const previousRealUrl = getLastRealJourneyUrl(journeyTimeline, beforeClickUrl);
      const internalUrl = sanitizeJourneyUrl(currentUrl) || currentUrl;
      stopReason = "internal_empty_after_navigation";
      journeyStopCategory = "navigation_failed";
      currentPageType = "Unknown";
      journeyTimeline.push({
        event: "internal_empty_navigation_detected",
        url: internalUrl,
        domain: getSafeHostname(currentUrl),
        detail: [
          `previousRealUrl:${previousRealUrl}`,
          `htmlLength:${nextMetadata.htmlLength}`,
          `bodyTextLength:${nextMetadata.visibleTextLength}`,
          `inputCount:${nextMetadata.visibleInputs + nextMetadata.iframeInputFields}`,
          `clickableCount:${nextMetadata.clickableCount}`,
          `label:${ctaLabel}`,
          `candidate:${sanitizeJourneyUrl(ctaHref || rawCtaHref || "")}`,
        ].join("|"),
      });
      journeyTimeline.push({
        event: "continuation_execute_failed",
        url: internalUrl,
        domain: getSafeHostname(currentUrl),
        detail: `step:${depth}:${continuationCandidate.source || "dom"}:${ctaLabel}:internal_empty_after_navigation`,
      });
      journeyTimeline.push({
        event: "journey_stop_decision",
        url: internalUrl,
        domain: getSafeHostname(currentUrl),
        detail: "navigation_failed:internal_empty_after_navigation",
      });
      if (previousRealUrl) {
        path.push({
          step: `CTA ${depth}: ${nextCta?.label || "redirect hint"} blocked after navigation`,
          url: previousRealUrl,
          domain: getSafeHostname(previousRealUrl),
          pageType: "Unknown",
          status: response?.status() ?? 0,
          redirectCount: getPlaywrightRedirectCount(response) + (beforeClickUrl === currentUrl ? 0 : 1),
        });
      }
      await saveInterlayerNetworkEvidenceIfNeeded({
        country,
        attemptNumber,
        depth,
        reason: stopReason,
        previousRealUrl,
        internalUrl,
        htmlLength: nextMetadata.htmlLength,
        bodyTextLength: nextMetadata.visibleTextLength,
        inputCount: nextMetadata.visibleInputs + nextMetadata.iframeInputFields,
        clickableCount: nextMetadata.clickableCount,
        ctaLabel,
        candidateUrl: ctaHref || rawCtaHref || "",
        recorder: interlayerNetworkEvidenceRecorder,
        journeyTimeline,
      });
      console.warn("[Smartlink Analyzer] Internal empty navigation detected after CTA", {
        depth,
        label: ctaLabel,
        previousRealUrl,
        internalUrl,
        htmlLength: nextMetadata.htmlLength,
        bodyTextLength: nextMetadata.visibleTextLength,
        inputCount: nextMetadata.visibleInputs + nextMetadata.iframeInputFields,
        clickableCount: nextMetadata.clickableCount,
      });
      break;
    }

    journeyTimeline.push({
      event: "continuation_execute_success",
      url: sanitizeJourneyUrl(currentUrl),
      domain: getSafeHostname(currentUrl),
      detail: `step:${depth}:${continuationCandidate.source || "dom"}:${ctaLabel}`,
    });
    currentPageType = classifyPage({
      url: currentUrl,
      title: nextMetadata.title,
      formCount: nextMetadata.formCount,
      emailFields: nextMetadata.emailFields,
      passwordFields: nextMetadata.passwordFields,
      ctaText: nextMetadata.ctaCandidates[0]?.label ?? nextCta?.label ?? "redirect hint",
    });
    allCtaCandidates.push(...nextMetadata.ctaCandidates);

    path.push({
      step: `CTA ${depth}: ${nextCta?.label || "redirect hint"}`,
      url: currentUrl,
      domain: new URL(currentUrl).hostname,
      pageType: currentPageType,
      status: response?.status() ?? 0,
      redirectCount: getPlaywrightRedirectCount(response) + ((nextCta?.url || redirectHint) === currentUrl ? 0 : 1),
    });
    redirectCount += getPlaywrightRedirectCount(response) + (beforeClickUrl === currentUrl ? 0 : 1);
    clickedSteps += 1;
    journeyTimeline.push({
      event: "cta_clicked",
      url: sanitizeJourneyUrl(currentUrl),
      domain: new URL(currentUrl).hostname,
      detail: nextCta?.label || "redirect_hint",
    });
    journeyTimeline.push({
      event: "journey_step_completed",
      url: sanitizeJourneyUrl(currentUrl),
      domain: new URL(currentUrl).hostname,
      detail: `step:${depth}:${nextCta?.label || "redirect_hint"}`,
    });

    const detectedFields = getDetectedFields(nextMetadata);
    if (
      detectedFields.email ||
      detectedFields.username ||
      detectedFields.phone ||
      detectedFields.password ||
      detectedFields.firstName ||
      detectedFields.lastName ||
      detectedFields.dateOfBirth ||
      detectedFields.zip ||
      detectedFields.registrationForm
    ) {
      journeyTimeline.push({
        event: "form_detected",
        url: sanitizeJourneyUrl(currentUrl),
        domain: new URL(currentUrl).hostname,
        detail: String(nextMetadata.visibleInputs),
      });
    }
    console.info("[Smartlink Analyzer] Safe CTA click made", {
      depth,
      label: nextCta?.label || "redirect_hint",
      domain: new URL(currentUrl).hostname,
    });

    const nextFinalPage = detectFinalOfferPage({
      url: currentUrl,
      title: nextMetadata.title,
      metaText: `${nextMetadata.metaText} ${nextMetadata.formText}`,
      pageType: currentPageType,
      fields: detectedFields,
      initialUrl,
      clickedSteps,
      navigationError,
      challenge: getChallengeDetection(nextMetadata),
      inspection: getDomInspection(nextMetadata),
    });
    stopReason = nextFinalPage.finalPageDetected ? nextFinalPage.reason : "";

    if (depth === maxCtaDepth && !stopReason) {
      stopReason = "max_steps_reached_no_offer";
      journeyStopCategory = "journey_limit_exhausted";
      journeyTimeline.push({
        event: "cta_step_limit_reached",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: String(maxCtaDepth),
      });
      journeyTimeline.push({
        event: "max_steps_reached",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: String(maxCtaDepth),
      });
      journeyTimeline.push({
        event: "journey_stop_decision",
        url: sanitizeJourneyUrl(activeJourneyPage.url()),
        domain: getSafeHostname(activeJourneyPage.url()),
        detail: "journey_limit_exhausted",
      });
    }
  }

  return {
    path,
    ctaCandidates: dedupeCtaCandidates(allCtaCandidates),
    stopReason,
    clickedSteps,
    finalMetadata,
    redirectCount,
    activePage: activeJourneyPage,
    journeyStopCategory,
    attemptedFinalUrl,
    attemptedFinalDomain,
    finalNavigationStatus,
  };
}

function classifyPage({
  url,
  title,
  formCount,
  emailFields,
  passwordFields,
  ctaText,
}: {
  url: string;
  title: string;
  formCount: number;
  emailFields: number;
  passwordFields: number;
  ctaText: string;
}): PageType {
  const text = `${url} ${title} ${ctaText}`.toLowerCase();

  if (
    passwordFields === 0 &&
    /(?:\/messages\b|\/profile\b|\/notifications\b|\/chat\b|\/inbox\b|\/account\b|member|user_id|session)/.test(text)
  ) {
    return "Member Area";
  }

  if (passwordFields > 0 || /\blogin|sign[ -]?in\b/.test(text)) {
    return "Login Page";
  }

  if (/checkout|payment|billing|order|cart|purchase/.test(text)) {
    return "Checkout Page";
  }

  if (/register|registration|create account|join now/.test(text)) {
    return "Register Page";
  }

  if (/sign[ -]?up|signup/.test(text)) {
    return "Signup Page";
  }

  if (/download|apk|installer|pdf|file/.test(text)) {
    return "Download Page";
  }

  if (formCount > 0 && emailFields > 0) {
    return "Lead Form";
  }

  if (/offer|claim|deal|download|get access/.test(text)) {
    return "Offer Page";
  }

  if (/continue|next|proceed|start|get started|open offer/.test(text)) {
    return "Bridge Page";
  }

  if (formCount === 0) {
    return "Landing Page";
  }

  return "Unknown";
}

function getDetectedFields(metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>): DetectedFields {
  return {
    email: metadata.emailFields > 0,
    username: metadata.usernameFields > 0,
    phone: metadata.phoneFields > 0,
    password: metadata.passwordFields > 0,
    firstName: metadata.firstNameFields > 0,
    lastName: metadata.lastNameFields > 0,
    dateOfBirth: metadata.dateOfBirthFields > 0,
    zip: metadata.zipFields > 0,
    requiredInputs: metadata.requiredInputs,
    visibleInputs: metadata.visibleInputs + metadata.iframeInputFields,
    registrationForm: metadata.registrationForms > 0 || metadata.iframeFormCount > 0,
  };
}

function getLoaderStateReason(metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>) {
  const text = `${metadata.title || ""} ${metadata.metaText || ""} ${metadata.formText || ""} ${metadata.visibleTextSample || ""}`
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const hasLoaderText = /\b(loading|please wait|wait|finding|searching|matching|processing|loader|begeisterte partner finden|partner finden|partner|finden|bitte warten|einen moment|moment bitte|laden)\b/i.test(text);
  const hasLeadForm =
    metadata.visibleInputs + metadata.iframeInputFields > 0 ||
    metadata.formCount > 0 ||
    metadata.registrationForms > 0 ||
    metadata.iframeFormCount > 0;
  const hasRealCta = metadata.ctaCandidates.length > 0;
  const shortLoaderLikePage = metadata.visibleTextLength <= 180 && metadata.scriptCount > 0;

  if (hasLoaderText && !hasLeadForm && !hasRealCta && shortLoaderLikePage) {
    return truncateText(text, 120) || "loader_state";
  }

  return "";
}

async function waitForLoaderCompletion({
  page,
  metadata,
  journeyTimeline,
  timeoutMs = 20_000,
}: {
  page: import("playwright").Page;
  metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>;
  journeyTimeline: JourneyTimelineEvent[];
  timeoutMs?: number;
}) {
  let loaderReason = getLoaderStateReason(metadata);

  if (!loaderReason) {
    return metadata;
  }

  const startedAt = Date.now();
  let latestMetadata = metadata;
  journeyTimeline.push({
    event: "loader_state_detected",
    url: sanitizeJourneyUrl(page.url()),
    domain: getSafeHostname(page.url()),
    detail: loaderReason,
  });
  journeyTimeline.push({
    event: "loader_wait_started",
    url: sanitizeJourneyUrl(page.url()),
    domain: getSafeHostname(page.url()),
    detail: String(timeoutMs),
  });

  while (Date.now() - startedAt < timeoutMs) {
    await Promise.allSettled([
      page.waitForLoadState("domcontentloaded", { timeout: 3000 }),
      page.waitForLoadState("networkidle", { timeout: 3500 }),
      page.waitForTimeout(750),
    ]);
    latestMetadata = await getRenderedPageMetadata(page, journeyTimeline).catch(() => latestMetadata);
    loaderReason = getLoaderStateReason(latestMetadata);

    if (!loaderReason) {
      journeyTimeline.push({
        event: "loader_wait_completed",
        url: sanitizeJourneyUrl(page.url()),
        domain: getSafeHostname(page.url()),
        detail: String(Date.now() - startedAt),
      });
      return latestMetadata;
    }
  }

  journeyTimeline.push({
    event: "loader_wait_timeout",
    url: sanitizeJourneyUrl(page.url()),
    domain: getSafeHostname(page.url()),
    detail: loaderReason || "loader_timeout",
  });

  return latestMetadata;
}

function getContinuationStopDiagnosticReason({
  metadata,
  delayedChanged,
  fallbackReason,
}: {
  metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>;
  delayedChanged: boolean;
  fallbackReason: string;
}) {
  const rejectedElements = metadata.clickableElementDump || [];
  const promotedCount = metadata.ctaCandidates.length;
  const passiveImageCount = rejectedElements.filter((element) =>
    element.tagName === "img" &&
    element.rejectionReason === "unsupported_element" &&
    !element.href &&
    !element.onclick,
  ).length;
  const hiddenRejectedCount = rejectedElements.filter((element) =>
    element.rejectionReason === "hidden_or_disabled" ||
    element.visibility?.visible === false,
  ).length;

  if (fallbackReason === "max_steps_reached_no_offer") {
    return "max_depth";
  }

  if (fallbackReason === "context_closed_during_navigation") {
    return "context_closed_during_navigation";
  }

  if (promotedCount === 0 && passiveImageCount > 0 && passiveImageCount === rejectedElements.length) {
    return "passive_images_only";
  }

  if (promotedCount === 0 && hiddenRejectedCount > 0 && hiddenRejectedCount === rejectedElements.length) {
    return "hidden_cta_only";
  }

  if (promotedCount === 0 && metadata.linkCount + metadata.buttonCount + metadata.clickableCount === 0) {
    return "no_visible_cta";
  }

  if (!delayedChanged) {
    return "no_dom_change_after_wait";
  }

  return fallbackReason || "no_visible_cta";
}

function getChallengeDetection(
  metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>,
): ChallengeDetection {
  const category =
    metadata.challengeCategory &&
    isChallengeFailureCategory(metadata.challengeCategory)
      ? metadata.challengeCategory
      : "";

  return {
    category,
    reason: category ? metadata.challengeReason || category : "",
    match: metadata.challengeMatch || "",
  };
}

function isChallengeFailureCategory(value: string): value is FailureCategory {
  return [
    "bot_challenge_detected",
    "captcha_detected",
    "access_denied",
    "javascript_required",
    "empty_script_page",
  ].includes(value);
}

function getPageDiagnostics(
  metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>,
  url: string,
  networkDomains: string[] = [],
): PageDiagnostics {
  let domain = "";
  let path = "";

  try {
    const parsedUrl = new URL(url);
    domain = parsedUrl.hostname;
    path = parsedUrl.pathname;
  } catch {
    // Keep diagnostics safe and empty if the URL cannot be parsed.
  }

  return {
    title: truncateText(metadata.title || "", 120),
    bodyTextLength: metadata.visibleTextLength,
    htmlLength: metadata.htmlLength,
    scriptCount: metadata.scriptCount,
    iframeCount: metadata.iframeCount,
    formCount: metadata.formCount + metadata.iframeFormCount,
    inputCount: metadata.visibleInputs + metadata.iframeInputFields,
    domain,
    path,
    challengeMatch: metadata.challengeMatch || "",
    linkCount: metadata.linkCount,
    buttonCount: metadata.buttonCount,
    clickableCount: metadata.clickableCount,
    bestCtaLabel: truncateText(metadata.bestCtaLabel || "", 80),
    bestCtaHref: sanitizeJourneyUrl(metadata.bestCtaHref || ""),
    networkDomains: networkDomains.slice(0, 20),
    scriptRedirectHints: metadata.scriptRedirectHints.map(sanitizeJourneyUrl).filter(Boolean).slice(0, 8),
    metaRefreshHints: metadata.metaRefreshHints.map(sanitizeJourneyUrl).filter(Boolean).slice(0, 5),
  };
}

function getDomInspection(metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>) {
  return {
    bodyTextLength: metadata.visibleTextLength,
    htmlLength: metadata.htmlLength,
    scriptCount: metadata.scriptCount,
    linkCount: metadata.linkCount,
    buttonCount: metadata.buttonCount,
    clickableCount: metadata.clickableCount,
    scriptRedirectHintCount: metadata.scriptRedirectHints.length,
    metaRefreshHintCount: metadata.metaRefreshHints.length,
  };
}

function detectFinalOfferPage({
  url,
  title,
  metaText,
  pageType,
  fields,
  initialUrl,
  clickedSteps,
  navigationError,
  challenge,
  inspection,
}: {
  url: string;
  title: string;
  metaText: string;
  pageType: PageType;
  fields: DetectedFields;
  initialUrl: string;
  clickedSteps: number;
  navigationError: string;
  challenge: ChallengeDetection;
  inspection: ReturnType<typeof getDomInspection>;
}) {
  const finalDomain = new URL(url).hostname.replace(/^www\./, "");
  const initialDomain = new URL(initialUrl).hostname.replace(/^www\./, "");
  const text = `${url} ${title} ${metaText}`.toLowerCase();
  const reasons: string[] = [];
  let offerConfidence = 0;

  if (challenge.category) {
    return {
      finalPageDetected: false,
      offerConfidence,
      noOfferReason: challenge.reason,
      reason: challenge.reason,
    };
  }

  if (
    pageType === "Member Area" ||
    /(?:\/messages\b|\/profile\b|\/notifications\b|\/chat\b|\/inbox\b|\/account\b|member area|my profile|messages|notifications|chat|user_id|session)/.test(text)
  ) {
    return {
      finalPageDetected: true,
      offerConfidence: 75,
      noOfferReason: "",
      reason: "reached_offer_app_or_member_area",
    };
  }

  if (fields.email) {
    offerConfidence += 35;
    reasons.push("email field");
  }

  if (fields.username) {
    offerConfidence += 25;
    reasons.push("username field");
  }

  if (fields.phone) {
    offerConfidence += 30;
    reasons.push("phone field");
  }

  if (fields.password) {
    offerConfidence += 20;
    reasons.push("password field");
  }

  if (fields.firstName && fields.lastName) {
    offerConfidence += 30;
    reasons.push("first and last name fields");
  }

  if (fields.dateOfBirth) {
    offerConfidence += 20;
    reasons.push("date of birth field");
  }

  if (fields.zip) {
    offerConfidence += 15;
    reasons.push("zip/postcode field");
  }

  if (fields.requiredInputs >= 2) {
    offerConfidence += 15;
    reasons.push("required inputs");
  }

  if (fields.registrationForm) {
    offerConfidence += 30;
    reasons.push("registration form");
  }

  if (fields.visibleInputs >= 3 && (fields.email || fields.phone || fields.firstName || fields.username)) {
    offerConfidence += 15;
    reasons.push("multi-step form fields");
  }

  if (["Register Page", "Signup Page", "Lead Form"].includes(pageType)) {
    offerConfidence += 30;
    reasons.push(pageType);
  }

  if (/\b(register|registration|sign[ -]?up|signup|create account|continue registration|lead form|join now)\b/.test(text)) {
    offerConfidence += 25;
    reasons.push("registration text");
  }

  if (/\b(claim offer|claim bonus|view offer|open offer|activate|unlock|reveal)\b/.test(text)) {
    offerConfidence += 15;
    reasons.push("offer text");
  }

  const stableFinalDomain =
    !navigationError &&
    finalDomain !== initialDomain &&
    clickedSteps > 0 &&
    !isChromiumInternalErrorPage(url);

  if (stableFinalDomain && offerConfidence >= 45) {
    offerConfidence += 10;
    reasons.push("stable final domain");
  }

  const finalPageDetected = offerConfidence >= 60;
  const noOfferReason = getNoOfferReason({
    navigationError,
    clickedSteps,
    stableFinalDomain,
    fields,
    title,
    text,
    pageType,
    offerConfidence,
    challenge,
    inspection,
  });

  return {
    finalPageDetected,
    offerConfidence: Math.min(offerConfidence, 100),
    noOfferReason,
    reason: finalPageDetected
      ? `Final offer/form page detected: ${reasons.join(", ")}.`
      : navigationError || noOfferReason,
  };
}

function getNoOfferReason({
  navigationError,
  clickedSteps,
  stableFinalDomain,
  fields,
  title,
  text,
  pageType,
  offerConfidence,
  challenge,
  inspection,
}: {
  navigationError: string;
  clickedSteps: number;
  stableFinalDomain: boolean;
  fields: DetectedFields;
  title: string;
  text: string;
  pageType: PageType;
  offerConfidence: number;
  challenge: ChallengeDetection;
  inspection: ReturnType<typeof getDomInspection>;
}) {
  if (challenge.category) {
    return challenge.reason;
  }

  if (navigationError && classifyFailure(navigationError) === "navigation_timeout") {
    return "navigation_timeout_before_offer";
  }

  if (!title && fields.visibleInputs === 0 && offerConfidence === 0) {
    const trulyEmpty =
      inspection.bodyTextLength < 40 &&
      inspection.htmlLength < 1500 &&
      inspection.clickableCount === 0 &&
      inspection.scriptCount === 0;

    if (!trulyEmpty) {
      return "intermediate_no_offer_after_inspection";
    }

    return "blocked_or_empty_after_wait";
  }

  if (
    fields.visibleInputs === 0 &&
    offerConfidence === 0 &&
    (inspection.buttonCount > 0 ||
      inspection.clickableCount > 1 ||
      inspection.scriptRedirectHintCount > 0 ||
      inspection.metaRefreshHintCount > 0 ||
      inspection.scriptCount >= 5)
  ) {
    return "intermediate_no_offer_after_inspection";
  }

  if (clickedSteps > 0 && fields.visibleInputs === 0) {
    return "cta_followed_no_offer";
  }

  if (stableFinalDomain && fields.visibleInputs === 0) {
    return "redirect_chain_ended_no_form";
  }

  if (pageType === "Landing Page" && fields.visibleInputs === 0) {
    return "reached_landing_no_form";
  }

  if (!/\b(continue|next|start|get started|claim|open|view offer|proceed|go|visit|access|unlock|reveal|activate|join|verify|enter)\b/i.test(text)) {
    return "no_cta_found";
  }

  return "reached_landing_no_form";
}

function createFingerprint({
  title,
  finalDomain,
  ctaText,
  ctaDestination,
}: {
  title: string;
  finalDomain: string;
  ctaText: string;
  ctaDestination: string;
}) {
  const source = `${title}|${finalDomain}|${ctaText}|${ctaDestination}`;
  let hash = 0;

  for (let index = 0; index < source.length; index += 1) {
    hash = (hash << 5) - hash + source.charCodeAt(index);
    hash |= 0;
  }

  return Math.abs(hash).toString(16);
}

function getStability(attempts: BrowserAttempt[]): Stability {
  if (!attempts.length) {
    return "Unstable";
  }

  if (attempts.length <= 1) {
    return "Stable";
  }

  const finalDomains = new Set(attempts.map((attempt) => attempt.finalDomain));
  const offerDomains = new Set(
    attempts.map((attempt) => attempt.path[2]?.domain || ""),
  );
  const fingerprints = new Set(attempts.map((attempt) => attempt.fingerprint));
  const uniqueSignals = finalDomains.size + offerDomains.size + fingerprints.size;

  if (uniqueSignals === 3) {
    return "Stable";
  }

  if (finalDomains.size <= 2 && fingerprints.size <= 2) {
    return "Partially Stable";
  }

  return "Unstable";
}

function getOfferEndpoint(path: OfferPathStep[], fallbackUrl: string): OfferEndpoint {
  const terminalStep =
    [...path]
      .reverse()
      .find((step) =>
        [
          "Offer Page",
          "Register Page",
          "Signup Page",
          "Lead Form",
          "Checkout Page",
          "Download Page",
          "Login Page",
        ].includes(step.pageType),
      ) ?? path[path.length - 1];
  const finalOfferUrl = terminalStep?.url ?? fallbackUrl;

  return {
    finalOfferUrl,
    finalDomain: terminalStep?.domain ?? new URL(finalOfferUrl).hostname,
    offerType: terminalStep?.pageType ?? "Unknown",
    pathDepth: Math.max(path.length - 1, 0),
  };
}

function getMainOfferConfidence(
  path: OfferPathStep[],
  stability: Stability,
): BrowserResult["mainOfferConfidence"] {
  const endpoint = getOfferEndpoint(path, path[0]?.url ?? "https://example.com");
  const hasEndpoint = [
    "Offer Page",
    "Register Page",
    "Signup Page",
    "Lead Form",
    "Checkout Page",
    "Download Page",
    "Login Page",
  ].includes(endpoint.offerType);

  if (hasEndpoint && path.length >= 3 && stability === "Stable") {
    return "High";
  }

  if (hasEndpoint || path.length >= 3) {
    return "Medium";
  }

  return "Low";
}

function getRegisterDetectionScore(path: OfferPathStep[]): BrowserResult["registerDetectionScore"] {
  const terminalStep = path[path.length - 1];

  if (
    terminalStep &&
    ["Register Page", "Signup Page"].includes(terminalStep.pageType) &&
    path.length > 2
  ) {
    return "High";
  }

  if (
    path.some((step) =>
      ["Register Page", "Signup Page", "Lead Form"].includes(step.pageType),
    )
  ) {
    return "Medium";
  }

  return "Low";
}

function getDiscoveredOfferConfidence(attempt: BrowserAttempt): DiscoveredOffer["confidence"] {
  const terminalStep = attempt.path[attempt.path.length - 1];
  const hasCtaChain = attempt.path.some((step) => step.step.startsWith("CTA "));

  if (
    terminalStep &&
    attempt.offerEndpoint.pathDepth > 2 &&
    ["Register Page", "Signup Page"].includes(terminalStep.pageType)
  ) {
    return "High";
  }

  if (attempt.offerEndpoint.pathDepth > 1 && hasCtaChain) {
    return "Medium";
  }

  return "Low";
}

function dedupeCtaCandidates(candidates: CtaCandidate[]) {
  const seen = new Set<string>();

  return candidates.filter((candidate) => {
    const key = `${candidate.label}:${candidate.url}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function getDiscoveredOffers({
  attempts,
  country,
  proxyUsedMasked,
}: {
  attempts: BrowserAttempt[];
  country: string;
  proxyUsedMasked: string;
}) {
  const offers = attempts
    .filter((attempt) =>
      attempt.finalPageDetected &&
      attempt.offerEndpoint.finalOfferUrl &&
      attempt.path.length > 1 &&
      attempt.resultStatus !== "failed" &&
      attempt.offerEndpoint.finalOfferUrl !== attempt.path[0]?.url
    )
    .map((attempt) => ({
      offerUrl: attempt.offerEndpoint.finalOfferUrl,
      offerDomain: attempt.offerEndpoint.finalDomain,
      country,
      proxyUsed: proxyUsedMasked || "None",
      pathDepth: attempt.offerEndpoint.pathDepth,
      confidence: getDiscoveredOfferConfidence(attempt),
      stopReason: attempt.stopReason,
      ctaLabel: attempt.mainCtaText || attempt.path[2]?.step.replace(/^CTA \d+: /, "") || "None",
      attempt: attempt.attempt,
      duplicate: false,
    }))
    .sort((first, second) => confidenceWeight(second.confidence) - confidenceWeight(first.confidence));
  const seen = new Set<string>();

  return offers.map((offer) => {
    const duplicate = seen.has(offer.offerUrl);
    seen.add(offer.offerUrl);
    return { ...offer, duplicate };
  });
}

function buildOfferIntelligence(results: GeoResult[], totalGeos: number) {
  const normalizedOffers = results.flatMap((result) =>
    (result.browserResult?.discoveredOffers ?? []).map((offer) =>
      normalizeOffer(
        offer,
        result.browserResult?.registerDetectionScore ?? "Low",
      ),
    ),
  );
  const groupedOffers = normalizedOffers.reduce<Record<string, NormalizedOffer[]>>(
    (groups, offer) => {
      groups[offer.clusterKey] = [...(groups[offer.clusterKey] ?? []), offer];
      return groups;
    },
    {},
  );
  const offerClusters = Object.entries(groupedOffers)
    .map(([clusterKey, offers]) => createOfferCluster(clusterKey, offers, totalGeos))
    .sort(
      (first, second) =>
        second.score - first.score ||
        second.totalGeos - first.totalGeos ||
        first.offerName.localeCompare(second.offerName),
    )
    .map((cluster, index) => ({ ...cluster, rank: index + 1 }));
  const geoMatrix = results.map<GeoMatrixRow>((result) => ({
    country: result.country,
    offers: offerClusters
      .map((cluster) => ({
        clusterId: cluster.id,
        offerDomain: cluster.offerName,
        occurrences: cluster.offers.filter((offer) => offer.country === result.country)
          .length,
      }))
      .filter((offer) => offer.occurrences > 0),
  }));

  return { normalizedOffers, offerClusters, geoMatrix };
}

function normalizeOffer(
  offer: DiscoveredOffer,
  registerDetectionScore: "High" | "Medium" | "Low",
): NormalizedOffer {
  const url = new URL(offer.offerUrl);
  const trackingParamPattern = /^(utm(?:_.+)?|clickid|click_id|aff_id|affid|pid)$/i;

  Array.from(url.searchParams.keys()).forEach((key) => {
    if (trackingParamPattern.test(key)) {
      url.searchParams.delete(key);
    }
  });
  url.hash = "";
  const baseDomain = url.hostname.toLowerCase().replace(/^www\./, "");
  const pathSignature = normalizePathSignature(url.pathname);
  const normalizedUrl = `${url.protocol}//${baseDomain}${pathSignature}${url.search}`;

  return {
    ...offer,
    normalizedUrl,
    baseDomain,
    pathSignature,
    clusterKey: `${baseDomain}${pathSignature}`,
    registerDetectionScore,
  };
}

function normalizePathSignature(pathname: string) {
  const normalized = pathname
    .replace(/\/{2,}/g, "/")
    .replace(/\/$/, "")
    .toLowerCase();

  return normalized || "/";
}

function createOfferCluster(
  clusterKey: string,
  offers: NormalizedOffer[],
  totalGeos: number,
): OfferCluster {
  const countries = Array.from(new Set(offers.map((offer) => offer.country))).sort();
  const geoCoverageValue = Math.round((countries.length / Math.max(totalGeos, 1)) * 100);
  const registerDetectionValue = Math.max(
    ...offers.map((offer) => getRegisterValue(offer.registerDetectionScore)),
    0,
  );
  const deepestPath = Math.max(...offers.map((offer) => offer.pathDepth), 0);
  const pathDepthValue = Math.min(Math.round((deepestPath / maxCtaDepth) * 100), 100);
  const ctaStrengthValue = Math.max(
    ...offers.map((offer) => getCtaStrengthValue(offer.ctaLabel)),
    0,
  );
  const scoreBreakdown: OfferScoreBreakdown = {
    geoCoverage: {
      value: geoCoverageValue,
      weight: 40,
      points: roundScore(geoCoverageValue * 0.4),
      reason: `${countries.length} of ${Math.max(totalGeos, 1)} GEOs`,
    },
    registerDetection: {
      value: registerDetectionValue,
      weight: 30,
      points: roundScore(registerDetectionValue * 0.3),
      reason: registerDetectionValue >= 90 ? "Register or signup endpoint found" : "No strong register endpoint",
    },
    pathDepth: {
      value: pathDepthValue,
      weight: 20,
      points: roundScore(pathDepthValue * 0.2),
      reason: `Deepest safe path: ${deepestPath}`,
    },
    ctaStrength: {
      value: ctaStrengthValue,
      weight: 10,
      points: roundScore(ctaStrengthValue * 0.1),
      reason: `Best CTA: ${getBestCtaLabel(offers)}`,
    },
  };
  const score = roundScore(
    scoreBreakdown.geoCoverage.points +
      scoreBreakdown.registerDetection.points +
      scoreBreakdown.pathDepth.points +
      scoreBreakdown.ctaStrength.points,
  );
  const bestOffer = [...offers].sort(
    (first, second) =>
      getRegisterValue(second.registerDetectionScore) -
        getRegisterValue(first.registerDetectionScore) ||
      second.pathDepth - first.pathDepth ||
      getCtaStrengthValue(second.ctaLabel) - getCtaStrengthValue(first.ctaLabel),
  )[0];

  return {
    id: createStableClusterId(clusterKey),
    offerName: offers[0]?.baseDomain ?? "Unknown",
    baseDomain: offers[0]?.baseDomain ?? "",
    pathSignature: offers[0]?.pathSignature ?? "/",
    countries,
    totalGeos: countries.length,
    timesFound: offers.length,
    bestTrackingUrl: bestOffer?.offerUrl ?? "",
    score,
    rank: 0,
    confidencePercentage: score,
    scoreBreakdown,
    reasons: [
      scoreBreakdown.geoCoverage.reason,
      scoreBreakdown.registerDetection.reason,
      scoreBreakdown.pathDepth.reason,
      scoreBreakdown.ctaStrength.reason,
    ],
    offers,
  };
}

function getRegisterValue(score: "High" | "Medium" | "Low") {
  return score === "High" ? 100 : score === "Medium" ? 70 : 35;
}

function getCtaStrengthValue(label: string) {
  const normalized = label.trim().toLowerCase();

  if (/register|sign up|signup|create account|claim|open offer/.test(normalized)) {
    return 100;
  }

  if (/get started|continue|proceed|join|start|next/.test(normalized)) {
    return 75;
  }

  return normalized && normalized !== "none" ? 45 : 20;
}

function getBestCtaLabel(offers: NormalizedOffer[]) {
  return [...offers].sort(
    (first, second) =>
      getCtaStrengthValue(second.ctaLabel) - getCtaStrengthValue(first.ctaLabel),
  )[0]?.ctaLabel ?? "None";
}

function roundScore(value: number) {
  return Math.round(value * 10) / 10;
}

function createStableClusterId(value: string) {
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return `offer-${hash.toString(36)}`;
}

function wait(durationMs: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}

function createEmptyBrowserResult(
  initialUrl: string,
  debug: BrowserDebug,
  errorMessage: string,
): BrowserResult {
  return {
    attempts: [],
    stability: "Unstable",
    stabilityScore: 0,
    finalRenderedUrl: initialUrl,
    finalDomain: new URL(initialUrl).hostname,
    mainOfferConfidence: "Low",
    registerDetectionScore: "Low",
    offerEndpoint: getOfferEndpoint([], initialUrl),
    mainOfferPath: [],
    ctaCandidates: [],
    discoveredOffers: [],
    fingerprint: "",
    debug,
    error: errorMessage,
  };
}

function createFailedBrowserAttempt({
  attemptNumber,
  initialUrl,
  lastUrlReached,
  error,
  journeyTimeline = [],
}: {
  attemptNumber: number;
  initialUrl: string;
  lastUrlReached: string;
  error: string;
  journeyTimeline?: JourneyTimelineEvent[];
}): BrowserAttempt {
  const safeLastUrlReached = isChromiumInternalErrorPage(lastUrlReached) ? "" : lastUrlReached;
  const finalUrl = safeLastUrlReached || initialUrl;
  const finalDomain = new URL(finalUrl).hostname;
  const offerEndpoint = getOfferEndpoint([], finalUrl);
  const failureCategory = classifyFailure(error);
  const reason = getCleanFailureReason(failureCategory, error);

  return {
    attempt: attemptNumber,
    resultStatus: safeLastUrlReached && safeLastUrlReached !== initialUrl ? "partial" : "failed",
    error: reason,
    lastUrlReached: finalUrl,
    finalRenderedUrl: finalUrl,
    finalDomain,
    offerEndpoint,
    pageTitle: "",
    mainCtaText: "",
    mainCtaDestination: "",
    fingerprint: "",
    pageType: "Unknown",
    path: [],
    ctaCandidates: [],
    status: 0,
    redirectCount: initialUrl === finalUrl ? 0 : 1,
    stopReason: reason,
    detectedFields: {
      email: false,
      username: false,
      phone: false,
      password: false,
      firstName: false,
      lastName: false,
      dateOfBirth: false,
      zip: false,
      requiredInputs: 0,
      visibleInputs: 0,
      registrationForm: false,
    },
    finalPageDetected: false,
    clickedSteps: 0,
    reason,
    noOfferReason: "",
    offerConfidence: 0,
    journeyCompleted: false,
    failureCategory,
    journeyTimeline: dedupeJourneyTimeline([
      ...journeyTimeline,
      {
        event: failureCategory === "navigation_timeout" || failureCategory === "proxy_timeout" ? "timeout" : "failed_reason",
        detail: reason,
      },
    ]),
    pageDiagnostics: undefined,
    journeyStopCategory:
      failureCategory === "navigation_timeout" || failureCategory === "proxy_timeout"
        ? "timeout"
        : isHardBlockCategory(failureCategory)
          ? "blocked"
          : "navigation_failed",
  };
}

function normalizePageUrl(value: string, fallbackUrl: string) {
  return value && value !== "about:blank" ? value : fallbackUrl;
}

function isChromiumInternalErrorPage(value: string) {
  return value.toLowerCase().startsWith("chrome-error://");
}

function isInternalOrInvalidBrowserPageUrl(value: string) {
  const normalized = value.trim().toLowerCase();

  if (!normalized) {
    return true;
  }

  if (
    normalized === "about:blank" ||
    normalized === "null" ||
    normalized === "null/" ||
    normalized.startsWith("chrome-error://") ||
    normalized.startsWith("chrome://")
  ) {
    return true;
  }

  try {
    const parsedUrl = new URL(normalized);
    return (
      parsedUrl.protocol === "chrome-error:" ||
      parsedUrl.protocol === "chrome:" ||
      parsedUrl.hostname === "chromewebdata"
    );
  } catch {
    return true;
  }
}

function isInternalEmptyNavigation({
  url,
  metadata,
}: {
  url: string;
  metadata: Awaited<ReturnType<typeof getRenderedPageMetadata>>;
}) {
  return (
    isInternalOrInvalidBrowserPageUrl(url) ||
    (
      metadata.htmlLength <= 50 &&
      metadata.visibleTextLength === 0 &&
      metadata.visibleInputs + metadata.iframeInputFields === 0 &&
      metadata.clickableCount === 0
    )
  );
}

function getLastRealJourneyUrl(events: JourneyTimelineEvent[], fallbackUrl: string) {
  for (const event of [...events].reverse()) {
    if (event.url && !isInternalOrInvalidBrowserPageUrl(event.url)) {
      return event.url;
    }
  }

  return isInternalOrInvalidBrowserPageUrl(fallbackUrl) ? "" : sanitizeJourneyUrl(fallbackUrl);
}

function normalizeDetectedProxyCountryCode(value: string) {
  const countryCode = value.trim().toUpperCase();
  return countryCode === "GB" ? "UK" : countryCode;
}

function getBrowserErrorMessage(error: unknown) {
  if (error instanceof Error) {
    const message = sanitizeBrowserErrorMessage(error.message);

    if (
      message.includes("Executable doesn't exist") ||
      message.includes("browserType.launch")
    ) {
      return "Playwright Chromium is not installed. Run: npx playwright install chromium";
    }

    if (message.toLowerCase().includes("timeout")) {
      return "Browser render timed out.";
    }

    return message;
  }

  return "Browser render failed.";
}

function classifyFailure(message: string): FailureCategory {
  const normalized = message.toLowerCase();

  if (/campaign_disabled|disabled campaign|campaign disabled/.test(normalized)) {
    return "campaign_disabled";
  }

  if (/captcha_detected|\bcaptcha\b|recaptcha|hcaptcha|turnstile/.test(normalized)) {
    return "captcha_detected";
  }

  if (/bot_challenge_detected|cloudflare|just a moment|checking your browser|bot detection|automated traffic|verify you are human|datadome|perimeterx|imperva|incapsula|akamai|kasada/.test(normalized)) {
    return "bot_challenge_detected";
  }

  if (/javascript_required|enable javascript|javascript is required|requires javascript|please enable js/.test(normalized)) {
    return "javascript_required";
  }

  if (/access_denied|access denied|forbidden|403|request blocked|you have been blocked/.test(normalized)) {
    return "access_denied";
  }

  if (/empty_script_page|scripts_only_empty_page/.test(normalized)) {
    return "empty_script_page";
  }

  if (/context_closed_during_navigation|target page, context or browser has been closed|context.*closed.*navigation|browser.*closed.*navigation/.test(normalized)) {
    return "context_closed_during_navigation";
  }

  if (/navigation_context_recovery_failed|execution context was destroyed|cannot find context|inspect_retry_after_navigation|context_recovery_failed/.test(normalized)) {
    return "navigation_context_recovery_failed";
  }

  if (/auth|407|credentials|username|password/.test(normalized)) {
    return "proxy_auth_failed";
  }

  if (/err_proxy_connection_failed|proxy connection|connection refused|econnrefused|socket hang up|tunnel/.test(normalized)) {
    return "proxy_connection_failed";
  }

  if (/proxy.*timed out|proxy.*timeout|err_timed_out|timeout.*proxy/.test(normalized)) {
    return "proxy_timeout";
  }

  if (/dns|enotfound|err_name_not_resolved|getaddrinfo/.test(normalized)) {
    return normalized.includes("proxy") ? "proxy_dns_failed" : "target_blocked";
  }

  if (/socks|protocol|unsupported|wrong version/.test(normalized)) {
    return "proxy_protocol_failed";
  }

  if (/chromium is not installed|browser launch|browser render failed|executable/.test(normalized)) {
    return "browser_launch_failed";
  }

  if (/navigation_timeout_before_offer|browser render timed out|browser attempt timed out|navigation.*timed out|page\.goto.*timeout|timed out|timeout/.test(normalized)) {
    return "navigation_timeout";
  }

  if (/internal_empty_after_navigation|blocked_or_empty_after_wait|blocked_or_empty_page|blocked|err_tunnel_connection_failed/.test(normalized)) {
    return "target_blocked";
  }

  if (/verified_dead_end|continuation_not_found_unverified|continuation_needed|cta_followed_no_offer|cta_execution_failed|cta_step_limit_reached|intermediate_no_offer_after_inspection|reached_landing_no_form|no_cta_found|cta_clicked_no_form|redirect_chain_ended_no_form|no final offer|no offer|no safe cta|no final offer\/form signal/.test(normalized)) {
    return "no_offer_detected";
  }

  return "unknown_failed";
}

function getCleanFailureReason(category: FailureCategory | "", message = "") {
  if (category === "proxy_auth_failed") {
    return "Proxy authentication failed.";
  }

  if (category === "proxy_connection_failed") {
    return "A proxy could not connect. Check the proxy and try again.";
  }

  if (category === "proxy_timeout") {
    return "The proxy timed out.";
  }

  if (category === "proxy_dns_failed") {
    return "Proxy DNS lookup failed.";
  }

  if (category === "proxy_protocol_failed") {
    return "Proxy protocol failed. Try another proxy protocol.";
  }

  if (category === "browser_launch_failed") {
    return "Browser launch failed.";
  }

  if (category === "navigation_timeout") {
    return "Navigation timed out.";
  }

  if (category === "target_blocked") {
    return "Target page blocked the scan.";
  }

  if (category === "bot_challenge_detected") {
    return "A browser challenge blocked the scan.";
  }

  if (category === "captcha_detected") {
    return "A CAPTCHA blocked the scan.";
  }

  if (category === "access_denied") {
    return "Access was denied by the target page.";
  }

  if (category === "javascript_required") {
    return "The target page requires JavaScript verification.";
  }

  if (category === "empty_script_page") {
    return "The target page loaded an empty script-only response.";
  }

  if (category === "campaign_disabled") {
    return "Campaign disabled.";
  }

  if (category === "no_offer_detected") {
    return "No final offer found.";
  }

  if (category === "context_closed_during_navigation") {
    return "Browser context closed during final navigation.";
  }

  if (category === "navigation_context_recovery_failed") {
    return "Navigation context changed before inspection could recover.";
  }

  return message ? sanitizeBrowserErrorMessage(message) || "Scan failed." : "Scan failed.";
}

function isCampaignDisabledPage({
  url,
  title,
  text,
}: {
  url: string;
  title: string;
  text: string;
}) {
  let disabledPath = false;

  try {
    disabledPath = /(?:^|\/)disabled(?:\.html?)?\/?$/i.test(new URL(url).pathname);
  } catch {
    disabledPath = false;
  }

  return (
    disabledPath ||
    /^disabled$/i.test(title.trim()) ||
    /\b(?:disabled campaign|campaign disabled)\b/i.test(`${title} ${text}`)
  );
}

function isProtocolRetryableFailure(category: FailureCategory | "") {
  return (
    category === "proxy_auth_failed" ||
    category === "proxy_connection_failed" ||
    category === "proxy_timeout" ||
    category === "proxy_protocol_failed" ||
    category === "proxy_dns_failed" ||
    category === "navigation_timeout"
  );
}

function getDominantFailureCategory(
  attempts: BrowserAttempt[],
  fallbackMessage = "",
): FailureCategory | undefined {
  const failedAttempt = attempts.find((attempt) => attempt.failureCategory);

  if (failedAttempt?.failureCategory) {
    return failedAttempt.failureCategory;
  }

  if (fallbackMessage) {
    return classifyFailure(fallbackMessage);
  }

  if (attempts.length && attempts.every((attempt) => !attempt.finalPageDetected)) {
    return "no_offer_detected";
  }

  return undefined;
}

function dedupeJourneyTimeline(events: JourneyTimelineEvent[]) {
  const seen = new Set<string>();

  return events.filter((event) => {
    const key = `${event.event}:${event.url || ""}:${event.detail || ""}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function sanitizeBrowserErrorMessage(message: string) {
  return message
    .replace(/\u001b\[[0-9;]*m/g, "")
    .split(/\nCall log:/i)[0]
    .replace(/\/\/([^:\s/@]+):([^@\s/]+)@/g, "//****:****@")
    .trim()
    .slice(0, 240);
}

function normalizeConfidence(value: string): CtaCandidate["confidence"] {
  if (value === "High" || value === "Medium" || value === "Low") {
    return value;
  }

  return "Low";
}

function getProxyForRun({
  country,
  proxyMode,
  manualProxy,
  countryProxyVault,
  missingProxyBehavior,
}: {
  country: string;
  proxyMode: ProxyMode;
  manualProxy: ParsedProxy | null;
  countryProxyVault: CountryProxyVault;
  missingProxyBehavior: MissingProxyBehavior;
}) {
  if (proxyMode === "disabled") {
    return {
      status: "Disabled" as ProxyRunStatus,
      connectionUrl: "",
      masked: "",
      parsed: null,
    };
  }

  if (proxyMode === "manual") {
    return manualProxy
      ? {
          status: "Used" as ProxyRunStatus,
          connectionUrl: manualProxy.connectionUrl,
          masked: manualProxy.masked,
          parsed: manualProxy,
        }
      : {
          status: "Missing" as ProxyRunStatus,
          connectionUrl: "",
          masked: "",
          parsed: null,
        };
  }

  if (proxyMode === "vault") {
    const vaultProxy = countryProxyVault[country];

    if (vaultProxy) {
      return {
        status: "Used" as ProxyRunStatus,
        connectionUrl: vaultProxy.connectionUrl,
        masked: vaultProxy.masked,
        parsed: vaultProxy,
      };
    }

    if (missingProxyBehavior === "direct") {
      return {
        status: "Disabled" as ProxyRunStatus,
        connectionUrl: "",
        masked: "",
        parsed: null,
      };
    }

    return {
      status: "Missing" as ProxyRunStatus,
      connectionUrl: "",
      masked: "",
      parsed: null,
    };
  }

  const configuredProxy = getProxyForCountry(country);

  if (!configuredProxy) {
    return {
      status: "Missing" as ProxyRunStatus,
      connectionUrl: "",
      masked: "",
      parsed: null,
    };
  }

  const connectionUrl = buildProxyUrl(configuredProxy);
  const parsedProxy = parseProxyInput(connectionUrl);

  return {
    status: "Used" as ProxyRunStatus,
    connectionUrl,
    masked: maskProxyUrl(connectionUrl),
    parsed: parsedProxy,
  };
}

async function fetchWithTimeout(url: string, proxyUrl = ""): Promise<FetchResponse> {
  if (proxyUrl) {
    return fetchWithNodeRequest(url, proxyUrl);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    return await fetch(url, {
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "User-Agent": "SmartlinkAnalyzer/1.0",
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

function fetchWithNodeRequest(url: string, proxyUrl: string): Promise<FetchResponse> {
  return new Promise((resolve, reject) => {
    const targetUrl = new URL(url);
    const transport = targetUrl.protocol === "https:" ? https : http;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
    const chunks: Buffer[] = [];
    let receivedBytes = 0;

    const request = transport.request(
      targetUrl,
      {
        method: "GET",
        agent: new ProxyAgent({ getProxyForUrl: () => proxyUrl }),
        signal: controller.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "User-Agent": "SmartlinkAnalyzer/1.0",
        },
      },
      (response) => {
        response.on("data", (chunk: Buffer) => {
          if (receivedBytes >= htmlReadLimitBytes) {
            return;
          }

          const remainingBytes = htmlReadLimitBytes - receivedBytes;
          const nextChunk =
            chunk.byteLength > remainingBytes ? chunk.subarray(0, remainingBytes) : chunk;
          chunks.push(nextChunk);
          receivedBytes += nextChunk.byteLength;
        });

        response.on("end", () => {
          clearTimeout(timeout);
          const headers = new Headers();

          Object.entries(response.headers).forEach(([key, value]) => {
            if (Array.isArray(value)) {
              headers.set(key, value.join(", "));
            } else if (typeof value === "string") {
              headers.set(key, value);
            }
          });

          const body = Buffer.concat(chunks, receivedBytes).toString("utf8");
          resolve({
            status: response.statusCode ?? 0,
            headers,
            text: async () => body,
          });
        });
      },
    );

    controller.signal.addEventListener("abort", () => {
      request.destroy(new DOMException("Request timed out.", "AbortError"));
    });

    request.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    request.end();
  });
}

async function inspectFinalLanding(
  finalUrl: string,
  proxyUrl = "",
): Promise<LandingInspection> {
  const finalDomain = new URL(finalUrl).hostname;
  const emptyInspection: LandingInspection = {
    summary: {
      finalLandingUrl: finalUrl,
      finalDomain,
      totalLinksFound: 0,
      offerCandidatesFound: 0,
      formsFound: 0,
      metaRefreshFound: false,
    },
    candidates: [],
  };

  try {
    const response = await fetchWithTimeout(finalUrl, proxyUrl);
    const contentType = response.headers.get("content-type") || "";

    if (contentType && !contentType.toLowerCase().includes("text/html")) {
      return {
        ...emptyInspection,
        error: "Final page is not HTML.",
      };
    }

    const html = await readLimitedText(response);
    const links = extractLandingLinks(html, finalUrl);
    const candidates = getOfferCandidates(links, finalDomain);
    const formsFound = links.filter((link) => link.source === "form").length;
    const metaRefreshFound = links.some((link) => link.source === "meta refresh");

    return {
      summary: {
        finalLandingUrl: finalUrl,
        finalDomain,
        totalLinksFound: links.length,
        offerCandidatesFound: candidates.length,
        formsFound,
        metaRefreshFound,
      },
      candidates,
    };
  } catch (error) {
    return {
      ...emptyInspection,
      error: getFetchErrorMessage(error),
    };
  }
}

async function readLimitedText(response: FetchResponse | Response) {
  if (!("body" in response)) {
    return response.text();
  }

  if (!response.body) {
    return response.text();
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;

  while (receivedBytes < htmlReadLimitBytes) {
    const { done, value } = await reader.read();

    if (done || !value) {
      break;
    }

    const remainingBytes = htmlReadLimitBytes - receivedBytes;
    const nextChunk =
      value.byteLength > remainingBytes ? value.slice(0, remainingBytes) : value;
    chunks.push(nextChunk);
    receivedBytes += nextChunk.byteLength;

    if (value.byteLength > remainingBytes) {
      break;
    }
  }

  reader.cancel().catch(() => undefined);
  return new TextDecoder().decode(concatChunks(chunks, receivedBytes));
}

function concatChunks(chunks: Uint8Array[], totalLength: number) {
  const output = new Uint8Array(totalLength);
  let offset = 0;

  chunks.forEach((chunk) => {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  });

  return output;
}

type ExtractedLink = {
  label: string;
  url: string;
  domain: string;
  source: "link" | "form" | "meta refresh" | "canonical";
};

function extractLandingLinks(html: string, baseUrl: string): ExtractedLink[] {
  const extractedLinks: ExtractedLink[] = [];

  for (const match of Array.from(
    html.matchAll(/<a\b[^>]*href=["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi),
  )) {
    addExtractedLink(extractedLinks, {
      rawUrl: match[1],
      label: stripHtml(match[2]) || "Link",
      source: "link",
      baseUrl,
    });
  }

  for (const match of Array.from(
    html.matchAll(/<form\b[^>]*action=["']?([^"'\s>]+)["']?[^>]*>/gi),
  )) {
    addExtractedLink(extractedLinks, {
      rawUrl: match[1],
      label: "Form action",
      source: "form",
      baseUrl,
    });
  }

  for (const match of Array.from(
    html.matchAll(
      /<link\b[^>]*rel=["'][^"']*canonical[^"']*["'][^>]*href=["']?([^"'\s>]+)["']?[^>]*>/gi,
    ),
  )) {
    addExtractedLink(extractedLinks, {
      rawUrl: match[1],
      label: "Canonical URL",
      source: "canonical",
      baseUrl,
    });
  }

  for (const match of Array.from(
    html.matchAll(
      /<meta\b[^>]*http-equiv=["']?refresh["']?[^>]*content=["']([^"']+)["'][^>]*>/gi,
    ),
  )) {
    const refreshUrl = match[1].match(/url\s*=\s*([^;]+)/i)?.[1]?.trim();

    if (refreshUrl) {
      addExtractedLink(extractedLinks, {
        rawUrl: refreshUrl,
        label: "Meta refresh",
        source: "meta refresh",
        baseUrl,
      });
    }
  }

  return dedupeLinks(extractedLinks);
}

function addExtractedLink(
  links: ExtractedLink[],
  {
    rawUrl,
    label,
    source,
    baseUrl,
  }: {
    rawUrl: string | undefined;
    label: string;
    source: ExtractedLink["source"];
    baseUrl: string;
  },
) {
  if (!rawUrl || rawUrl.startsWith("#") || rawUrl.startsWith("javascript:")) {
    return;
  }

  try {
    const url = new URL(decodeHtml(rawUrl), baseUrl);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return;
    }

    links.push({
      label: truncateText(decodeHtml(label), 80),
      url: url.toString(),
      domain: url.hostname,
      source,
    });
  } catch {
    // Ignore malformed landing page URLs.
  }
}

function dedupeLinks(links: ExtractedLink[]) {
  const seen = new Set<string>();

  return links.filter((link) => {
    const key = `${link.source}:${link.url}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function getOfferCandidates(
  links: ExtractedLink[],
  finalDomain: string,
): OfferCandidate[] {
  return links
    .map((link) => scoreOfferCandidate(link, finalDomain))
    .filter((candidate): candidate is OfferCandidate => Boolean(candidate))
    .sort((first, second) => confidenceWeight(second.confidence) - confidenceWeight(first.confidence))
    .slice(0, maxOfferCandidates);
}

function scoreOfferCandidate(link: ExtractedLink, finalDomain: string) {
  const url = link.url.toLowerCase();
  const label = link.label.toLowerCase();
  const reasons: string[] = [];
  let score = 0;

  if (offerKeywords.some((keyword) => url.includes(keyword))) {
    score += 2;
    reasons.push("offer or tracking keyword");
  }

  if (ctaWords.some((word) => label.includes(word))) {
    score += 2;
    reasons.push("CTA text");
  }

  if (hasTrackingParams(link.url)) {
    score += 2;
    reasons.push("tracking params");
  }

  if (link.domain !== finalDomain) {
    score += 1;
    reasons.push("external domain");
  }

  if (link.source === "form") {
    score += 2;
    reasons.push("form action");
  }

  if (link.source === "meta refresh") {
    score += 2;
    reasons.push("meta refresh");
  }

  if (score === 0) {
    return null;
  }

  return {
    label: link.label || link.source,
    url: link.url,
    domain: link.domain,
    confidence: score >= 5 ? "High" : score >= 3 ? "Medium" : "Low",
    reason: Array.from(new Set(reasons)).join(", "),
  } satisfies OfferCandidate;
}

function hasTrackingParams(value: string) {
  try {
    const url = new URL(value);
    const trackingParams = ["sub", "subid", "pid", "cid", "oid", "aff", "utm_campaign", "utm_source", "clickid"];

    return Array.from(url.searchParams.keys()).some((key) =>
      trackingParams.some((param) => key.toLowerCase().includes(param)),
    );
  } catch {
    return false;
  }
}

function stripHtml(value: string) {
  return decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
}

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function truncateText(value: string, maxLength: number) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}...` : value;
}

function confidenceWeight(confidence: OfferCandidate["confidence"]) {
  if (confidence === "High") return 3;
  if (confidence === "Medium") return 2;
  return 1;
}

function parseProxyInput(value: string): ParsedProxy | null {
  const normalizedValue = value.trim();
  const hasExplicitProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(normalizedValue);
  const urlValue = hasExplicitProtocol
    ? normalizedValue
    : `http://${normalizedValue}`;

  try {
    const url = new URL(urlValue);

    if (!["http:", "https:", "socks5:"].includes(url.protocol)) {
      return parseDelimitedProxy(normalizedValue);
    }

    if (!url.hostname || !url.port) {
      return null;
    }

    const explicitProtocol = url.protocol.replace(":", "");
    const protocolCandidates = hasExplicitProtocol
      ? [explicitProtocol]
      : getProxyProtocolCandidatesForHost(url.hostname);
    const protocol = protocolCandidates[0] ?? explicitProtocol;
    const connectionUrl = buildProxyConnectionUrl({
      protocol,
      host: url.hostname,
      port: Number(url.port),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
    });

    return {
      connectionUrl,
      masked: maskProxyUrl(connectionUrl),
      hostname: url.hostname,
      protocol,
      protocolCandidates,
      host: url.hostname,
      port: Number(url.port),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
    };
  } catch {
    return parseDelimitedProxy(normalizedValue);
  }
}

function parseDelimitedProxy(value: string): ParsedProxy | null {
  const parts = value.split(":");

  if (parts.length === 2) {
    const [host, port] = parts;

    if (!isValidProxyHostPort(host, port)) {
      return null;
    }

    return createParsedProxy({
      protocol: getProxyProtocolCandidatesForHost(host)[0],
      protocolCandidates: getProxyProtocolCandidatesForHost(host),
      host,
      port: Number(port),
      username: "",
      password: "",
    });
  }

  if (parts.length !== 4) {
    return null;
  }

  const [first, second, third, fourth] = parts;

  if (isValidProxyHostPort(first, second) && third && fourth) {
    return createParsedProxy({
      protocol: getProxyProtocolCandidatesForHost(first)[0],
      protocolCandidates: getProxyProtocolCandidatesForHost(first),
      host: first,
      port: Number(second),
      username: third,
      password: fourth,
    });
  }

  if (first && second && isValidProxyHostPort(third, fourth)) {
    return createParsedProxy({
      protocol: getProxyProtocolCandidatesForHost(third)[0],
      protocolCandidates: getProxyProtocolCandidatesForHost(third),
      host: third,
      port: Number(fourth),
      username: first,
      password: second,
    });
  }

  return null;
}

function isValidProxyHostPort(host: string, port: string) {
  const numericPort = Number(port);

  return Boolean(
    host &&
      Number.isInteger(numericPort) &&
      numericPort > 0 &&
      numericPort <= 65535,
  );
}

function createParsedProxy({
  protocol,
  protocolCandidates,
  host,
  port,
  username,
  password,
}: {
  protocol: string;
  protocolCandidates?: string[];
  host: string;
  port: number;
  username: string;
  password: string;
}): ParsedProxy {
  const connectionUrl = buildProxyConnectionUrl({
    protocol,
    host,
    port,
    username,
    password,
  });

  return {
    connectionUrl,
    masked: maskProxyUrl(connectionUrl),
    hostname: host,
    protocol,
    protocolCandidates: protocolCandidates?.length ? protocolCandidates : [protocol],
    host,
    port,
    username,
    password,
  };
}

function getProxyProtocolCandidatesForHost(host: string) {
  if (isDataImpulseHost(host)) {
    return ["socks5", "http", "https"];
  }

  return ["socks5", "http", "https"];
}

function isDataImpulseHost(host: string) {
  return host.toLowerCase().includes("dataimpulse.com");
}

function buildProxyConnectionUrl({
  protocol,
  host,
  port,
  username,
  password,
}: {
  protocol: string;
  host: string;
  port: number;
  username: string;
  password: string;
}) {
  const auth =
    username || password
      ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`
      : "";
  return `${protocol}://${auth}${host}:${port}`;
}

function buildProxyUrl(proxy: {
  protocol: string;
  host: string;
  port: number;
  username: string;
  password: string;
}) {
  return `${proxy.protocol}://${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password)}@${proxy.host}:${proxy.port}`;
}

function maskProxyUrl(value: string) {
  try {
    const url = new URL(value);
    const username = url.username ? decodeURIComponent(url.username) : "user";
    const auth = url.username || url.password ? `${username}:****@` : "";
    return `${url.protocol}//${auth}${url.hostname}:${url.port}`;
  } catch {
    return "Proxy configured";
  }
}

function getCountryVerdict(
  status: number,
  redirectCount: number,
  landingInspection: LandingInspection,
) {
  if (status >= 400 || landingInspection.error) {
    return "Needs review";
  }

  if (landingInspection.candidates.length > 0) {
    return "Offer found";
  }

  if (redirectCount >= 5) {
    return "Long chain";
  }

  if (status >= 200 && status < 400) {
    return "Healthy";
  }

  return "Needs review";
}

function getFetchErrorMessage(error: unknown) {
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return "Request timed out.";
    }

    const originalMessage = error.message;
    const message = originalMessage.toLowerCase();

    if (
      message.includes("enotfound") ||
      message.includes("dns") ||
      message.includes("getaddrinfo") ||
      message.includes("fetch failed")
    ) {
      return "Domain could not be reached.";
    }

    if (message.includes("timeout") || message.includes("timed out")) {
      return "Request timed out.";
    }

    return originalMessage || "Unable to fetch the smartlink URL.";
  }

  return "Unable to fetch the smartlink URL.";
}

async function getUrlSafetyError(url: URL) {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "Only HTTP and HTTPS URLs are allowed.";
  }

  const hostname = normalizeHostname(url.hostname);

  if (isBlockedHostname(hostname)) {
    return "Localhost and private network URLs are blocked.";
  }

  if (isIP(hostname)) {
    return isBlockedIp(hostname)
      ? "Localhost and private network URLs are blocked."
      : "";
  }

  try {
    const addresses = await withTimeout(
      lookup(hostname, { all: true }),
      requestTimeoutMs,
      "URL hostname lookup timed out.",
    );
    const hasBlockedAddress = addresses.some(({ address }) =>
      isBlockedIp(normalizeHostname(address)),
    );

    return hasBlockedAddress
      ? "URLs resolving to localhost or private network addresses are blocked."
      : "";
  } catch {
    return "";
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
  options?: {
    graceMs?: number;
    shouldUseGrace?: () => boolean;
    onGrace?: () => void;
  },
): Promise<T> {
  return new Promise((resolve, reject) => {
    let graceUsed = false;
    let timeout: ReturnType<typeof setTimeout>;
    const rejectWithTimeout = () => {
      if (!graceUsed && options?.graceMs && options.shouldUseGrace?.()) {
        graceUsed = true;
        options.onGrace?.();
        timeout = setTimeout(() => reject(new Error(message)), options.graceMs);
        return;
      }

      reject(new Error(message));
    };

    timeout = setTimeout(rejectWithTimeout, timeoutMs);

    promise
      .then(resolve, reject)
      .finally(() => clearTimeout(timeout));
  });
}

function normalizeHostname(hostname: string) {
  return hostname.replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
}

function isBlockedHostname(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "0.0.0.0"
  );
}

function isBlockedIp(address: string) {
  if (address === "::1" || address === "0:0:0:0:0:0:0:1") {
    return true;
  }

  if (address.startsWith("::ffff:")) {
    return isBlockedIpv4(address.replace("::ffff:", ""));
  }

  return isBlockedIpv4(address);
}

function isBlockedIpv4(address: string) {
  const parts = address.split(".").map(Number);

  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return false;
  }

  const [first, second] = parts;

  return (
    first === 10 ||
    first === 127 ||
    first === 0 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 169 && second === 254)
  );
}

function getClientIp(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");

  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim() || "unknown";
  }

  return request.headers.get("x-real-ip") ?? "unknown";
}

function checkRateLimit(ip: string) {
  const now = Date.now();

  Array.from(rateLimitStore.entries()).forEach(([key, bucket]) => {
    if (bucket.resetAt <= now) {
      rateLimitStore.delete(key);
    }
  });

  const bucket = rateLimitStore.get(ip);

  if (!bucket || bucket.resetAt <= now) {
    rateLimitStore.set(ip, {
      count: 1,
      resetAt: now + rateLimitWindowMs,
    });
    return { allowed: true };
  }

  if (bucket.count >= rateLimitMaxRequests) {
    return { allowed: false };
  }

  bucket.count += 1;
  return { allowed: true };
}
