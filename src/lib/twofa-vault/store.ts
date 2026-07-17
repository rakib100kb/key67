import { createClient } from "@supabase/supabase-js";
import type { ToolAccessContext } from "@/lib/access/toolAuthorization";
import { generateTotpCode } from "@/lib/twofa-vault/totp";

export type TwofaVaultEntry = {
  id: string;
  accountName: string;
  networkName: string;
  networkLink: string;
  loginUsername: string;
  loginPassword: string;
  active: boolean;
  hasTotpSecret: boolean;
  code: string;
  secondsRemaining: number;
  createdAt: string;
  updatedAt: string;
  error?: string;
};

export type TwofaVaultInput = {
  accountName?: unknown;
  networkName?: unknown;
  networkLink?: unknown;
  loginUsername?: unknown;
  loginPassword?: unknown;
  totpSecret?: unknown;
  active?: unknown;
};

type TwofaVaultRow = {
  id: string;
  owner_access_code_id: string | null;
  owner_role: "owner" | "member";
  account_name: string;
  network_name: string;
  network_link: string | null;
  login_username: string;
  login_password: string | null;
  totp_secret: string | null;
  active: boolean | null;
  created_at: string;
  updated_at: string;
};

const tableName = "twofa_vault_entries";

export async function listTwofaEntries(accessContext: ToolAccessContext) {
  const supabase = getTwofaVaultClient();
  let query = supabase
    .from(tableName)
    .select(getTwofaVaultSelectColumns())
    .order("created_at", { ascending: false });

  if (accessContext.role === "member") {
    query = query.or(
      `and(owner_role.eq.owner,owner_access_code_id.is.null),and(owner_role.eq.member,owner_access_code_id.eq.${accessContext.accessCodeId})`,
    );
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return ((data ?? []) as unknown as TwofaVaultRow[]).map(mapTwofaVaultRow);
}

export async function createTwofaEntry(
  accessContext: ToolAccessContext,
  input: TwofaVaultInput,
) {
  const values = sanitizeCreateInput(input);
  const now = new Date().toISOString();

  if (values.totpSecret) {
    validateTotpSecret(values.totpSecret);
  }

  const { data, error } = await getTwofaVaultClient()
    .from(tableName)
    .insert({
      owner_role: accessContext.role,
      owner_access_code_id:
        accessContext.role === "member" ? accessContext.accessCodeId : null,
      account_name: values.accountName,
      network_name: values.networkName,
      network_link: values.networkLink || null,
      login_username: values.loginUsername,
      login_password: values.loginPassword || null,
      totp_secret: values.totpSecret || null,
      active: values.active,
      updated_at: now,
    })
    .select(getTwofaVaultSelectColumns())
    .single();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return mapTwofaVaultRow(data as unknown as TwofaVaultRow);
}

export async function updateTwofaEntry(
  id: string,
  accessContext: ToolAccessContext,
  input: TwofaVaultInput,
) {
  const values = sanitizeUpdateInput(input);

  if (values.totp_secret) {
    validateTotpSecret(values.totp_secret);
  }

  let query = getTwofaVaultClient()
    .from(tableName)
    .update({
      ...values,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (accessContext.role === "member") {
    query = query
      .eq("owner_role", "member")
      .eq("owner_access_code_id", accessContext.accessCodeId);
  }

  const { data, error } = await query
    .select(getTwofaVaultSelectColumns())
    .maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return data ? mapTwofaVaultRow(data as unknown as TwofaVaultRow) : null;
}

export async function deleteTwofaEntry(id: string, accessContext: ToolAccessContext) {
  let query = getTwofaVaultClient().from(tableName).delete().eq("id", id);

  if (accessContext.role === "member") {
    query = query
      .eq("owner_role", "member")
      .eq("owner_access_code_id", accessContext.accessCodeId);
  }

  const { data, error } = await query.select("id").maybeSingle();

  if (error) {
    throw new Error(getSupabaseErrorMessage(error.message));
  }

  return Boolean(data);
}

function mapTwofaVaultRow(row: TwofaVaultRow): TwofaVaultEntry {
  if (!row.totp_secret) {
    return {
      id: row.id,
      accountName: row.account_name,
      networkName: row.network_name,
      networkLink: row.network_link ?? "",
      loginUsername: row.login_username,
      loginPassword: row.login_password ?? "",
      active: row.active !== false,
      hasTotpSecret: false,
      code: "------",
      secondsRemaining: 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  try {
    const totp = generateTotpCode(row.totp_secret);

    return {
      id: row.id,
      accountName: row.account_name,
      networkName: row.network_name,
      networkLink: row.network_link ?? "",
      loginUsername: row.login_username,
      loginPassword: row.login_password ?? "",
      active: row.active !== false,
      hasTotpSecret: true,
      code: totp.code,
      secondsRemaining: totp.secondsRemaining,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch (error) {
    return {
      id: row.id,
      accountName: row.account_name,
      networkName: row.network_name,
      networkLink: row.network_link ?? "",
      loginUsername: row.login_username,
      loginPassword: row.login_password ?? "",
      active: row.active !== false,
      hasTotpSecret: true,
      code: "------",
      secondsRemaining: 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      error: error instanceof Error ? error.message : "Invalid TOTP secret.",
    };
  }
}

function sanitizeCreateInput(input: TwofaVaultInput) {
  const accountName = normalizeText(input.accountName);
  const networkName = normalizeText(input.networkName);
  const networkLink = normalizeText(input.networkLink);
  const loginUsername = normalizeText(input.loginUsername);
  const loginPassword = normalizeText(input.loginPassword);
  const totpSecret = normalizeText(input.totpSecret);

  if (!accountName) {
    throw new Error("Account name is required.");
  }

  if (!networkName) {
    throw new Error("Network name is required.");
  }

  if (!loginUsername) {
    throw new Error("Login email or username is required.");
  }

  return {
    accountName,
    networkName,
    networkLink,
    loginUsername,
    loginPassword,
    totpSecret,
    active: input.active === false ? false : true,
  };
}

function sanitizeUpdateInput(input: TwofaVaultInput) {
  const values: {
    account_name?: string;
    network_name?: string;
    network_link?: string | null;
    login_username?: string;
    login_password?: string | null;
    totp_secret?: string | null;
    active?: boolean;
  } = {};
  const accountName = normalizeOptionalText(input.accountName);
  const networkName = normalizeOptionalText(input.networkName);
  const networkLink = normalizeOptionalText(input.networkLink);
  const loginUsername = normalizeOptionalText(input.loginUsername);
  const loginPassword = normalizeOptionalText(input.loginPassword);
  const totpSecret = normalizeOptionalText(input.totpSecret);

  if (accountName !== undefined) {
    if (!accountName) throw new Error("Account name is required.");
    values.account_name = accountName;
  }

  if (networkName !== undefined) {
    if (!networkName) throw new Error("Network name is required.");
    values.network_name = networkName;
  }

  if (networkLink !== undefined) {
    values.network_link = networkLink || null;
  }

  if (loginUsername !== undefined) {
    if (!loginUsername) throw new Error("Login email or username is required.");
    values.login_username = loginUsername;
  }

  if (loginPassword !== undefined) {
    values.login_password = loginPassword || null;
  }

  if (totpSecret !== undefined) {
    values.totp_secret = totpSecret || null;
  }

  if (typeof input.active === "boolean") {
    values.active = input.active;
  }

  return values;
}

function validateTotpSecret(secret: string) {
  generateTotpCode(secret);
}

function normalizeText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeOptionalText(value: unknown) {
  return typeof value === "string" ? value.trim() : undefined;
}

function getTwofaVaultClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is required for 2FA Vault persistence.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getTwofaVaultSelectColumns() {
  return "id, owner_access_code_id, owner_role, account_name, network_name, network_link, login_username, login_password, totp_secret, active, created_at, updated_at";
}

function getSupabaseErrorMessage(message: string) {
  if (message.toLowerCase().includes(`relation "${tableName}" does not exist`)) {
    return "Supabase table twofa_vault_entries is missing.";
  }

  return message;
}
