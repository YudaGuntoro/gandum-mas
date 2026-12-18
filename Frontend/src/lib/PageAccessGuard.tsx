"use client";
import { usePathname } from "next/navigation";
import { pathAllowed, usePageAccess } from "./pageAccess";
export function PageAccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/"; const { access, error } = usePageAccess(pathname);
  if (error) return <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">Unable to check page access. Refresh or sign in again.</div>;
  if (!access) return <div className="p-6 text-sm text-gray-500">Checking page access...</div>;
  if (!pathAllowed(pathname, access)) return <div className="rounded-xl border border-orange-200 bg-orange-50 p-6"><h1 className="font-semibold text-gray-900">Page access unavailable</h1><p className="mt-2 text-sm text-gray-600">Ask an administrator to update your role access.</p></div>;
  return children;
}
