import { NextResponse } from "next/server";
import { getActiveShortLinkAndIncrement } from "@/lib/link-shortener/store";

export const runtime = "nodejs";

type RouteContext = {
  params: { slug: string };
};

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const link = await getActiveShortLinkAndIncrement(params.slug);

    if (!link) {
      return notFoundResponse();
    }

    return NextResponse.redirect(link.longUrl, 302);
  } catch (error) {
    console.error("[Link Shortener] Redirect lookup failed", error);
    return notFoundResponse();
  }
}

function notFoundResponse() {
  return new NextResponse("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
