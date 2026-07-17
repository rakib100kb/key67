import { isoCountries } from "@/lib/countries/isoCountries";
import { ProxyCheckResponseBody } from "@/lib/proxy/checkProxy";
import { calculateAdvancedProxyScores } from "@/lib/proxy/intelligenceScoring";

export type ProxyApprovalMode = "mobile-only";

export type ProxyApprovalInput = {
  checkResult: ProxyCheckResponseBody;
  expectedCountry: string;
  approvalMode: ProxyApprovalMode;
};

export type ProxyApprovalResult = {
  approved: boolean;
  reason: string;
  details: {
    working: boolean;
    countryMatch: boolean;
    riskKnown: boolean;
    qualityKnown: boolean;
    detectionsKnown: boolean;
    riskScore: number | null;
    qualityScore: number | null;
    proxyDetected: boolean | null;
    vpnDetected: boolean | null;
    torDetected: boolean | null;
    mobileProbability: number | null;
    mobileSignal: boolean;
  };
};

const maxApprovedRiskScore = 25;
const minApprovedQualityScore = 75;
const minApprovedMobileProbability = 60;
const mobileSignalPattern = /\b(mobile|cellular|wireless|telecom|carrier|lte|5g|4g)\b/i;

export function evaluateProxyApproval({
  checkResult,
  expectedCountry,
  approvalMode,
}: ProxyApprovalInput): ProxyApprovalResult {
  const countryMatch = matchesExpectedCountry(expectedCountry, checkResult.country);
  const riskScore = getKnownNumber(checkResult.riskScore);
  const qualityScore = getKnownNumber(checkResult.qualityScore);
  const proxyDetected = getKnownBoolean(checkResult.proxyDetected);
  const vpnDetected = getKnownBoolean(checkResult.vpnDetected);
  const torDetected = getKnownBoolean(checkResult.torDetected);
  const detectionsKnown =
    proxyDetected !== null && vpnDetected !== null && torDetected !== null;
  const mobileProbability =
    approvalMode === "mobile-only"
      ? calculateAdvancedProxyScores({
          ...checkResult,
          countryMatch,
        }).mobileProbability
      : null;
  const mobileSignal = hasMobileSupportingSignal(checkResult);
  const details: ProxyApprovalResult["details"] = {
    working: checkResult.working === true,
    countryMatch,
    riskKnown: riskScore !== null,
    qualityKnown: qualityScore !== null,
    detectionsKnown,
    riskScore,
    qualityScore,
    proxyDetected,
    vpnDetected,
    torDetected,
    mobileProbability,
    mobileSignal,
  };

  if (!details.working) return reject("not_working", details);
  if (!details.countryMatch) return reject("country_mismatch", details);
  if (!details.riskKnown) return reject("risk_unknown", details);
  if (!details.qualityKnown) return reject("quality_unknown", details);
  if (!details.detectionsKnown) return reject("detections_unknown", details);
  if (details.riskScore === null || details.riskScore > maxApprovedRiskScore) {
    return reject("risk_too_high", details);
  }
  if (details.qualityScore === null || details.qualityScore < minApprovedQualityScore) {
    return reject("quality_too_low", details);
  }
  if (details.proxyDetected !== false) return reject("proxy_detected", details);
  if (details.vpnDetected !== false) return reject("vpn_detected", details);
  if (details.torDetected !== false) return reject("tor_detected", details);
  if (details.mobileProbability === null) return reject("mobile_probability_unknown", details);
  if (details.mobileProbability < minApprovedMobileProbability) {
    return reject("mobile_probability_too_low", details);
  }
  if (!details.mobileSignal) return reject("mobile_signal_missing", details);

  return {
    approved: true,
    reason: "approved",
    details,
  };
}

function reject(
  reason: string,
  details: ProxyApprovalResult["details"],
): ProxyApprovalResult {
  return {
    approved: false,
    reason,
    details,
  };
}

function getKnownNumber(value: number | "unknown") {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function getKnownBoolean(value: boolean | "unknown") {
  return typeof value === "boolean" ? value : null;
}

function matchesExpectedCountry(expectedCountry: string, detectedCountry: string) {
  const expected = expectedCountry.trim().toUpperCase();
  const expectedCountryRecord = isoCountries.find(
    (country) => country.code === expected || country.isoCode === expected,
  );
  const acceptedValues = new Set(
    [
      expected,
      expectedCountryRecord?.code,
      expectedCountryRecord?.isoCode,
      expectedCountryRecord?.name,
      expected === "UK" ? "GB" : "",
      expected === "UK" ? "United Kingdom" : "",
    ]
      .filter(Boolean)
      .map((value) => normalizeCountryValue(value || "")),
  );

  return acceptedValues.has(normalizeCountryValue(detectedCountry));
}

function normalizeCountryValue(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function hasMobileSupportingSignal(result: ProxyCheckResponseBody) {
  return mobileSignalPattern.test(
    [
      result.provider,
      result.ipType,
      result.asn,
      result.org,
      result.isp,
    ].join(" "),
  );
}
