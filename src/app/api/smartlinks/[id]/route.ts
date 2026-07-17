import { NextResponse } from "next/server";
import { requireToolAccessContext } from "@/lib/access/toolAuthorization";
import { deleteSmartlink, setSmartlinkActive } from "@/lib/smartlink-creator/store";

export const runtime = "nodejs";

type RouteContext = {
  params: { id: string };
};

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const accessContext = await requireToolAccessContext(request, "smartlink-creator");

    if (!accessContext) {
      return unauthorized();
    }

    const body = (await request.json()) as { active?: unknown };

    if (typeof body.active !== "boolean") {
      return NextResponse.json(
        { success: false, error: "Active status is required." },
        { status: 400 },
      );
    }

    const smartlink = await setSmartlinkActive(params.id, body.active, accessContext);

    if (!smartlink) {
      return NextResponse.json(
        { success: false, error: "Smartlink not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, smartlink });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to update smartlink.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const accessContext = await requireToolAccessContext(request, "smartlink-creator");

    if (!accessContext) {
      return unauthorized();
    }

    const deleted = await deleteSmartlink(params.id, accessContext);

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Smartlink not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to delete smartlink.",
      },
      { status: 500 },
    );
  }
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: "Smartlink Creator access required." },
    { status: 401 },
  );
}
