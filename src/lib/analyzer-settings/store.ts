import { createClient } from "@supabase/supabase-js";
import type { ToolAccessContext } from "@/lib/access/toolAuthorization";
import { isoCountryCodes } from "@/lib/countries/isoCountries";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export type AnalyzerSettingsRecord = {
  proxyMode: "configured" | "manual" | "disabled" | "vault";
  manualProxy: string;
  countryProxyVault: string;
  countryMode: "single" | "multi";
  singleCountry: string;
  selectedCountries: string[];
  testMode: "Redirect Check" | "Browser Render";
  attempts: number;
  missingProxyBehavior: "skip" | "direct";
  delayBetweenAttempts: number;
  waitAfterPageLoad: number;
  ctaClickDelay: number;
  createdAt: string | null;
  updatedAt: string | null;
};

export type AnalyzerSettingsInput = {
  proxyMode?: unknown;
  manualProxy?: unknown;
  countryProxyVault?: unknown;
  countryMode?: unknown;
  singleCountry?: unknown;
  selectedCountries?: unknown;
  testMode?: unknown;
  attempts?: unknown;
  missingProxyBehavior?: unknown;
  delayBetweenAttempts?: unknown;
  waitAfterPageLoad?: unknown;
  ctaClickDelay?: unknown;
};

type AnalyzerSettingsRow = {
  id: string;
  owner_access_code_id: string | null;
  owner_role: "owner" | "member";
  proxy_mode: string | null;
  manual_proxy: string | null;
  country_proxy_vault: string | null;
  country_mode: string | null;
  single_country: string | null;
  selected_countries: string[] | null;
  test_mode: string | null;
  attempts: number | null;
  missing_proxy_behavior: string | null;
  delay_between_attempts: number | null;
  wait_after_page_load: number | null;
  cta_click_delay: number | null;
  created_at: string | null;
  updated_at: string | null;
};

const tableName = "analyzer_settings";

