import { NextResponse } from "next/server";
import { requireToolAccessContext } from "@/lib/access/toolAuthorization";
import {
  deleteTwofaEntry,
  updateTwofaEntry,
} from "@/lib/twofa-vault/store";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const accessContext = await requireToolAccessContext(request, "twofa-vault");

    if (!accessContext) {
      return unauthorized();
    }

    if (accessContext.role !== "owner") {
      return ownerOnly();
    }

    const body = (await request.json()) as Record<string, unknown>;
    const entry = await updateTwofaEntry(params.id, accessContext, {
      accountName: body.accountName,
      networkName: body.networkName,
      networkLink: body.networkLink,
      loginUsername: body.loginUsername,
      loginPassword: body.loginPassword,
      totpSecret: body.totpSecret,
      active: body.active,
    });

    if (!entry) {
      return NextResponse.json(
        { success: false, error: "2FA entry not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, entry });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Unable to update 2FA entry.",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } },
) {
  try {
    const accessContext = await requireToolAccessContext(request, "twofa-vault");

    if (!accessContext) {
      return unauthorized();
    }

    if (accessContext.role !== "owner") {
      return ownerOnly();
    }

    const deleted = await deleteTwofaEntry(params.id, accessContext);

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "2FA entry not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "Unable to delete 2FA entry.",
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
