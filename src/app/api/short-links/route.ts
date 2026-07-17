import { NextResponse } from "next/server";
import { requireToolAccessContext } from "@/lib/access/toolAuthorization";
import { createShortLink, listShortLinks } from "@/lib/link-shortener/store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "link-shortener");

    if (!accessContext) {
      return unauthorized();
    }

    const links = await listShortLinks(accessContext);
    return NextResponse.json({ success: true, links });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to load short links.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "link-shortener");

    if (!accessContext) {
      return unauthorized();
    }

    const body = (await request.json()) as {
      longUrl?: unknown;
      customSlug?: unknown;
      title?: unknown;
      tag?: unknown;
    };
    const link = await createShortLink({
      longUrl: typeof body.longUrl === "string" ? body.longUrl.trim() : "",
      customSlug: typeof body.customSlug === "string" ? body.customSlug.trim() : "",
      title: typeof body.title === "string" ? body.title.trim() : "",
      tag: typeof body.tag === "string" ? body.tag.trim() : "",
      accessContext,
    });

    return NextResponse.json({ success: true, link }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to create short link.",
      },
      { status: 400 },
    );
  }
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: "Link Shortener access required." },
    { status: 401 },
  );
}
