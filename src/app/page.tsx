"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAccess } from "@/components/AccessGate";
import { isToolAllowed } from "@/lib/access/tools";

const defaultToolPath = "/analyzer";
const fallbackToolPaths = [
  { id: "smartlink-analyzer", path: "/analyzer" },
  { id: "smartlink-creator", path: "/smartlink-creator" },
  { id: "identity-studio", path: "/identity-studio" },
  { id: "proxy-generator", path: "/proxy-generator" },
  { id: "utm-builder", path: "/utm-builder" },
  { id: "link-shortener", path: "/link-shortener" },
  { id: "twofa-vault", path: "/twofa-vault" },
];

export default function Home() {
  const router = useRouter();
  const { session } = useAccess();

  useEffect(() => {
    const firstAllowedPath =
      fallbackToolPaths.find((tool) =>
        isToolAllowed(session.allowedTools, tool.id),
      )?.path || defaultToolPath;

    router.replace(firstAllowedPath);
  }, [router, session.allowedTools]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--toolkit-bg)] px-6 text-slate-600">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl shadow-slate-200/70">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-emerald-700">
          RKB Toolkit
        </p>
        <h1 className="mt-3 text-2xl font-black text-slate-950">
          Opening your workspace
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Taking you to your first available tool.
        </p>
      </div>
    </main>
  );
}
