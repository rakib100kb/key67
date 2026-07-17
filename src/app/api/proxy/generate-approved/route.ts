import { NextResponse } from "next/server";
import { isoCountries, isoCountryCodes } from "@/lib/countries/isoCountries";
import { evaluateProxyApproval } from "@/lib/proxy/approvalRules";
import {
  checkParsedProxy,
  parseProxy,
  validateProxyTarget,
} from "@/lib/proxy/checkProxy";

export const runtime = "nodejs";

type OutputFormat =
  | "userpass-hostport"
  | "hostport-userpass"
  | "http-url"
  | "socks5-url";

type GenerateApprovedRequest = {
  username?: unknown;
  password?: unknown;
  countries?: unknown;
  quantity?: unknown;
  startPort?: unknown;
  endPort?: unknown;
  outputFormat?: unknown;
  approvalMode?: unknown;
};

type ApprovedProxy = {
  proxy: string;
  country: string;
  providerCountryCode: string;
  port: number;
  ip: string;
  detectedCountry: string;
  region: string;
  city: string;
  postal: string;
  riskScore: number;
  qualityScore: number;
  mobileProbability: number;
  provider: string;
  ipType: string;
  asn: string;
  checkedAt: string;
};

type Candidate = {
  country: string;
  providerCountryCode: string;
  port: number;
};

const dataImpulseHost = "gw.dataimpulse.com";
const maxApprovedQuantity = 50;
const maxCountries = 20;
const maxCandidateAttempts = 300;
const maxConcurrency = 2;
const requestTimeoutMs = 120_000;
const maxPortRangeSize = 5_000;
const outputFormats = new Set<OutputFormat>([
  "userpass-hostport",
  "hostport-userpass",
  "http-url",
  "socks5-url",
]);

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  console.info("[Runtime] /api/proxy/generate-approved started", { requestId });

  const json = (body: unknown, init?: ResponseInit) => {
    const status = init?.status || 200;
    console.info("[Runtime] /api/proxy/generate-approved completed", {
      requestId,
      status,
      durationMs: Date.now() - startedAt,
    });
    return NextResponse.json(body, init);
  };

  let body: GenerateApprovedRequest;

  try {
    body = (await request.json()) as GenerateApprovedRequest;
  } catch {
    return json(createErrorResponse(["Request body must be valid JSON."], startedAt), {
      status: 400,
    });
  }

  const validation = validateRequest(body);

  if (!validation.valid) {
    return json(createErrorResponse(validation.errors, startedAt), { status: 400 });
  }

  const {
    username,
    password,
    countries,
    quantity,
    startPort,
    endPort,
    outputFormat,
  } = validation.value;
  const approvedProxies: ApprovedProxy[] = [];
  const rejectionReasons: Record<string, number> = {};
  const errors: string[] = [];
  const checkedCandidates = new Set<string>();
  const maxAttempts = Math.min(quantity * 8, maxCandidateAttempts);
  const deadline = Date.now() + requestTimeoutMs;
  let checkedCount = 0;
  let rejectedCount = 0;
  let nextCandidateIndex = 0;

  const candidates = createCandidatePlan({
    countries,
    startPort,
    endPort,
    maxAttempts,
  });

  async function worker() {
    while (
      approvedProxies.length < quantity &&
      nextCandidateIndex < candidates.length &&
      Date.now() < deadline
    ) {
      const candidate = candidates[nextCandidateIndex];
      nextCandidateIndex += 1;

      if (!candidate) {
        return;
      }

      const candidateKey = `${candidate.country}:${candidate.port}`;

      if (checkedCandidates.has(candidateKey)) {
        continue;
      }

      checkedCandidates.add(candidateKey);
      checkedCount += 1;

      const checkProxy = formatProxy({
        username: buildProviderUsername(username, candidate.providerCountryCode),
        password,
        port: candidate.port,
        format: outputFormat,
      });
      const parsedProxy = parseProxy(checkProxy);

      if (!parsedProxy) {
        rejectedCount += 1;
        incrementReason(rejectionReasons, "parse_failed");
        continue;
      }

      const safetyError = await validateProxyTarget(parsedProxy.hostname);

      if (safetyError) {
        rejectedCount += 1;
        incrementReason(rejectionReasons, "target_blocked");
        continue;
      }

      const checkResult = await withTimeout(
        checkParsedProxy(parsedProxy),
        Math.max(1, deadline - Date.now()),
        "batch_timeout",
      ).catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : "check_failed";
        errors.push(reason);
        return null;
      });

      if (!checkResult) {
        rejectedCount += 1;
        incrementReason(rejectionReasons, "check_failed");
        continue;
      }

      const approval = evaluateProxyApproval({
        checkResult,
        expectedCountry: candidate.country,
        approvalMode: "mobile-only",
      });

      if (!approval.approved) {
        rejectedCount += 1;
        incrementReason(rejectionReasons, approval.reason);
        continue;
      }

      const { details } = approval;

      if (
        details.riskScore === null ||
        details.qualityScore === null ||
        details.mobileProbability === null
      ) {
        rejectedCount += 1;
        incrementReason(rejectionReasons, "approval_details_missing");
        continue;
      }

      if (approvedProxies.length >= quantity) {
        return;
      }

      approvedProxies.push({
        proxy: checkProxy,
        country: candidate.country,
        providerCountryCode: candidate.providerCountryCode,
        port: candidate.port,
        ip: checkResult.ip,
        detectedCountry: checkResult.country,
        region: checkResult.region,
        city: checkResult.city,
        postal: checkResult.postal,
        riskScore: details.riskScore,
        qualityScore: details.qualityScore,
        mobileProbability: details.mobileProbability,
        provider: checkResult.provider,
        ipType: checkResult.ipType,
        asn: checkResult.asn,
        checkedAt: new Date().toISOString(),
      });
    }
  }

  await Promise.all(Array.from({ length: maxConcurrency }, () => worker()));

  if (Date.now() >= deadline && approvedProxies.length < quantity) {
    errors.push("Approved proxy generation timed out.");
    incrementReason(rejectionReasons, "request_timeout");
  }

  const exhaustedPorts =
    approvedProxies.length < quantity && checkedCandidates.size >= candidates.length;
  const response = {
    success: approvedProxies.length > 0,
    approvedProxies,
    rejectedCount,
    checkedCount,
    exhaustedPorts,
    errors: Array.from(new Set(errors)),
    summary: {
      requestedApproved: quantity,
      approvedCount: approvedProxies.length,
      countries,
      approvalMode: "mobile-only" as const,
      durationMs: Date.now() - startedAt,
      rejectionReasons,
    },
  };

  return json(response);
}

