"use client";

import {
  createContext,
  FormEvent,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { SidebarNav } from "@/components/SidebarNav";
import { affiliateTools } from "@/lib/access/tools";
import {
  logLicenseActivity,
  refreshLicenseSession,
  validateLicenseCode,
} from "@/lib/access/licenseService";
import { recordActivity } from "@/lib/activity/localActivity";

type AccessRole = "owner" | "member";

export type AccessSession = {
  role: AccessRole;
  memberId?: string;
  memberName?: string;
  accessCodeId?: string;
  supabaseSessionId?: string;
  ownerToken?: string;
  allowedTools: string[];
  loginAt: string;
  lastActiveAt: string;
  expiresAt: string;
};

type AccessContextValue = {
  session: AccessSession;
  logout: () => void;
  lockToolkit: () => void;
  isAllowed: (toolId: string) => boolean;
};

type VerifyResponse =
  | {
      success: true;
      role: "owner";
      allowedTools: string[];
      ownerToken: string;
    }
  | {
      success: false;
      error: string;
    };

const legacyStorageKey = "affiliate_toolkit_access";
const sessionStorageKey = "affiliate_toolkit_session";
const sessionDurationMs = 12 * 60 * 60 * 1000;
const sessionRestoreTimeoutMs = 5_000;
const AccessContext = createContext<AccessContextValue | null>(null);

export function AccessGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [code, setCode] = useState("");
  const [session, setSession] = useState<AccessSession | null>(null);
  const [isCheckingStoredSession, setIsCheckingStoredSession] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const activeAccessCodeId = session?.accessCodeId;
  const activeRole = session?.role;

  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      try {
        const storedSession =
          window.localStorage.getItem(sessionStorageKey) ||
          window.localStorage.getItem(legacyStorageKey);

        if (storedSession) {
          const parsedSession = JSON.parse(storedSession) as AccessSession;

          if (
            (parsedSession.role === "owner" ||
              parsedSession.role === "member") &&
            Array.isArray(parsedSession.allowedTools)
          ) {
            const activeSession = await withTimeoutValue(
              refreshStoredSession(parsedSession),
              null,
              sessionRestoreTimeoutMs,
            );

            if (activeSession && isMounted) {
              setSession(activeSession);
              window.localStorage.setItem(
                sessionStorageKey,
                JSON.stringify(activeSession),
              );
            } else {
              window.localStorage.removeItem(sessionStorageKey);
              setError(
                parsedSession.role === "owner"
                  ? "Owner session expired. Sign in again."
                  : "Access denied. Session expired or member was disabled.",
              );
            }

            window.localStorage.removeItem(legacyStorageKey);
          }
        }
      } catch {
        window.localStorage.removeItem(sessionStorageKey);
        window.localStorage.removeItem(legacyStorageKey);
      } finally {
        if (isMounted) {
          setIsCheckingStoredSession(false);
        }
      }
    }

    restoreSession();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!session) {
      return;
    }

    const remainingMs = new Date(session.expiresAt).getTime() - Date.now();

    if (remainingMs <= 0) {
      recordActivity("Logout");
      window.localStorage.removeItem(sessionStorageKey);
      window.localStorage.removeItem(legacyStorageKey);
      setSession(null);
      setError("Your 12-hour session expired. Sign in again to continue.");
      return;
    }

    const expiryTimer = window.setTimeout(() => {
      recordActivity("Logout");
      window.localStorage.removeItem(sessionStorageKey);
      window.localStorage.removeItem(legacyStorageKey);
      setSession(null);
      setError("Your 12-hour session expired. Sign in again to continue.");
    }, remainingMs);

    return () => window.clearTimeout(expiryTimer);
  }, [session]);

  useEffect(() => {
    if (!session) {
      return;
    }

    let lastRecordedAt = new Date(session.lastActiveAt).getTime();

    function recordActiveSession() {
      const now = Date.now();

      if (now - lastRecordedAt < 60_000) {
        return;
      }

      lastRecordedAt = now;
      const lastActiveAt = new Date(now).toISOString();

      setSession((currentSession) => {
        if (!currentSession) {
          return null;
        }

        const nextSession = { ...currentSession, lastActiveAt };
        window.localStorage.setItem(
          sessionStorageKey,
          JSON.stringify(nextSession),
        );

        if (nextSession.role === "member" && nextSession.supabaseSessionId) {
          refreshLicenseSession({
            accessCodeId: nextSession.accessCodeId,
            memberSessionId: nextSession.supabaseSessionId,
          }).then((result) => {
            if (result.error) {
              window.localStorage.removeItem(sessionStorageKey);
              setSession(null);
              setError(result.error);
            }
          });
        }

        return nextSession;
      });
    }

    function recordVisibleSession() {
      if (document.visibilityState === "visible") {
        recordActiveSession();
      }
    }

    window.addEventListener("pointerdown", recordActiveSession);
    window.addEventListener("keydown", recordActiveSession);
    document.addEventListener("visibilitychange", recordVisibleSession);

    return () => {
      window.removeEventListener("pointerdown", recordActiveSession);
      window.removeEventListener("keydown", recordActiveSession);
      document.removeEventListener("visibilitychange", recordVisibleSession);
    };
  }, [session]);

  useEffect(() => {
    if (!activeRole) {
      return;
    }

    const toolName = getToolNameFromPath(pathname);
    recordActivity(toolName);
    logLicenseActivity(activeAccessCodeId || null, toolName, "open");
  }, [activeAccessCodeId, activeRole, pathname]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const trimmedCode = code.trim();
    if (!trimmedCode) {
      setError("Enter an access code.");
      return;
    }

    setIsSubmitting(true);

    try {
      const ownerResponse = await fetchWithTimeout("/api/access/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ code: trimmedCode }),
      });
      const ownerPayload = (await ownerResponse.json()) as VerifyResponse;

      if (ownerResponse.ok && ownerPayload.success) {
        const nextSession = withSessionTiming({
          role: "owner",
          memberName: "Owner",
          ownerToken: ownerPayload.ownerToken,
          allowedTools: ownerPayload.allowedTools,
        });
        saveSession(nextSession);
        await logLicenseActivity(null, "Access", "login");
        return;
      }

      const memberLogin = await validateLicenseCode(trimmedCode);

      if (memberLogin.error || !memberLogin.data) {
        if (isSupabaseNotConfiguredError(memberLogin.error)) {
          throw new Error("Invalid access code.");
        }

        throw new Error(memberLogin.error || "Invalid access code.");
      }

      saveSession({
        role: "member",
        memberId: memberLogin.data.accessCode.id,
        memberName: memberLogin.data.memberSession.member_name || "Member",
        accessCodeId: memberLogin.data.accessCode.id,
        supabaseSessionId: memberLogin.data.memberSession.id,
        allowedTools: memberLogin.data.accessCode.allowed_tools,
        loginAt: memberLogin.data.memberSession.created_at,
        lastActiveAt: memberLogin.data.memberSession.last_active_at,
        expiresAt: memberLogin.data.accessCode.expires_at,
      });
    } catch (accessError) {
      setError(
        accessError instanceof Error
          ? accessError.message
          : "Unable to verify access.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function saveSession(nextSession: AccessSession) {
    window.localStorage.setItem(sessionStorageKey, JSON.stringify(nextSession));
    setSession(nextSession);
    setCode("");
    recordActivity("Login");
  }

  const logout = useCallback(() => {
    recordActivity("Logout");
    logLicenseActivity(session?.accessCodeId || null, "Access", "logout");
    window.localStorage.removeItem(sessionStorageKey);
    window.localStorage.removeItem(legacyStorageKey);
    setSession(null);
    setCode("");
    setError("");
  }, [session?.accessCodeId]);

  const lockToolkit = useCallback(() => {
    recordActivity("Lock Toolkit");
    logLicenseActivity(session?.accessCodeId || null, "Access", "lock toolkit");
    window.localStorage.removeItem(sessionStorageKey);
    window.localStorage.removeItem(legacyStorageKey);
    setSession(null);
    setCode("");
    setError("");
  }, [session?.accessCodeId]);

  const contextValue = useMemo<AccessContextValue | null>(() => {
    if (!session) {
      return null;
    }

    return {
      session,
      logout,
      lockToolkit,
      isAllowed(toolId: string) {
        return (
          session.role === "owner" ||
          session.allowedTools.includes("all") ||
          session.allowedTools.includes(toolId)
        );
      },
    };
  }, [lockToolkit, logout, session]);

  if (isCheckingStoredSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[var(--toolkit-bg)] px-4 text-slate-600">
        <section className="w-full max-w-xs rounded-3xl border border-slate-200 bg-white p-5 text-center shadow-xl shadow-slate-200/70">
          <p className="text-sm font-black text-slate-950">
            Preparing workspace...
          </p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-emerald-600" />
          </div>
        </section>
      </main>
    );
  }

  if (!session || !contextValue) {
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[var(--toolkit-bg)] px-4 py-8 text-slate-950">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute left-[-12%] top-[-18%] h-96 w-96 rounded-full bg-emerald-200/45 blur-3xl" />
          <div className="absolute right-[-10%] top-1/4 h-[28rem] w-[28rem] rounded-full bg-sky-200/40 blur-3xl" />
          <div className="absolute bottom-[-18%] left-1/3 h-[24rem] w-[24rem] rounded-full bg-amber-200/35 blur-3xl" />
        </div>

        <section className="relative w-full max-w-md overflow-hidden rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl shadow-slate-300/50 sm:p-8">
          <div className="absolute right-[-4rem] top-[-4rem] h-40 w-40 rounded-full bg-emerald-100 blur-2xl" />
          <div className="absolute bottom-[-5rem] left-[-5rem] h-44 w-44 rounded-full bg-sky-100 blur-2xl" />

          <div className="relative">
            <div className="inline-flex items-center gap-3">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-600 text-sm font-black tracking-tight text-white shadow-lg shadow-emerald-200">
                RKB
              </span>
              <span>
                <span className="block text-lg font-black tracking-tight text-slate-950">
                  RKB Toolkit
                </span>
                <span className="block text-xs font-bold uppercase tracking-[0.24em] text-emerald-700">
                  Team Access
                </span>
              </span>
            </div>

            <h1 className="mt-8 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
              Enter your workspace.
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Owner or member access code required.
            </p>

            <form className="mt-7 grid gap-4" onSubmit={handleSubmit}>
              <label className="grid gap-2">
                <span className="text-sm font-bold text-slate-800">Access Code</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  className="min-h-12 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  placeholder="Enter access code"
                  type="password"
                />
              </label>

              {error ? (
                <p className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-emerald-600 px-5 text-sm font-black text-white shadow-lg shadow-emerald-200 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                {isSubmitting ? "Verifying..." : "Enter Toolkit"}
              </button>
            </form>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-black uppercase tracking-[0.24em] text-slate-400">
                Contact
              </p>
              <a
                href="https://t.me/bug_cash"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex text-sm font-bold text-emerald-700 transition hover:text-emerald-800"
              >
                https://t.me/bug_cash
              </a>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <AccessContext.Provider value={contextValue}>
      <div className="min-h-screen min-w-0 max-w-full overflow-x-clip bg-[var(--toolkit-bg)] text-[var(--toolkit-text)]">
        <SidebarNav
          session={session}
          isAllowed={contextValue.isAllowed}
        />
        <div className="min-h-screen min-w-0 max-w-full overflow-x-clip pt-14 transition-[padding-left] duration-200 lg:pl-[var(--toolkit-sidebar-width,18rem)] lg:pt-0">
          <div key={pathname} className="toolkit-page-transition min-h-screen">
            {children}
          </div>
        </div>
      </div>
    </AccessContext.Provider>
  );
}

function withSessionTiming(
  session: Omit<AccessSession, "loginAt" | "lastActiveAt" | "expiresAt">,
): AccessSession {
  const now = new Date();
  const loginAt = now.toISOString();

  return {
    ...session,
    loginAt,
    lastActiveAt: loginAt,
    expiresAt: new Date(now.getTime() + sessionDurationMs).toISOString(),
  };
}

async function refreshStoredSession(
  session: AccessSession,
): Promise<AccessSession | null> {
  const now = new Date();
  const loginAt = session.loginAt || now.toISOString();
  const expiresAt =
    session.expiresAt ||
    new Date(new Date(loginAt).getTime() + sessionDurationMs).toISOString();

  if (new Date(expiresAt).getTime() <= now.getTime()) {
    return null;
  }

  if (session.role === "owner") {
    if (!session.ownerToken) {
      return null;
    }

    const response = await fetchWithTimeout("/api/access/owner-session", {
      headers: {
        Authorization: `Bearer ${session.ownerToken}`,
      },
    });

    if (!response.ok) {
      return null;
    }

    return {
      ...session,
      role: "owner",
      memberName: "Owner",
      allowedTools: ["all"],
      loginAt,
      expiresAt,
      lastActiveAt: now.toISOString(),
    };
  }

  if (session.role === "member") {
    const result = await refreshLicenseSession({
      accessCodeId: session.accessCodeId || session.memberId,
      memberSessionId: session.supabaseSessionId,
    });

    if (result.error || !result.data) {
      return null;
    }

    return {
      ...session,
      memberId: result.data.accessCode.id,
      memberName: result.data.memberSession.member_name || "Member",
      accessCodeId: result.data.accessCode.id,
      supabaseSessionId: result.data.memberSession.id,
      allowedTools: result.data.accessCode.allowed_tools,
      loginAt: result.data.memberSession.created_at || loginAt,
      expiresAt: result.data.accessCode.expires_at,
      lastActiveAt: result.data.memberSession.last_active_at,
    };
  }

  return null;
}

function isSupabaseNotConfiguredError(error?: string | null) {
  return Boolean(
    error && error.toLowerCase().includes("supabase is not configured"),
  );
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 10_000,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function withTimeoutValue<T>(
  promise: Promise<T>,
  fallbackValue: T,
  timeoutMs: number,
): Promise<T> {
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => resolve(fallbackValue), timeoutMs);

    promise
      .then(resolve)
      .catch(() => resolve(fallbackValue))
      .finally(() => window.clearTimeout(timeout));
  });
}

function getToolNameFromPath(pathname: string) {
  if (pathname === "/") {
    return "Dashboard";
  }

  const tool = affiliateTools.find(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`),
  );

  return tool?.label || "Toolkit";
}

export function useAccess() {
  const context = useContext(AccessContext);

  if (!context) {
    throw new Error("useAccess must be used inside AccessGate.");
  }

  return context;
}
