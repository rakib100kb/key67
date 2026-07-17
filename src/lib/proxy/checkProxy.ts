import { lookup } from "dns/promises";
import * as https from "https";
import { isIP } from "net";
import { ProxyAgent } from "proxy-agent";

export type ParsedProxy = {
  connectionUrl: string;
  hostname: string;
  detectedType: "http" | "https" | "socks5" | "unknown";
};

type IpLookupResponse = {
  success?: boolean;
  ip?: string;
  country?: string;
  region?: string;
  city?: string;
  postal?: string;
  connection?: {
    isp?: string;
    org?: string;
    asn?: number | string;
  };
  timezone?: {
    id?: string;
  };
};

type IntelligenceValue = boolean | "unknown";

type ProxyIntelligence = {
  proxyDetected: IntelligenceValue;
  vpnDetected: IntelligenceValue;
  torDetected: IntelligenceValue;
  riskScore: number | "unknown";
  riskLabel: string;
  ipType: string;
  provider: string;
  asn: string;
  country: string;
  region: string;
  city: string;
  postal: string;
  timezone: string;
  language: string;
  lastSeen: string;
  blacklistStatus: string;
};

type ProxyCheckIpRecord = {
  network?: {
    asn?: unknown;
    provider?: unknown;
    organisation?: unknown;
    type?: unknown;
  };
  location?: {
    country_name?: unknown;
    region_name?: unknown;
    city_name?: unknown;
    postal_code?: unknown;
    timezone?: unknown;
    language?: unknown;
  };
  detections?: {
    proxy?: unknown;
    vpn?: unknown;
    tor?: unknown;
    risk?: unknown;
    blacklisted?: unknown;
    blacklist?: unknown;
    last_seen?: unknown;
  };
  detection_history?: {
    delisted?: unknown;
  };
};

export type ProxyCheckResponseBody = {
  working: boolean;
  ip: string;
  isp: string;
  org: string;
  latencyMs: number;
  detectedType: ParsedProxy["detectedType"];
  proxyDetected: IntelligenceValue;
  vpnDetected: IntelligenceValue;
  torDetected: IntelligenceValue;
  riskScore: number | "unknown";
  riskLabel: string;
  ipType: string;
  provider: string;
  asn: string;
  country: string;
  region: string;
  city: string;
  postal: string;
  timezone: string;
  language: string;
  lastSeen: string;
  blacklistStatus: string;
  qualityScore: number | "unknown";
  error?: string;
};

const lookupUrl = "https://ipwho.is/";
const requestTimeoutMs = 15_000;
const maxResponseBytes = 64 * 1024;

export async function checkParsedProxy(
  parsedProxy: ParsedProxy,
): Promise<ProxyCheckResponseBody> {
  const startedAt = Date.now();

  try {
    const lookupResult = await fetchIpDetails(parsedProxy.connectionUrl);
    const latencyMs = Date.now() - startedAt;

    if (lookupResult.success === false || !lookupResult.ip) {
      throw new Error("IP lookup did not return a public address.");
    }

    const intelligence = await fetchProxyIntelligence(lookupResult.ip);
    const basicCountry = lookupResult.country || "Unknown";
    const basicRegion = lookupResult.region || "Unknown";
    const basicCity = lookupResult.city || "Unknown";
    const basicPostal = lookupResult.postal || "Unknown";
    const basicTimezone = lookupResult.timezone?.id || "Unknown";
    const basicAsn = lookupResult.connection?.asn
      ? String(lookupResult.connection.asn)
      : "Unknown";
    const basicProvider =
      lookupResult.connection?.isp || lookupResult.connection?.org || "Unknown";

    return {
      working: true,
      ip: lookupResult.ip,
      ...intelligence,
      country: preferKnown(intelligence.country, basicCountry),
      region: preferKnown(intelligence.region, basicRegion),
      city: preferKnown(intelligence.city, basicCity),
      postal: preferKnown(intelligence.postal, basicPostal),
      timezone: preferKnown(intelligence.timezone, basicTimezone),
      isp: basicProvider,
      org: lookupResult.connection?.org || "Unknown",
      asn: preferKnown(intelligence.asn, basicAsn),
      latencyMs,
      detectedType: parsedProxy.detectedType,
      provider: preferKnown(intelligence.provider, basicProvider),
      qualityScore:
        intelligence.riskScore === "unknown"
          ? "unknown"
          : 100 - intelligence.riskScore,
    };
  } catch (error) {
    const safeErrorMessage = getSafeProxyCheckError(error);

    return {
      working: false,
      ip: "",
      isp: "Unknown",
      org: "Unknown",
      latencyMs: Date.now() - startedAt,
      detectedType: parsedProxy.detectedType,
      ...unknownIntelligence(),
      qualityScore: "unknown",
      error: safeErrorMessage,
    };
  }
}

