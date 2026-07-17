import { NextResponse } from "next/server";
import { requireToolAccessContext } from "@/lib/access/toolAuthorization";
import { createSmartlink, listSmartlinks } from "@/lib/smartlink-creator/store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "smartlink-creator");

    if (!accessContext) {
      return unauthorized();
    }

    const smartlinks = await listSmartlinks(accessContext);
    return NextResponse.json({ success: true, smartlinks });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to load smartlinks.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "smartlink-creator");

    if (!accessContext) {
      return unauthorized();
    }

    const body = (await request.json()) as {
      name?: unknown;
      customSlug?: unknown;
      fallbackUrl?: unknown;
      offers?: unknown;
    };
    const smartlink = await createSmartlink({
      name: typeof body.name === "string" ? body.name.trim() : "",
      customSlug: typeof body.customSlug === "string" ? body.customSlug.trim() : "",
      fallbackUrl: typeof body.fallbackUrl === "string" ? body.fallbackUrl.trim() : "",
      accessContext,
      offers: Array.isArray(body.offers)
        ? body.offers.map((offer) => {
            const row = offer && typeof offer === "object" ? offer as Record<string, unknown> : {};
            return {
              offerUrl: typeof row.offerUrl === "string" ? row.offerUrl.trim() : "",
              countryCode: typeof row.countryCode === "string" ? row.countryCode.trim() : "",
              countryCodes: Array.isArray(row.countryCodes)
                ? row.countryCodes.filter((countryCode): countryCode is string =>
                    typeof countryCode === "string",
                  )
                : undefined,
              deviceType: normalizeDeviceType(row.deviceType),
            };
          })
        : [],
    });

    return NextResponse.json({ success: true, smartlink }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unable to create smartlink.",
      },
      { status: 400 },
    );
  }
}

function normalizeDeviceType(value: unknown) {
  return value === "wap" || value === "web" ? value : "any";
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: "Smartlink Creator access required." },
    { status: 401 },
  );
}