export async function getAnalyzerSettings(accessContext: ToolAccessContext) {
  const supabase = getAnalyzerSettingsClient();
  let query = supabase
    .from(tableName)
    .select(getAnalyzerSettingsSelectColumns())
    .eq("owner_role", accessContext.role);

  if (accessContext.role === "member") {
    if (!accessContext.accessCodeId) {
      return getDefaultAnalyzerSettings();
    }

    query = query.eq("owner_access_code_id", accessContext.accessCodeId);
  } else {
    query = query.is("owner_access_code_id", null);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return data
    ? mapAnalyzerSettingsRow(data as unknown as AnalyzerSettingsRow)
    : getDefaultAnalyzerSettings();
}

export async function upsertAnalyzerSettings(
  accessContext: ToolAccessContext,
  input: AnalyzerSettingsInput,
) {
  const supabase = getAnalyzerSettingsClient();
  const settings = sanitizeAnalyzerSettings(input);
  const now = new Date().toISOString();
  let updateQuery = supabase
    .from(tableName)
    .update({
      ...toAnalyzerSettingsRowPayload(settings),
      updated_at: now,
    })
    .eq("owner_role", accessContext.role);

  if (accessContext.role === "member") {
    if (!accessContext.accessCodeId) {
      throw new Error("Member settings require an access code.");
    }

    updateQuery = updateQuery.eq("owner_access_code_id", accessContext.accessCodeId);
  } else {
    updateQuery = updateQuery.is("owner_access_code_id", null);
  }

  const { data: updatedRow, error: updateError } = await updateQuery
    .select(getAnalyzerSettingsSelectColumns())
    .maybeSingle();

  if (updateError) {
    throw new Error(getSupabaseErrorMessage(updateError.message));
  }

  if (updatedRow) {
    return mapAnalyzerSettingsRow(updatedRow as unknown as AnalyzerSettingsRow);
  }

  const { data: insertedRow, error: insertError } = await supabase
    .from(tableName)
    .insert({
      ...toAnalyzerSettingsRowPayload(settings),
      owner_role: accessContext.role,
      owner_access_code_id:
        accessContext.role === "member" ? accessContext.accessCodeId : null,
      updated_at: now,
    })
    .select(getAnalyzerSettingsSelectColumns())
    .single();

  if (insertError) {
    throw new Error(getSupabaseErrorMessage(insertError.message));
  }

  return mapAnalyzerSettingsRow(insertedRow as unknown as AnalyzerSettingsRow);
}

function getDefaultAnalyzerSettings(): AnalyzerSettingsRecord {
  return {
    proxyMode: "vault",
    manualProxy: "",
    countryProxyVault: "",
    countryMode: "single",
    singleCountry: "US",
    selectedCountries: ["US"],
    testMode: "Browser Render",
    attempts: 5,
    missingProxyBehavior: "direct",
    delayBetweenAttempts: 2,
    waitAfterPageLoad: 3,
    ctaClickDelay: 1,
    createdAt: null,
    updatedAt: null,
  };
}

function sanitizeAnalyzerSettings(input: AnalyzerSettingsInput): AnalyzerSettingsRecord {
  const defaults = getDefaultAnalyzerSettings();

  return {
    proxyMode: normalizeProxyMode(input.proxyMode) ?? defaults.proxyMode,
    manualProxy: normalizeText(input.manualProxy),
    countryProxyVault: normalizeText(input.countryProxyVault),
    countryMode: input.countryMode === "multi" ? "multi" : "single",
    singleCountry: normalizeCountry(input.singleCountry) || defaults.singleCountry,
    selectedCountries: normalizeSelectedCountries(input.selectedCountries),
    testMode:
      input.testMode === "Redirect Check" || input.testMode === "Browser Render"
        ? input.testMode
        : defaults.testMode,
    attempts: normalizeNumber(input.attempts, [1, 3, 5], defaults.attempts),
    missingProxyBehavior:
      input.missingProxyBehavior === "skip" || input.missingProxyBehavior === "direct"
        ? input.missingProxyBehavior
        : defaults.missingProxyBehavior,
    delayBetweenAttempts: normalizeNumber(
      input.delayBetweenAttempts,
      [2, 4, 6],
      defaults.delayBetweenAttempts,
    ),
    waitAfterPageLoad: normalizeNumber(
      input.waitAfterPageLoad,
      [3, 5, 8],
      defaults.waitAfterPageLoad,
    ),
    ctaClickDelay: normalizeNumber(input.ctaClickDelay, [1, 2, 3], defaults.ctaClickDelay),
    createdAt: null,
    updatedAt: null,
  };
}

function mapAnalyzerSettingsRow(row: AnalyzerSettingsRow): AnalyzerSettingsRecord {
  return {
    proxyMode: normalizeProxyMode(row.proxy_mode) ?? "vault",
    manualProxy: row.manual_proxy ?? "",
    countryProxyVault: row.country_proxy_vault ?? "",
    countryMode: row.country_mode === "multi" ? "multi" : "single",
    singleCountry: normalizeCountry(row.single_country) || "US",
    selectedCountries: normalizeSelectedCountries(row.selected_countries),
    testMode:
      row.test_mode === "Redirect Check" || row.test_mode === "Browser Render"
        ? row.test_mode
        : "Browser Render",
    attempts: normalizeNumber(row.attempts, [1, 3, 5], 5),
    missingProxyBehavior:
      row.missing_proxy_behavior === "skip" || row.missing_proxy_behavior === "direct"
        ? row.missing_proxy_behavior
        : "direct",
    delayBetweenAttempts: normalizeNumber(row.delay_between_attempts, [2, 4, 6], 2),
    waitAfterPageLoad: normalizeNumber(row.wait_after_page_load, [3, 5, 8], 3),
    ctaClickDelay: normalizeNumber(row.cta_click_delay, [1, 2, 3], 1),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toAnalyzerSettingsRowPayload(settings: AnalyzerSettingsRecord) {
  return {
    proxy_mode: settings.proxyMode,
    manual_proxy: settings.manualProxy || null,
    country_proxy_vault: settings.countryProxyVault || null,
    country_mode: settings.countryMode,
    single_country: settings.singleCountry,
    selected_countries: settings.selectedCountries,
    test_mode: settings.testMode,
    attempts: settings.attempts,
    missing_proxy_behavior: settings.missingProxyBehavior,
    delay_between_attempts: settings.delayBetweenAttempts,
    wait_after_page_load: settings.waitAfterPageLoad,
    cta_click_delay: settings.ctaClickDelay,
  };
}

function normalizeProxyMode(value: unknown): AnalyzerSettingsRecord["proxyMode"] | null {
  return value === "configured" || value === "manual" || value === "disabled" || value === "vault"
    ? value
    : null;
}

function normalizeSelectedCountries(value: unknown) {
  const countries = Array.isArray(value)
    ? value
        .map((country) => normalizeCountry(typeof country === "string" ? country : ""))
        .filter(Boolean)
    : [];

  const uniqueCountries = Array.from(new Set(countries)).slice(0, 20);
  return uniqueCountries.length ? uniqueCountries : ["US"];
}

function normalizeCountry(value: unknown) {
  const country = typeof value === "string" ? value.trim().toUpperCase() : "";
  const normalizedCountry = country === "GB" ? "UK" : country;
  return isoCountryCodes.includes(normalizedCountry) ? normalizedCountry : "";
}

function normalizeNumber(value: unknown, allowedValues: number[], fallback: number) {
  const numberValue = Number(value);
  return allowedValues.includes(numberValue) ? numberValue : fallback;
}

function normalizeText(value: unknown) {
  return typeof value === "string" ? value : "";
}

function getAnalyzerSettingsClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (supabaseUrl && serviceRoleKey) {
    return createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  const supabase = getSupabaseServerClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for Analyzer settings persistence.");
  }

  return supabase;
}

function getAnalyzerSettingsSelectColumns() {
  return "id, owner_access_code_id, owner_role, proxy_mode, manual_proxy, country_proxy_vault, country_mode, single_country, selected_countries, test_mode, attempts, missing_proxy_behavior, delay_between_attempts, wait_after_page_load, cta_click_delay, created_at, updated_at";
}

function getSupabaseErrorMessage(message: string) {
  if (message.toLowerCase().includes(`relation "${tableName}" does not exist`)) {
    return "Supabase table analyzer_settings is missing.";
  }

  return message;
}