export function parseProxy(value: string): ParsedProxy | null {
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
    return parseProxyUrl(value);
  }

  if (value.includes("@")) {
    const separatorIndex = value.lastIndexOf("@");
    const credentials = value.slice(0, separatorIndex);
    const target = value.slice(separatorIndex + 1);
    const credentialSeparator = credentials.indexOf(":");

    if (credentialSeparator <= 0) {
      return null;
    }

    return parseProxyUrl(
      buildProxyUrl(
        "http",
        credentials.slice(0, credentialSeparator),
        credentials.slice(credentialSeparator + 1),
        target,
      ),
      "unknown",
    );
  }

  const parts = value.split(":");

  if (parts.length < 4) {
    return null;
  }

  const [host, port, username, ...passwordParts] = parts;

  return parseProxyUrl(
    buildProxyUrl("http", username, passwordParts.join(":"), `${host}:${port}`),
    "unknown",
  );
}

export async function validateProxyTarget(hostname: string) {
  if (isBlockedHostname(hostname)) {
    return "Localhost and private network proxy targets are blocked.";
  }

  if (isIP(hostname)) {
    return isBlockedIp(hostname)
      ? "Localhost and private network proxy targets are blocked."
      : "";
  }

  try {
    const addresses = await withTimeout(
      lookup(hostname, { all: true }),
      requestTimeoutMs,
      "Proxy hostname lookup timed out.",
    );

    if (!addresses.length || addresses.some(({ address }) => isBlockedIp(address))) {
      return "Proxy target must resolve only to public IP addresses.";
    }

    return "";
  } catch {
    return "Proxy hostname could not be resolved.";
  }
}

function fetchIpDetails(proxyUrl: string): Promise<IpLookupResponse> {
  return new Promise((resolve, reject) => {
    const agent = new ProxyAgent({ getProxyForUrl: () => proxyUrl });
    const request = https.get(
      lookupUrl,
      {
        agent,
        headers: {
          Accept: "application/json",
          "User-Agent": "AffiliateToolkitProxyChecker/1.0",
        },
      },
      (response) => {
        let body = "";

        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          body += chunk;

          if (Buffer.byteLength(body) > maxResponseBytes) {
            request.destroy(new Error("Response exceeded size limit."));
          }
        });
        response.on("end", () => {
          agent.destroy();

          if (!response.statusCode || response.statusCode >= 400) {
            reject(new Error("IP lookup request failed."));
            return;
          }

          try {
            resolve(JSON.parse(body) as IpLookupResponse);
          } catch {
            reject(new Error("IP lookup returned invalid JSON."));
          }
        });
      },
    );

    request.setTimeout(requestTimeoutMs, () => {
      request.destroy(new Error("Proxy check timed out."));
    });
    request.on("error", (error) => {
      agent.destroy();
      reject(error);
    });
  });
}

async function fetchProxyIntelligence(ip: string): Promise<ProxyIntelligence> {
  const apiKeys = [
    { slot: "primary" as const, key: process.env.PROXYCHECK_API_KEY?.trim() },
    { slot: "backup" as const, key: process.env.PROXYCHECK_BACKUP_API_KEY?.trim() },
  ].filter((item): item is { slot: "primary" | "backup"; key: string } =>
    Boolean(item.key),
  );

  if (!apiKeys.length) {
    return unknownIntelligence();
  }

  for (const apiKey of apiKeys) {
    const result = await fetchProxyIntelligenceWithKey(ip, apiKey.key, apiKey.slot);

    if (result.status === "ok") {
      return result.intelligence;
    }
  }

  return unknownIntelligence();
}

async function fetchProxyIntelligenceWithKey(
  ip: string,
  apiKey: string,
  keySlot: "primary" | "backup",
): Promise<
  | { status: "ok"; intelligence: ProxyIntelligence }
  | { status: "failed"; reason: string }
