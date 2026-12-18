"use client";
import { useEffect, useState } from "react";
import { getApiBaseUrl } from "./api";
import { clearAuthSession, redirectToSignIn } from "./auth";

export const accessPages = [
  { key: "dashboard", label: "Dashboard", path: "/" }, { key: "planning", label: "Production Schedule", path: "/planner" },
  { key: "operator", label: "Operator Workstation", path: "/operator" }, { key: "results", label: "Production Results", path: "/quality" },
  { key: "approvals", label: "Approvals", path: "/approvals" }, { key: "maintenance_schedule", label: "Downtime Schedule", path: "/maintenance/downtime" },
  { key: "maintenance_mttr", label: "MTTR Form", path: "/maintenance/mttr" }, { key: "report_oee", label: "OEE Report", path: "/reports/production-summary" },
  { key: "report_analytics", label: "Analytical Report", path: "/reports/analytics" }, { key: "report_downtime", label: "Downtime Report", path: "/reports/downtime" },
  { key: "report_reliability", label: "MTBF & MTTR", path: "/reports/reliability" }, { key: "report_quality", label: "Production Quality", path: "/reports/quality" },
  { key: "configuration", label: "Configuration", path: "/configuration" }, { key: "activity_log", label: "Activity Log", path: "/logs" },
] as const;
export type PageAccess = { isAdmin: boolean; pages: string[]; actions: { pageKey: string; canUpdate: boolean; canDelete: boolean }[] };
export function pathAllowed(path: string, access: PageAccess): boolean {
  if (path === "/support") return true;
  if (path.startsWith("/configuration/users") || path.startsWith("/configuration/role-access")) return access.isAdmin;
  if (access.isAdmin) return true;
  const match = [...accessPages].sort((a, b) => b.path.length - a.path.length).find(page => path === page.path || (page.path !== "/" && path.startsWith(`${page.path}/`)));
  return !!match && access.pages.includes(match.key);
}
export function usePageAccess(pathname: string) {
  const [state, setState] = useState<{ path: string; access: PageAccess | null; error: boolean }>({ path: "", access: null, error: false });
  useEffect(() => { const abort = new AbortController(); const load = async () => { try { const response = await fetch(`${getApiBaseUrl()}/api/oee/access/me`, { credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" }, signal: abort.signal, cache: "no-store" }); if (response.status === 401) { clearAuthSession(); redirectToSignIn(); return; } if (!response.ok) throw new Error("Unable to load access"); const access = await response.json() as PageAccess; if (!abort.signal.aborted) setState({ path: pathname, access, error: false }); } catch { if (!abort.signal.aborted) setState({ path: pathname, access: null, error: true }); } }; void load(); window.addEventListener("focus", load); window.addEventListener("page-access-changed", load); return () => { abort.abort(); window.removeEventListener("focus", load); window.removeEventListener("page-access-changed", load); }; }, [pathname]);
  return state.path === pathname ? state : { path: pathname, access: null, error: false };
}
