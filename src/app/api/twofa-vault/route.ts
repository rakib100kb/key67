import { NextResponse } from "next/server";
import { requireToolAccessContext } from "@/lib/access/toolAuthorization";
import {
  createTwofaEntry,
  listTwofaEntries,
} from "@/lib/twofa-vault/store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "twofa-vault");

    if (!accessContext) {
      return unauthorized();
    }

    const entries = await listTwofaEntries(accessContext);
    return NextResponse.json({ success: true, entries });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Unable to load 2FA entries.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "twofa-vault");

    if (!accessContext) {
      return unauthorized();
    }

    if (accessContext.role !== "owner") {
      return ownerOnly();
    }

    const body = (await request.json()) as Record<string, unknown>;
    const entry = await createTwofaEntry(accessContext, {
      accountName: body.accountName,
      networkName: body.networkName,
      networkLink: body.networkLink,
      loginUsername: body.loginUsername,
      loginPassword: body.loginPassword,
      totpSecret: body.totpSecret,
      active: body.active,
    });

    return NextResponse.json({ success: true, entry }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Unable to create 2FA entry.",
      },
      { status: 400 },
    );
  }
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: "2FA Vault access required." },
    { status: 401 },
  );
}

function ownerOnly() {
  return NextResponse.json(
    { success: false, error: "Owner access required to manage Account Vault entries." },
    { status: 403 },
  );
}