> {
  const url = new URL(`https://proxycheck.io/v3/${encodeURIComponent(ip)}`);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("vpn", "1");
  url.searchParams.set("asn", "1");
  url.searchParams.set("risk", "1");
  url.searchParams.set("port", "1");
  url.searchParams.set("seen", "1");
  url.searchParams.set("days", "7");
  url.searchParams.set("tag", "MyTools");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

    if (!response.ok) {
      console.warn("[ProxyCheck] proxycheck.io request failed", {
        keySlot,
        status: response.status,
      });
      return { status: "failed", reason: `http_${response.status}` };
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const record = payload[ip] as ProxyCheckIpRecord | undefined;

    if (payload.status !== "ok" || !record) {
      console.warn("[ProxyCheck] proxycheck.io response unavailable", {
        keySlot,
        status: typeof payload.status === "string" ? payload.status : "unknown",
      });
      return { status: "failed", reason: "invalid_response" };
    }

    console.info("[ProxyCheck] proxycheck.io intelligence loaded", { keySlot });
    return { status: "ok", intelligence: normalizeProxyIntelligence(record) };
  } catch (error) {
    console.warn("[ProxyCheck] proxycheck.io request error", {
      keySlot,
      error: error instanceof Error ? error.name : "unknown_error",
    });
    return { status: "failed", reason: "request_error" };
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeProxyIntelligence(
  record: ProxyCheckIpRecord,
): ProxyIntelligence {
  const riskScore = normalizeRiskScore(record.detections?.risk);

  return {
    proxyDetected: normalizeDetection(record.detections?.proxy),
    vpnDetected: normalizeDetection(record.detections?.vpn),
    torDetected: normalizeDetection(record.detections?.tor),
    riskScore,
    riskLabel: getRiskLabel(riskScore),
    ipType: normalizeText(record.network?.type),
    provider: normalizeText(
      record.network?.provider ?? record.network?.organisation,
    ),
    asn: normalizeText(record.network?.asn),
    country: normalizeText(record.location?.country_name),
    region: normalizeText(record.location?.region_name),
    city: normalizeText(record.location?.city_name),
    postal: normalizeText(record.location?.postal_code),
    timezone: normalizeText(record.location?.timezone),
    language: normalizeText(record.location?.language),
    lastSeen: normalizeText(record.detections?.last_seen),
    blacklistStatus: normalizeBlacklistStatus(record),
  };
}

function unknownIntelligence(): ProxyIntelligence {
  return {
    proxyDetected: "unknown",
    vpnDetected: "unknown",
    torDetected: "unknown",
    riskScore: "unknown",
    riskLabel: "Unknown",
    ipType: "Unknown",
    provider: "Unknown",
    asn: "Unknown",
    country: "Unknown",
    region: "Unknown",
    city: "Unknown",
    postal: "Unknown",
    timezone: "Unknown",
    language: "Unknown",
    lastSeen: "Unknown",
    blacklistStatus: "unknown",
  };
}

function normalizeDetection(value: unknown): IntelligenceValue {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    if (value.toLowerCase() === "yes" || value.toLowerCase() === "true") {
      return true;
    }

    if (value.toLowerCase() === "no" || value.toLowerCase() === "false") {
      return false;
    }
  }

  return "unknown";
}

function normalizeRiskScore(value: unknown): number | "unknown" {
  const score = typeof value === "number" ? value : Number(value);
  return Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : "unknown";
}

function getRiskLabel(score: number | "unknown") {
  if (score === "unknown") {
    return "Unknown";
  }

  if (score >= 67) {
    return "High";
  }

  if (score >= 34) {
    return "Medium";
  }

  return "Low";
}

function normalizeBlacklistStatus(record: ProxyCheckIpRecord) {
  const explicitStatus =
    record.detections?.blacklisted ?? record.detections?.blacklist;
  const normalizedStatus = normalizeDetection(explicitStatus);

  if (normalizedStatus !== "unknown") {
    return normalizedStatus ? "listed" : "not listed";
  }

  if (record.detection_history?.delisted === true) {
    return "delisted";
  }

  return "unknown";
}

function normalizeText(value: unknown) {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return "Unknown";
}

function preferKnown(primary: string, fallback: string) {
  return primary === "Unknown" ? fallback : primary;
}

function getSafeProxyCheckError(error: unknown) {
  const message =
    error instanceof Error && error.message.trim()
      ? error.message.trim()
      : "Proxy check failed.";
  const maskedMessage = message.replace(
    /([a-z][a-z\d+.-]*:\/\/)?[^/\s:@]+:[^/\s@]+@/gi,
    "$1***:***@",
  );

  return maskedMessage.slice(0, 200) || "Proxy check failed.";
}

function buildProxyUrl(
  protocol: string,
  username: string,
  password: string,
  target: string,
) {
  return `${protocol}://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${target}`;
}

function parseProxyUrl(
  value: string,
  detectedType?: ParsedProxy["detectedType"],
): ParsedProxy | null {
  try {
    const url = new URL(value);
    const protocol = url.protocol.replace(":", "");

    if (!(["http", "https", "socks5"] as string[]).includes(protocol)) {
      return null;
    }

    const port = Number(url.port);

    if (
      !url.username ||
      !url.password ||
      !url.hostname ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    ) {
      return null;
    }

    return {
      connectionUrl: url.toString(),
      hostname: normalizeHostname(url.hostname),
      detectedType:
        detectedType || (protocol as ParsedProxy["detectedType"]),
    };
  } catch {
    return null;
  }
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
  const normalized = normalizeHostname(address);

  if (
    normalized === "::" ||
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89ab]/.test(normalized)
  ) {
    return true;
  }

  if (normalized.startsWith("::ffff:")) {
    return isBlockedIpv4(normalized.slice(7));
  }

  return isBlockedIpv4(normalized);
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
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  );
}
