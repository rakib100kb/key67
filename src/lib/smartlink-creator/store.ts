import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { ToolAccessContext } from "@/lib/access/toolAuthorization";
import {
  getCountryStorageAliases,
  normalizeAppCountryCode,
} from "@/lib/countries/isoCountries";

export type DeviceType = "any" | "wap" | "web";

export type SmartlinkOfferRecord = {
  id: string;
  offerUrl: string;
  countryCode: string;
  deviceType: DeviceType;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SmartlinkRecord = {
  id: string;
  slug: string;
  name: string;
  fallbackUrl: string;
  active: boolean;
  offers: SmartlinkOfferRecord[];
  createdAt: string;
  updatedAt: string;
};

type SmartlinkRow = {
  id: string;
  slug: string;
  name: string | null;
  fallback_url: string;
  active: boolean | null;
  owner_access_code_id: string | null;
  owner_role: "owner" | "member";
  created_at: string;
  updated_at: string;
};

type SmartlinkOfferRow = {
  id: string;
  smartlink_id: string;
  offer_url: string;
  country_code: string;
  device_type: DeviceType;
  active: boolean | null;
  created_at: string;
  updated_at: string;
};

type CreateSmartlinkOfferInput = {
  offerUrl: string;
  countryCode?: string;
  countryCodes?: string[];
  deviceType: DeviceType;
};

type NormalizedSmartlinkOfferInput = {
  offerUrl: string;
  countryCode: string;
  deviceType: DeviceType;
};

const smartlinksTable = "smartlinks";
const offersTable = "smartlink_offers";
const slugPattern = /^[a-zA-Z0-9_-]+$/;
const allCountriesCode = "ALL";

export async function listSmartlinks(accessContext: ToolAccessContext) {
  const supabase = getSmartlinksClient();
  let query = supabase
    .from(smartlinksTable)
    .select(getSmartlinkSelectColumns())
    .order("created_at", { ascending: false });

  if (accessContext.role === "member") {
    query = query.eq("owner_access_code_id", accessContext.accessCodeId);
  }

  const { data: smartlinks, error } = await query;

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  const rows = (smartlinks ?? []) as unknown as SmartlinkRow[];

  if (!rows.length) {
    return [];
  }

  const { data: offers, error: offersError } = await supabase
    .from(offersTable)
    .select("id, smartlink_id, offer_url, country_code, device_type, active, created_at, updated_at")
    .in(
      "smartlink_id",
      rows.map((row) => row.id),
    )
    .order("created_at", { ascending: true });

  if (offersError) {
    throw new Error(getSupabaseErrorMessage(offersError.message));
  }

  const offersBySmartlink = ((offers ?? []) as unknown as SmartlinkOfferRow[]).reduce<
    Record<string, SmartlinkOfferRecord[]>
  >((groups, offer) => {
    groups[offer.smartlink_id] = [
      ...(groups[offer.smartlink_id] ?? []),
      mapOfferRow(offer),
    ];
    return groups;
  }, {});

  return rows.map((row) => mapSmartlinkRow(row, offersBySmartlink[row.id] ?? []));
}

export async function createSmartlink({
  name,
  customSlug,
  fallbackUrl,
  offers,
  accessContext,
}: {
  name: string;
  customSlug: string;
  fallbackUrl: string;
  offers: CreateSmartlinkOfferInput[];
  accessContext: ToolAccessContext;
}) {
  if (!isValidHttpUrl(fallbackUrl)) {
    throw new Error("Fallback URL must start with http or https.");
  }

  const cleanOffers = normalizeOfferInputs(offers);

  if (!cleanOffers.length) {
    throw new Error("Add at least one offer.");
  }

  const normalizedCustomSlug = customSlug.trim().toLowerCase();

  if (normalizedCustomSlug && !slugPattern.test(normalizedCustomSlug)) {
    throw new Error("Slug can use letters, numbers, dashes, and underscores.");
  }

  if (normalizedCustomSlug) {
    return insertSmartlink({
      slug: normalizedCustomSlug,
      name,
      fallbackUrl,
      offers: cleanOffers,
      accessContext,
      duplicateMessage: "That slug already exists.",
    });
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return await insertSmartlink({
        slug: generateSlug(),
        name,
        fallbackUrl,
        offers: cleanOffers,
        accessContext,
        duplicateMessage: "Generated slug already exists.",
      });
    } catch (error) {
      if (!isDuplicateSlugError(error)) {
        throw error;
      }
    }
  }

  return insertSmartlink({
    slug: `${generateSlug()}-${Date.now().toString(36).slice(-4)}`,
    name,
    fallbackUrl,
    offers: cleanOffers,
    accessContext,
    duplicateMessage: "That slug already exists.",
  });
}

