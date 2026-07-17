import { NextResponse } from "next/server";
import { normalizeAppCountryCode } from "@/lib/countries/isoCountries";
import { resolveSmartlinkRedirect } from "@/lib/smartlink-creator/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: { slug: string };
};

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const targetUrl = await resolveSmartlinkRedirect({
      slug: params.slug,
      countryCode: detectCountryCode(request),
      deviceType: detectDeviceType(request),
    });

    if (!targetUrl) {
      return unavailableResponse();
    }

    const response = NextResponse.redirect(targetUrl, 302);
    response.headers.set("cache-control", "no-store, max-age=0");
    return response;
  } catch (error) {
    console.error("[Smartlink Creator] Redirect failed", error);
    return unavailableResponse();
  }
}

function detectCountryCode(request: Request) {
  const headers = request.headers;
  const rawCountry =
    headers.get("cf-ipcountry") ||
    headers.get("x-vercel-ip-country") ||
    headers.get("x-country-code") ||
    "";
  return normalizeAppCountryCode(rawCountry);
}

function detectDeviceType(request: Request): "wap" | "web" {
  const userAgent = request.headers.get("user-agent") || "";
  return /android|blackberry|ipad|iphone|ipod|kindle|mobile|opera mini|tablet|webos/i.test(
    userAgent,
  )
    ? "wap"
    : "web";
}

function unavailableResponse() {
  return new NextResponse(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Smartlink unavailable</title>
    <style>
      body {
        min-height: 100vh;
        margin: 0;
        display: grid;
        place-items: center;
        background: #020617;
        color: #f8fafc;
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      main {
        width: min(92vw, 34rem);
        border: 1px solid #1e293b;
        border-radius: 0.75rem;
        background: rgba(15, 23, 42, 0.86);
        padding: 2rem;
        text-align: center;
      }
      p {
        color: #cbd5e1;
        line-height: 1.6;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>This link is unavailable</h1>
      <p>The link may not exist, or it may be inactive.</p>
    </main>
  </body>
</html>`,
    {
      status: 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
      },
    },
  );
}
