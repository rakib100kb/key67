export type PlatformVerdict = "Excellent" | "Good" | "Caution" | "Avoid";

export type AdvancedProxyScores = {
  mobileProbability: number;
  residentialProbability: number;
  datacenterProbability: number;
  carrierName: string;
  freshnessScore: number;
  accountSafetyScore: number;
  summaryVerdict: PlatformVerdict;
  platformVerdicts: {
    facebook: PlatformVerdict;
    tiktok: PlatformVerdict;
    google: PlatformVerdict;
    reddit: PlatformVerdict;
    twitter: PlatformVerdict;
  };
};

export type AdvancedScoringInput = {
  ipType?: string;
  provider?: string;
  asn?: string;
  proxyDetected?: boolean | "unknown";
  vpnDetected?: boolean | "unknown";
  torDetected?: boolean | "unknown";
  riskScore?: number | "unknown";
  blacklistStatus?: string;
  countryMatch?: boolean | null;
};

export function calculateAdvancedProxyScores(
  input: AdvancedScoringInput,
): AdvancedProxyScores {
  const networkText = `${input.ipType || ""} ${input.provider || ""} ${input.asn || ""}`.toLowerCase();
  const risk = typeof input.riskScore === "number" ? input.riskScore : 50;
  const isMobile = /mobile|cellular|wireless|telecom|carrier/.test(networkText);
  const isResidential = /residential|consumer|broadband|cable|fiber|dsl/.test(
    networkText,
  );
  const isDatacenter = /hosting|datacenter|data center|cloud|server|business/.test(
    networkText,
  );

  // Probabilities begin with the declared network type, then detection and risk
  // signals reduce trust. Values are normalized to 100 so they remain comparable.
  const mobileWeight = isMobile ? 80 : 10;
  let residentialWeight = isResidential ? 80 : 20;
  let datacenterWeight = isDatacenter ? 80 : 15;

  if (input.proxyDetected === true || input.vpnDetected === true) {
    datacenterWeight += 15;
    residentialWeight -= 8;
  }
  if (risk >= 67) datacenterWeight += 10;
  if (input.torDetected === true) datacenterWeight += 25;

  const probabilities = normalizeProbabilities([
    mobileWeight,
    residentialWeight,
    datacenterWeight,
  ]);
  const [mobileProbability, residentialProbability, datacenterProbability] =
    probabilities;
  const blacklistStatus = (input.blacklistStatus || "").trim().toLowerCase();
  const isBlacklisted = ["listed", "blacklisted", "blocked"].includes(
    blacklistStatus,
  );

  // Freshness estimates how reusable the current signal set appears: risk and
  // anonymizer detections subtract fixed penalties; no external age is invented.
  const freshnessScore = clampScore(
    100 -
      risk * 0.5 -
      (input.proxyDetected === true ? 12 : 0) -
      (input.vpnDetected === true ? 10 : 0) -
      (input.torDetected === true ? 35 : 0) -
      (isBlacklisted ? 25 : 0),
  );

  // Account safety is stricter: it combines fraud risk, anonymity, datacenter
  // likelihood, blacklist state, and expected-country consistency.
  const accountSafetyScore = clampScore(
    100 -
      risk * 0.65 -
      (input.proxyDetected === true ? 10 : 0) -
      (input.vpnDetected === true ? 10 : 0) -
      (input.torDetected === true ? 40 : 0) -
      datacenterProbability * 0.15 -
      (input.countryMatch === false ? 20 : 0) -
      (isBlacklisted ? 30 : 0),
  );

  return {
    mobileProbability,
    residentialProbability,
    datacenterProbability,
    carrierName:
      isMobile || mobileProbability >= 45
        ? input.provider || "Unknown carrier"
        : "Not identified",
    freshnessScore,
    accountSafetyScore,
    summaryVerdict: scoreToVerdict(accountSafetyScore),
    platformVerdicts: {
      facebook: scoreToVerdict(accountSafetyScore),
      tiktok: scoreToVerdict(
        clampScore(accountSafetyScore + mobileProbability * 0.1 - datacenterProbability * 0.1),
      ),
      google: scoreToVerdict(
        clampScore(accountSafetyScore + residentialProbability * 0.08),
      ),
      reddit: scoreToVerdict(clampScore(accountSafetyScore + 8)),
      twitter: scoreToVerdict(clampScore(accountSafetyScore + 4)),
    },
  };
}

function normalizeProbabilities(values: number[]) {
  const safeValues = values.map((value) => Math.max(1, value));
  const total = safeValues.reduce((sum, value) => sum + value, 0);
  const normalized = safeValues.map((value) => Math.round((value / total) * 100));
  const difference = 100 - normalized.reduce((sum, value) => sum + value, 0);
  normalized[0] += difference;
  return normalized;
}

function clampScore(value: number) {
  return Math.round(Math.min(100, Math.max(0, value)));
}

function scoreToVerdict(score: number): PlatformVerdict {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Good";
  if (score >= 45) return "Caution";
  return "Avoid";
}
