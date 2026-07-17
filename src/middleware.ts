import { NextRequest, NextResponse } from "next/server";

const trackingDomain = "go.trklane.xyz";
const loggedPaths = new Set([
  "/",
  "/analyzer",
  "/proxy-generator",
  "/api/access/verify",
  "/api/license/session",
  "/api/proxy/check",
  "/favicon.ico",
]);

export function middleware(request: NextRequest) {
  const host = getRequestHost(request);
  const pathname = request.nextUrl.pathname;
  const requestId = loggedPaths.has(pathname) ? crypto.randomUUID() : "";

  if (host !== trackingDomain) {
    return withRuntimeMarker(request, NextResponse.next(), requestId);
  }

  if (pathname.startsWith("/s/") || pathname.startsWith("/r/")) {
    return withRuntimeMarker(request, NextResponse.next(), requestId);
  }

  return withRuntimeMarker(request, new NextResponse("Not Found", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  }), requestId);
}

function getRequestHost(request: NextRequest) {
  return (request.headers.get("host") || request.headers.get("x-forwarded-host") || "")
    .split(",")[0]
    .trim()
    .split(":")[0]
    .toLowerCase();
}

function withRuntimeMarker(
  request: NextRequest,
  response: NextResponse,
  requestId: string,
) {
  if (!requestId) {
    return response;
  }

  console.info("[Runtime] Request received", {
    requestId,
    method: request.method,
    pathname: request.nextUrl.pathname,
  });
  response.headers.set("x-rkb-runtime-request-id", requestId);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
