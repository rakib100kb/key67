"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { AccessSession } from "@/components/AccessGate";
import { affiliateTools, isToolHidden } from "@/lib/access/tools";

type SidebarNavProps = {
  session: AccessSession;
  isAllowed: (toolId: string) => boolean;
};

type NavItem = {
  id: string;
  label: string;
  path: string;
  shortLabel: string;
  icon: string;
};

const collapsedStorageKey = "affiliate_toolkit_sidebar_collapsed";
const mainToolIds = [
  "smartlink-analyzer",
  "smartlink-creator",
  "smartlink-library",
  "identity-studio",
  "proxy-generator",
  "utm-builder",
  "link-shortener",
  "twofa-vault",
];

const navShortLabels: Record<string, string> = {
  "smartlink-analyzer": "SA",
  "smartlink-creator": "SC",
  "smartlink-library": "SL",
  "identity-studio": "IS",
  "proxy-generator": "PG",
  "utm-builder": "UTM",
  "link-shortener": "LS",
  "twofa-vault": "AV",
  "owner-panel": "OP",
};

const navIcons: Record<string, string> = {
  "smartlink-analyzer": "🔎",
  "smartlink-creator": "🔗",
  "identity-studio": "👤",
  "proxy-generator": "🌍",
  "utm-builder": "🏷️",
  "link-shortener": "✂️",
  "twofa-vault": "🔐",
  "owner-panel": "⚙️",
};

