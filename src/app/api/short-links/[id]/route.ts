import { NextResponse } from "next/server";
import { requireToolAccessContext } from "@/lib/access/toolAuthorization";
import { deleteShortLink, setShortLinkEnabled } from "@/lib/link-shortener/store";

export const runtime = "nodejs";

type RouteContext = {
  params: { id: string };
};

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const accessContext = await requireToolAccessContext(request, "link-shortener");

    if (!accessContext) {
      return unauthorized();
    }

    const body = (await request.json()) as { enabled?: unknown };

    if (typeof body.enabled !== "boolean") {
      return NextResponse.json(
        { success: false, error: "Enabled status is required." },
        { status: 400 },
      );
    }

    const link = await setShortLinkEnabled(params.id, body.enabled, accessContext);

    if (!link) {
      return NextResponse.json(
        { success: false, error: "Short link not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, link });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to update short link.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const accessContext = await requireToolAccessContext(_request, "link-shortener");

    if (!accessContext) {
      return unauthorized();
    }

    const deleted = await deleteShortLink(params.id, accessContext);

    if (!deleted) {
      return NextResponse.json(
        { success: false, error: "Short link not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to delete short link.",
      },
      { status: 500 },
    );
  }
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: "Link Shortener access required." },
    { status: 401 },
  );
}
