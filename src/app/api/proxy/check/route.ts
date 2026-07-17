import { NextResponse } from "next/server";
import {
  checkParsedProxy,
  parseProxy,
  validateProxyTarget,
} from "@/lib/proxy/checkProxy";

export const runtime = "nodejs";

type ProxyCheckRequest = {
  proxy?: unknown;
};

const rateLimitWindowMs = 60_000;
const rateLimitMaxRequests = 20;
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const requestStartedAt = Date.now();
  console.info("[Runtime] /api/proxy/check started", { requestId });

  const json = (body: unknown, init?: ResponseInit) => {
    const status = init?.status || 200;
    console.info("[Runtime] /api/proxy/check completed", {
      requestId,
      status,
      durationMs: Date.now() - requestStartedAt,
    });
    return NextResponse.json(body, init);
  };

  if (!checkRateLimit(getClientIp(request))) {
    return json(
      { working: false, error: "Too many proxy checks. Try again in a minute." },
      { status: 429 },
    );
  }

  let body: ProxyCheckRequest;

  try {
    body = (await request.json()) as ProxyCheckRequest;
  } catch {
    return json(
      { working: false, error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const proxyValue = typeof body.proxy === "string" ? body.proxy.trim() : "";

  if (!proxyValue) {
    return json(
      { working: false, error: "Proxy is required." },
      { status: 400 },
    );
  }

  const parsedProxy = parseProxy(proxyValue);

  if (!parsedProxy) {
    return json(
      { working: false, error: "Proxy format is invalid or unsupported." },
      { status: 400 },
    );
  }

  const safetyError = await validateProxyTarget(parsedProxy.hostname);

  if (safetyError) {
    return json(
      { working: false, error: safetyError },
      { status: 400 },
    );
  }

  return json(await checkParsedProxy(parsedProxy));
}

function getClientIp(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  return forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function checkRateLimit(ip: string) {
  const now = Date.now();

  for (const [key, bucket] of Array.from(rateLimitStore.entries())) {
    if (bucket.resetAt <= now) {
      rateLimitStore.delete(key);
    }
  }

  const bucket = rateLimitStore.get(ip);

  if (!bucket || bucket.resetAt <= now) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + rateLimitWindowMs });
    return true;
  }

  if (bucket.count >= rateLimitMaxRequests) {
    return false;
  }

  bucket.count += 1;
  return true;
}