export async function setSmartlinkActive(
  id: string,
  active: boolean,
  accessContext: ToolAccessContext,
) {
  const supabase = getSmartlinksClient();
  let query = supabase
    .from(smartlinksTable)
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (accessContext.role === "member") {
    query = query.eq("owner_access_code_id", accessContext.accessCodeId);
  }

  const { data, error } = await query
    .select(getSmartlinkSelectColumns())
    .maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  if (!data) {
    return null;
  }

  const offers = await listOffersForSmartlink(id);
  return mapSmartlinkRow(data as unknown as SmartlinkRow, offers);
}

export async function deleteSmartlink(id: string, accessContext: ToolAccessContext) {
  const supabase = getSmartlinksClient();
  let query = supabase
    .from(smartlinksTable)
    .delete()
    .eq("id", id);

  if (accessContext.role === "member") {
    query = query.eq("owner_access_code_id", accessContext.accessCodeId);
  }

  const { data, error } = await query.select("id").maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return Boolean(data);
}

export async function resolveSmartlinkRedirect({
  slug,
  countryCode,
  deviceType,
}: {
  slug: string;
  countryCode: string;
  deviceType: Exclude<DeviceType, "any">;
}) {
  const supabase = getSmartlinksClient();
  const normalizedSlug = slug.trim().toLowerCase();
  const normalizedCountry = normalizeCountryCode(countryCode);
  const countryAliases = normalizedCountry ? getCountryStorageAliases(normalizedCountry) : [];
  const { data: smartlink, error } = await supabase
    .from(smartlinksTable)
    .select(getSmartlinkSelectColumns())
    .eq("slug", normalizedSlug)
    .eq("active", true)
    .maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  if (!smartlink) {
    return null;
  }

  const smartlinkRow = smartlink as unknown as SmartlinkRow;

  const { data: offers, error: offersError } = await supabase
    .from(offersTable)
    .select("id, smartlink_id, offer_url, country_code, device_type, active, created_at, updated_at")
    .eq("smartlink_id", smartlinkRow.id)
    .eq("active", true);

  if (offersError) {
    throw new Error(getSupabaseErrorMessage(offersError.message));
  }

  const activeOffers = (offers ?? []) as unknown as SmartlinkOfferRow[];
  const exactCountryExactDevice = activeOffers.filter(
    (offer) =>
      normalizedCountry &&
      countryAliases.includes(normalizeStoredCountryCode(offer.country_code)) &&
      offer.device_type === deviceType,
  );
  const exactCountryAnyDevice = activeOffers.filter(
    (offer) =>
      normalizedCountry &&
      countryAliases.includes(normalizeStoredCountryCode(offer.country_code)) &&
      offer.device_type === "any",
  );
  const allCountriesExactDevice = activeOffers.filter(
    (offer) =>
      isAllCountriesOffer(offer.country_code) &&
      offer.device_type === deviceType,
  );
  const allCountriesAnyDevice = activeOffers.filter(
    (offer) =>
      isAllCountriesOffer(offer.country_code) &&
      offer.device_type === "any",
  );
  const matchingOffers =
    exactCountryExactDevice.length
      ? exactCountryExactDevice
      : exactCountryAnyDevice.length
        ? exactCountryAnyDevice
        : allCountriesExactDevice.length
          ? allCountriesExactDevice
          : allCountriesAnyDevice;

  if (!matchingOffers.length) {
    return smartlinkRow.fallback_url;
  }

  const selectedOffer = matchingOffers[getRandomIndex(matchingOffers.length)];
  return selectedOffer.offer_url;
}

function getRandomIndex(length: number) {
  if (length <= 1) {
    return 0;
  }

  return Math.floor(Math.random() * length);
}

async function insertSmartlink({
  slug,
  name,
  fallbackUrl,
  offers,
  accessContext,
  duplicateMessage,
}: {
  slug: string;
  name: string;
  fallbackUrl: string;
  offers: NormalizedSmartlinkOfferInput[];
  accessContext: ToolAccessContext;
  duplicateMessage: string;
}) {
  const supabase = getSmartlinksClient();
  const now = new Date().toISOString();
  const { data: smartlink, error } = await supabase
    .from(smartlinksTable)
    .insert({
      slug,
      name: name.trim() || null,
      fallback_url: fallbackUrl.trim(),
      active: true,
      owner_role: accessContext.role,
      owner_access_code_id:
        accessContext.role === "member" ? accessContext.accessCodeId : null,
      updated_at: now,
    })
    .select(getSmartlinkSelectColumns())
    .single();

  if (error) {
    if (isSupabaseDuplicateError(error)) {
      throw new Error(duplicateMessage);
    }

    throw new Error(getSupabaseErrorMessage(error.message));
  }

  const smartlinkRow = smartlink as unknown as SmartlinkRow;
  const { data: offerRows, error: offersError } = await supabase
    .from(offersTable)
    .insert(
      offers.map((offer) => ({
        smartlink_id: smartlinkRow.id,
        offer_url: offer.offerUrl.trim(),
        country_code: getStoredOfferCountryCode(offer.countryCode),
        device_type: offer.deviceType,
        active: true,
        updated_at: now,
      })),
    )
    .select("id, smartlink_id, offer_url, country_code, device_type, active, created_at, updated_at");

  if (offersError) {
    await supabase.from(smartlinksTable).delete().eq("id", smartlinkRow.id);
    throw new Error(getSupabaseErrorMessage(offersError.message));
  }

  return mapSmartlinkRow(
    smartlinkRow,
    ((offerRows ?? []) as unknown as SmartlinkOfferRow[]).map(mapOfferRow),
  );
}

