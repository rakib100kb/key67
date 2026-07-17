import { createClient } from "@supabase/supabase-js";
import type { ToolAccessContext } from "@/lib/access/toolAuthorization";

export type ShortLinkRecord = {
  id: string;
  slug: string;
  longUrl: string;
  title: string;
  tag: string;
  enabled: boolean;
  clickCount: number;
  createdAt: string;
  updatedAt: string;
};

type ShortLinkRow = {
  id: string;
  slug: string;
  target_url: string;
  title: string | null;
  tag: string | null;
  clicks: number | null;
  active: boolean | null;
  owner_access_code_id: string | null;
  owner_role: "owner" | "member";
  created_at: string;
  updated_at: string;
};

const tableName = "short_links";
const slugPattern = /^[a-zA-Z0-9_-]+$/;

export async function listShortLinks(accessContext: ToolAccessContext) {
  const supabase = getShortLinksClient();
  let query = supabase
    .from(tableName)
    .select(getShortLinkSelectColumns())
    .order("created_at", { ascending: false });

  if (accessContext.role === "member") {
    query = query.eq("owner_access_code_id", accessContext.accessCodeId);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return ((data ?? []) as unknown as ShortLinkRow[]).map(mapShortLinkRow);
}

export async function createShortLink({
  longUrl,
  customSlug,
  title,
  tag,
  accessContext,
}: {
  longUrl: string;
  customSlug: string;
  title: string;
  tag: string;
  accessContext: ToolAccessContext;
}) {
  if (!isValidHttpUrl(longUrl)) {
    throw new Error("Long URL must start with http or https.");
  }

  const normalizedCustomSlug = customSlug.trim().toLowerCase();

  if (normalizedCustomSlug && !slugPattern.test(normalizedCustomSlug)) {
    throw new Error("Slug can use letters, numbers, dashes, and underscores.");
  }

  if (normalizedCustomSlug) {
    return insertShortLink({
      slug: normalizedCustomSlug,
      longUrl,
      title,
      tag,
      accessContext,
      duplicateMessage: "That slug already exists.",
    });
  }

  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      return await insertShortLink({
        slug: generateSlug(),
        longUrl,
        title,
        tag,
        accessContext,
        duplicateMessage: "Generated slug already exists.",
      });
    } catch (error) {
      if (!isDuplicateSlugError(error)) {
        throw error;
      }
    }
  }

  return insertShortLink({
    slug: `${generateSlug()}-${Date.now().toString(36).slice(-4)}`,
    longUrl,
    title,
    tag,
    accessContext,
    duplicateMessage: "That slug already exists.",
  });
}

export async function setShortLinkEnabled(
  id: string,
  enabled: boolean,
  accessContext: ToolAccessContext,
) {
  const supabase = getShortLinksClient();
  let query = supabase
    .from(tableName)
    .update({ active: enabled, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (accessContext.role === "member") {
    query = query.eq("owner_access_code_id", accessContext.accessCodeId);
  }

  const { data, error } = await query
    .select(getShortLinkSelectColumns())
    .maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return data ? mapShortLinkRow(data as unknown as ShortLinkRow) : null;
}

export async function deleteShortLink(id: string, accessContext: ToolAccessContext) {
  const supabase = getShortLinksClient();
  let query = supabase
    .from(tableName)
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

export async function getActiveShortLinkAndIncrement(slug: string) {
  const supabase = getShortLinksClient();
  const normalizedSlug = slug.trim().toLowerCase();
  const { data, error } = await supabase
    .from(tableName)
    .select(getShortLinkSelectColumns())
    .eq("slug", normalizedSlug)
    .eq("active", true)
    .maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  if (!data) {
    return null;
  }

  const linkRow = data as unknown as ShortLinkRow;
  const nextClicks = Number(linkRow.clicks) + 1 || 1;
  const { error: updateError } = await supabase
    .from(tableName)
    .update({ clicks: nextClicks, updated_at: new Date().toISOString() })
    .eq("id", linkRow.id);

  if (updateError) {
    console.error("[Link Shortener] Failed to increment click count", updateError);
  }

  return mapShortLinkRow({ ...linkRow, clicks: nextClicks });
}

async function insertShortLink({
  slug,
  longUrl,
  title,
  tag,
  accessContext,
  duplicateMessage,
}: {
  slug: string;
  longUrl: string;
  title: string;
  tag: string;
  accessContext: ToolAccessContext;
  duplicateMessage: string;
}) {
  const supabase = getShortLinksClient();
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from(tableName)
    .insert({
      slug,
      target_url: longUrl.trim(),
      title: title.trim() || null,
      tag: tag.trim() || null,
      clicks: 0,
      active: true,
      owner_role: accessContext.role,
      owner_access_code_id:
        accessContext.role === "member" ? accessContext.accessCodeId : null,
      updated_at: now,
    })
    .select(getShortLinkSelectColumns())
    .single();

  if (error) {
    if (isSupabaseDuplicateError(error)) {
      throw new Error(duplicateMessage);
    }

    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return mapShortLinkRow(data as unknown as ShortLinkRow);
}

function mapShortLinkRow(row: ShortLinkRow): ShortLinkRecord {
  return {
    id: row.id,
    slug: row.slug,
    longUrl: row.target_url,
    title: row.title ?? "",
    tag: row.tag ?? "",
    enabled: row.active !== false,
    clickCount: Number(row.clicks) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  };
}

function getShortLinksClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for Link Shortener storage.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getShortLinkSelectColumns() {
  return "id, slug, target_url, title, tag, clicks, active, owner_access_code_id, owner_role, created_at, updated_at";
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
  if (message.toLowerCase().includes(`relation "${tableName}" does not exist`)) {
    return "Supabase table short_links is missing.";
  }

  return message;
}

function isDuplicateSlugError(error: unknown) {
  return error instanceof Error && error.message.includes("already exists");
}

function isSupabaseDuplicateError(error: { code?: string; message?: string }) {
  return error.code === "23505" || error.message?.toLowerCase().includes("duplicate key");
}
