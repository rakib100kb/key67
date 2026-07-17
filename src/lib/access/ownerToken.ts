import { createHmac, timingSafeEqual } from "crypto";

type OwnerTokenPayload = {
  role: "owner";
  issuedAt: number;
  expiresAt: number;
};

const tokenDurationMs = 12 * 60 * 60 * 1000;

export function createOwnerToken() {
  const now = Date.now();
  const payload: OwnerTokenPayload = {
    role: "owner",
    issuedAt: now,
    expiresAt: now + tokenDurationMs,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encodedPayload);

  return `${encodedPayload}.${signature}`;
}

export function verifyOwnerToken(token: string) {
  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature) {
    return false;
  }

  const expectedSignature = signPayload(encodedPayload);

  if (!safeEqual(signature, expectedSignature)) {
    return false;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as OwnerTokenPayload;

    return payload.role === "owner" && payload.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export function requireOwnerToken(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";

  return verifyOwnerToken(token);
}

function signPayload(payload: string) {
  const secret = process.env.OWNER_ACCESS_CODE;

  if (!secret) {
    return "";
  }

  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function base64UrlEncode(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}