export function SidebarNav({ session, isAllowed }: SidebarNavProps) {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  useEffect(() => {
    try {
      const storedCollapsed =
        window.localStorage.getItem(collapsedStorageKey) === "true";
      setIsCollapsed(storedCollapsed);
      document.documentElement.style.setProperty(
        "--toolkit-sidebar-width",
        storedCollapsed ? "6rem" : "18rem",
      );
    } catch {
      setIsCollapsed(false);
    }
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--toolkit-sidebar-width",
      isCollapsed ? "6rem" : "18rem",
    );
  }, [isCollapsed]);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  const navSections = useMemo(() => {
    return {
      main: mainToolIds
        .map((toolId) => getNavItem(toolId))
        .filter((item): item is NavItem => Boolean(item)),
      admin:
        session.role === "owner"
          ? [getNavItem("owner-panel")].filter(
              (item): item is NavItem => Boolean(item),
            )
          : [],
    };

    function getNavItem(toolId: string) {
      if (toolId === "smartlink-library") {
        return isAllowed("smartlink-creator")
          ? {
              id: toolId,
              label: "Smartlink Library",
              path: "/smartlink-library",
              shortLabel: navShortLabels[toolId],
              icon: navIcons[toolId] || "â€¢",
            }
          : null;
      }

      const tool = affiliateTools.find((item) => item.id === toolId);

      if (!tool || isToolHidden(tool.id) || !isAllowed(tool.id)) {
        return null;
      }

      return {
        id: tool.id,
        label: tool.label,
        path: tool.path,
        shortLabel: navShortLabels[tool.id] || tool.label.slice(0, 2),
        icon: navIcons[tool.id] || "•",
      };
    }
  }, [isAllowed, session.role]);

  function toggleCollapsed() {
    setIsCollapsed((current) => {
      const nextValue = !current;
      window.localStorage.setItem(collapsedStorageKey, String(nextValue));
      document.documentElement.style.setProperty(
        "--toolkit-sidebar-width",
        nextValue ? "6rem" : "18rem",
      );
      return nextValue;
    });
  }

  function isItemActive(item: NavItem) {
    return pathname === item.path || pathname.startsWith(`${item.path}/`);
  }

  function renderNavItem(item: NavItem) {
    const isActive = isItemActive(item);

    return (
      <Link
        key={item.id}
        href={item.path}
        onClick={() => setIsMobileOpen(false)}
        title={item.label}
        className={`group flex min-h-12 items-center gap-3 rounded-2xl border px-3 text-sm font-semibold transition ${
          isCollapsed ? "lg:justify-center lg:px-2" : ""
        } ${
          isActive
            ? "border-emerald-200 bg-emerald-600 text-white shadow-lg shadow-emerald-200/70"
            : "border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-950"
        }`}
      >
        <span
          className={`inline-flex h-8 min-w-8 items-center justify-center rounded-xl text-xs font-black transition ${
            isActive
              ? "bg-white/20 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-400 group-hover:border-emerald-200 group-hover:text-emerald-700"
          }`}
          aria-hidden="true"
        >
          <span className="text-base leading-none">{item.icon}</span>
          <span className="sr-only">{item.shortLabel}</span>
        </span>
        <span className={isCollapsed ? "lg:hidden" : ""}>{item.label}</span>
      </Link>
    );
  }

  function SectionLabel({ children }: { children: string }) {
    return (
      <p
        className={`px-3 pt-3 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500 ${
          isCollapsed ? "lg:px-0 lg:text-center lg:tracking-normal" : ""
        }`}
      >
        {children}
      </p>
    );
  }

  return (
    <>
      <div className="fixed left-0 top-0 z-40 flex h-14 w-full items-center justify-between border-b border-slate-200 bg-white/95 px-4 text-slate-950 shadow-lg shadow-slate-200/70 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setIsMobileOpen(true)}
          className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-lg font-black text-slate-700 transition hover:bg-slate-50"
          aria-label="Open navigation menu"
        >
          =
        </button>
        <p className="text-sm font-black uppercase tracking-[0.18em] text-slate-950">
          RKB Toolkit
        </p>
        <span className="min-w-10 text-right text-xs font-black uppercase text-emerald-700">
          {session.role}
        </span>
      </div>

      {isMobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={() => setIsMobileOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm lg:hidden"
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-full flex-col overflow-x-hidden border-r border-slate-200 bg-white text-slate-950 shadow-2xl shadow-slate-300/60 transition-[transform,width] duration-200 lg:z-30 lg:translate-x-0 ${
          isCollapsed ? "lg:w-24" : "lg:w-72"
        } ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="border-b border-slate-200 p-3">
          <div className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 shadow-sm">
            <div className={isCollapsed ? "hidden lg:grid lg:place-items-center" : ""}>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-700">
                RKB
              </p>
              {!isCollapsed ? (
                <p className="mt-1 text-lg font-black leading-none text-slate-950">Toolkit</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={toggleCollapsed}
              className="hidden min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-black text-slate-500 transition hover:border-emerald-200 hover:text-emerald-700 lg:inline-flex"
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isCollapsed ? ">>" : "<<"}
            </button>
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-black text-slate-500 transition hover:border-emerald-200 hover:text-emerald-700 lg:hidden"
              aria-label="Close navigation menu"
            >
              X
            </button>
          </div>
        </div>

        <nav className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-3 py-4">
            <div className="grid gap-2">
              <SectionLabel>MAIN</SectionLabel>
              {navSections.main.map(renderNavItem)}
            </div>
          </div>

          {navSections.admin.length ? (
            <div className="border-t border-slate-200 px-3 py-4">
              <SectionLabel>ADMIN</SectionLabel>
              <div className="mt-2 grid gap-2">
                {navSections.admin.map(renderNavItem)}
              </div>
            </div>
          ) : null}
        </nav>

        <div className="border-t border-slate-200 p-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-sm">
            <p
              className={`text-xs font-black uppercase tracking-[0.18em] text-slate-500 ${
                isCollapsed ? "lg:text-center lg:tracking-normal" : ""
              }`}
            >
              Signed in
            </p>
            <p
              className={`mt-2 truncate text-sm font-bold text-slate-800 ${
                isCollapsed ? "lg:hidden" : ""
              }`}
            >
              {session.role === "owner"
                ? "Owner"
                : session.memberName || "Member"}
            </p>
            {isCollapsed ? (
              <p className="mt-2 hidden text-center text-xs font-black uppercase text-slate-500 lg:block">
                {session.role === "owner" ? "Own" : "Mem"}
              </p>
            ) : null}
          </div>
        </div>
      </aside>
    </>
  );
}