function validateRequest(body: GenerateApprovedRequest):
  | {
      valid: true;
      value: {
        username: string;
        password: string;
        countries: string[];
        quantity: number;
        startPort: number;
        endPort: number;
        outputFormat: OutputFormat;
      };
    }
  | { valid: false; errors: string[] } {
  const errors: string[] = [];
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password.trim() : "";
  const countries = Array.isArray(body.countries)
    ? Array.from(
        new Set(
          body.countries
            .map((country) => (typeof country === "string" ? country.trim().toUpperCase() : ""))
            .filter(Boolean),
        ),
      )
    : [];
  const quantity = Number(body.quantity);
  const startPort = Number(body.startPort);
  const endPort = Number(body.endPort);
  const outputFormat = typeof body.outputFormat === "string" ? body.outputFormat : "";
  const approvalMode = body.approvalMode;

  if (!username) errors.push("username is required.");
  if (!password) errors.push("password is required.");
  if (!countries.length) errors.push("countries must include at least one country.");
  if (countries.length > maxCountries) errors.push(`countries can include up to ${maxCountries} countries.`);
  if (countries.some((country) => !isoCountryCodes.includes(country))) {
    errors.push("countries contains an unsupported country code.");
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maxApprovedQuantity) {
    errors.push(`quantity must be between 1 and ${maxApprovedQuantity}.`);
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
    errors.push("port range must be valid and between 1 and 65535.");
  }
  if (Number.isInteger(startPort) && Number.isInteger(endPort) && endPort - startPort + 1 > maxPortRangeSize) {
    errors.push(`port range can include up to ${maxPortRangeSize} ports.`);
  }
  if (!outputFormats.has(outputFormat as OutputFormat)) {
    errors.push("outputFormat is invalid.");
  }
  if (approvalMode !== "mobile-only") {
    errors.push("approvalMode must be mobile-only.");
  }

  if (errors.length) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      username,
      password,
      countries,
      quantity,
      startPort,
      endPort,
      outputFormat: outputFormat as OutputFormat,
    },
  };
}

function createCandidatePlan({
  countries,
  startPort,
  endPort,
  maxAttempts,
}: {
  countries: string[];
  startPort: number;
  endPort: number;
  maxAttempts: number;
}): Candidate[] {
  const shuffleValues = <T,>(values: T[]) => {
    const shuffled = [...values];

    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }

    return shuffled;
  };
  const shuffledCountries = shuffleValues(countries);
  const shuffledPorts = shuffleValues(
    Array.from({ length: endPort - startPort + 1 }, (_, index) => startPort + index),
  );
  const candidates: Candidate[] = [];
  const seen = new Set<string>();

  for (const port of shuffledPorts) {
    for (const country of shuffledCountries) {
      if (candidates.length >= maxAttempts) {
        return candidates;
      }

      const key = `${country}:${port}`;

      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      candidates.push({
        country,
        providerCountryCode: getProviderCountryCode(country),
        port,
      });
    }
  }

  return candidates;
}

function getProviderCountryCode(countryCode: string) {
  const normalizedCode = countryCode.trim().toUpperCase();
  const country = isoCountries.find((item) => item.code === normalizedCode);
  return country?.isoCode || normalizedCode;
}

function buildProviderUsername(username: string, providerCountryCode: string) {
  return `${username}__cr.${providerCountryCode.toLowerCase()}`;
}

function formatProxy({
  username,
  password,
  port,
  format,
}: {
  username: string;
  password: string;
  port: number;
  format: OutputFormat;
}) {
  if (format === "hostport-userpass") {
    return `${dataImpulseHost}:${port}:${username}:${password}`;
  }

  if (format === "http-url") {
    return `http://${username}:${password}@${dataImpulseHost}:${port}`;
  }

  if (format === "socks5-url") {
    return `socks5://${username}:${password}@${dataImpulseHost}:${port}`;
  }

  return `${username}:${password}@${dataImpulseHost}:${port}`;
}

function incrementReason(reasons: Record<string, number>, reason: string) {
  reasons[reason] = (reasons[reason] || 0) + 1;
}

function createErrorResponse(errors: string[], startedAt: number) {
  return {
    success: false,
    approvedProxies: [],
    rejectedCount: 0,
    checkedCount: 0,
    exhaustedPorts: false,
    errors,
    summary: {
      requestedApproved: 0,
      approvedCount: 0,
      countries: [],
      approvalMode: "mobile-only" as const,
      durationMs: Date.now() - startedAt,
      rejectionReasons: {},
    },
  };
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  message: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), timeoutMs);

    promise
      .then(resolve, reject)
      .finally(() => clearTimeout(timeout));
  });
}
