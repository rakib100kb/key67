import { NextResponse } from "next/server";
import { requireToolAccessContext } from "@/lib/access/toolAuthorization";
import {
  getAnalyzerSettings,
  upsertAnalyzerSettings,
} from "@/lib/analyzer-settings/store";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "smartlink-analyzer");

    if (!accessContext) {
      return unauthorized();
    }

    const settings = await getAnalyzerSettings(accessContext);
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to load Analyzer settings.",
      },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const accessContext = await requireToolAccessContext(request, "smartlink-analyzer");

    if (!accessContext) {
      return unauthorized();
    }

    const body = (await request.json()) as Record<string, unknown>;
    const settings = await upsertAnalyzerSettings(accessContext, {
      proxyMode: body.proxyMode,
      manualProxy: body.manualProxy,
      countryProxyVault: body.countryProxyVault,
      countryMode: body.countryMode,
      singleCountry: body.singleCountry,
      selectedCountries: body.selectedCountries,
      testMode: body.testMode,
      attempts: body.attempts,
      missingProxyBehavior: body.missingProxyBehavior,
      delayBetweenAttempts: body.delayBetweenAttempts,
      waitAfterPageLoad: body.waitAfterPageLoad,
      ctaClickDelay: body.ctaClickDelay,
    });

    return NextResponse.json({ success: true, settings });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to save Analyzer settings.",
      },
      { status: 400 },
    );
  }
}

function unauthorized() {
  return NextResponse.json(
    { success: false, error: "Smartlink Analyzer access required." },
    { status: 401 },
  );
}
