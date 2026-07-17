import { isoCountryCodes } from "@/lib/countries/isoCountries";

type ProxyMode = "disabled" | "enabled";

type ProxyStatusSummary = {
  enabled: boolean;
  provider: string;
  countriesConfigured: string[];
  missingCountries: string[];
};

const defaultProvider = "custom";
const proxyEnvPrefix = "PROXY_";

export function isProxyEnabled() {
  return getProxyMode() === "enabled";
}

export function getProxyForCountry(countryCode: string) {
  const normalizedCountry = countryCode.trim().toUpperCase();

  if (!isoCountryCodes.includes(normalizedCountry)) {
    return null;
  }

  const proxyUrl = process.env[`${proxyEnvPrefix}${normalizedCountry}_URL`];

  if (!proxyUrl) {
    return null;
  }

  return parseProxyUrl(proxyUrl);
}

export function getProxyStatusSummary(): ProxyStatusSummary {
  const countriesConfigured = isoCountryCodes.filter((countryCode) =>
    Boolean(getProxyForCountry(countryCode)),
  );
  const missingCountries = isoCountryCodes.filter(
    (countryCode) => !countriesConfigured.includes(countryCode),
  );

  return {
    enabled: isProxyEnabled(),
    provider: process.env.PROXY_PROVIDER || defaultProvider,
    countriesConfigured,
    missingCountries,
  };
}

function getProxyMode(): ProxyMode {
  return process.env.PROXY_MODE === "enabled" ? "enabled" : "disabled";
}

function parseProxyUrl(value: string) {
  try {
    const url = new URL(value);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    if (!url.hostname || !url.port || !url.username || !url.password) {
      return null;
    }

    return {
      protocol: url.protocol.replace(":", ""),
      host: url.hostname,
      port: Number(url.port),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
    };
  } catch {
    return null;
  }
}