async function listOffersForSmartlink(smartlinkId: string) {
  const supabase = getSmartlinksClient();
  const { data, error } = await supabase
    .from(offersTable)
    .select("id, smartlink_id, offer_url, country_code, device_type, active, created_at, updated_at")
    .eq("smartlink_id", smartlinkId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return ((data ?? []) as unknown as SmartlinkOfferRow[]).map(mapOfferRow);
}

function normalizeOfferInputs(offers: CreateSmartlinkOfferInput[]) {
  return offers.flatMap((offer, index) => {
    const offerUrl = typeof offer.offerUrl === "string" ? offer.offerUrl.trim() : "";
    const countryCodes = getOfferCountryCodes(offer);
    const deviceType = normalizeDeviceType(offer.deviceType);

    if (!isValidHttpUrl(offerUrl)) {
      throw new Error(`Offer ${index + 1} URL must start with http or https.`);
    }

    const storageCountryCodes = countryCodes.length ? countryCodes : [allCountriesCode];

    return storageCountryCodes.map((countryCode) => ({ offerUrl, countryCode, deviceType }));
  });
}

function getOfferCountryCodes(offer: CreateSmartlinkOfferInput) {
  const rawCodes = Array.isArray(offer.countryCodes)
    ? offer.countryCodes
    : [offer.countryCode ?? ""];
  const normalizedCodes = rawCodes
    .map((countryCode) =>
      typeof countryCode === "string" ? normalizeCountryCode(countryCode) : "",
    )
    .filter(Boolean);

  return Array.from(new Set(normalizedCodes));
}

function mapSmartlinkRow(
  row: SmartlinkRow,
  offers: SmartlinkOfferRecord[],
): SmartlinkRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name ?? "",
    fallbackUrl: row.fallback_url,
    active: row.active !== false,
    offers,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

function mapOfferRow(row: SmartlinkOfferRow): SmartlinkOfferRecord {
  return {
    id: row.id,
    offerUrl: row.offer_url,
    countryCode: normalizeStoredCountryCode(row.country_code),
    deviceType: row.device_type,
    active: row.active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

function normalizeStoredCountryCode(value: string) {
  const countryCode = value.trim().toUpperCase();

  if (!countryCode || countryCode === allCountriesCode) {
    return allCountriesCode;
  }

  return normalizeCountryCode(countryCode) || countryCode;
}

function getStoredOfferCountryCode(value: string) {
  return normalizeStoredCountryCode(value);
}

function isAllCountriesOffer(value: string) {
  return normalizeStoredCountryCode(value) === allCountriesCode;
}

function getSmartlinksClient() {
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    throw new Error("Supabase is not configured for Smartlink Creator persistence.");
  }

  return supabase;
}

function getSmartlinkSelectColumns() {
  return "id, slug, name, fallback_url, active, owner_access_code_id, owner_role, created_at, updated_at";
}

function normalizeCountryCode(value: string) {
  return normalizeAppCountryCode(value);
}

function normalizeDeviceType(value: string): DeviceType {
  return value === "wap" || value === "web" ? value : "any";
}

function generateSlug() {
  return Math.random().toString(36).slice(2, 8);
}

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function getSupabaseErrorMessage(message: string) {
  const normalizedMessage = message.toLowerCase();

  if (
    normalizedMessage.includes(`relation "${smartlinksTable}" does not exist`) ||
    normalizedMessage.includes(`relation "${offersTable}" does not exist`)
  ) {
    return "Supabase smartlink tables are missing.";
  }

  return message;
}

function isDuplicateSlugError(error: unknown) {
  return error instanceof Error && error.message.includes("already exists");
}

function isSupabaseDuplicateError(error: { code?: string; message?: string }) {
  return error.code === "23505" || error.message?.toLowerCase().includes("duplicate key");
}
