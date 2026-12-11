import React from "react";
function MenuIcon({ children }: { children: React.ReactNode }) {
  return <svg aria-hidden="true" className="size-5 shrink-0" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}
const icons = {
  dashboard: <MenuIcon><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></MenuIcon>,
  planner: <MenuIcon><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M7 14h3M7 17h6" /></MenuIcon>,
  operator: <MenuIcon><path d="M4 14h16M5 14v-2a7 7 0 0 1 14 0v2M9 7V4h6v3M4 14v2h16v-2M8 19c1.2 1.2 2.4 2 4 2s2.8-.8 4-2" /></MenuIcon>,
  quality: <MenuIcon><path d="M12 3 4.5 6v5.5c0 4.4 3 7.7 7.5 9.5 4.5-1.8 7.5-5.1 7.5-9.5V6L12 3Z" /><path d="m8.8 12 2.1 2.1 4.3-4.3" /></MenuIcon>,
  approvals: <MenuIcon><rect x="5" y="4.5" width="14" height="16.5" rx="2" /><path d="M9 4.5h6M9 3h6v3H9zM8.5 12l2 2 4.5-4.5M9 17h6" /></MenuIcon>,
  analytics: <MenuIcon><path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6M20 16V5" /></MenuIcon>,
  logs: <MenuIcon><path d="M6 3h9l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v5h5M8 12h7M8 15h7M8 18h4" /></MenuIcon>,
  settings: <MenuIcon><circle cx="12" cy="12" r="3" /><path d="M19.1 13.4a7 7 0 0 0 0-2.8l1.5-1.2-1.5-2.6-1.8.6a7 7 0 0 0-2.4-1.4l-.3-1.9h-3l-.3 1.9a7 7 0 0 0-2.4 1.4l-1.8-.6-1.5 2.6 1.5 1.2a7 7 0 0 0 0 2.8l-1.5 1.2 1.5 2.6 1.8-.6a7 7 0 0 0 2.4 1.4l.3 1.9h3l.3-1.9a7 7 0 0 0 2.4-1.4l1.8.6 1.5-2.6-1.5-1.2Z" /></MenuIcon>,
};
export type NavSubItem = { name:string; path:string; pro?:boolean; new?:boolean };
export type NavItem = { name:string; icon:React.ReactNode; path?:string; subItems?:NavSubItem[] };
export const navItems:NavItem[] = [
  { icon: icons.dashboard, name: "Dashboard", path: "/" },
  { icon: icons.planner, name: "Planning", subItems: [
    { name: "Production Schedule", path: "/planner" },
    { name: "Downtime Schedule", path: "/planner/downtime" },
  ] },
  { icon: icons.operator, name: "Operator Workstation", path: "/operator" },
  { icon: icons.quality, name: "Production Results", path: "/quality" },
  { icon: icons.approvals, name: "Approvals", path: "/approvals" },
  { icon: icons.analytics, name: "Reports", subItems: [
    { name: "OEE Report", path: "/reports/production-summary" },
    { name: "Downtime", path: "/reports/downtime" },
    { name: "Production Quality", path: "/reports/quality" },
  ] },
  { icon: icons.settings, name: "Configuration", subItems: [
    { name: "Machines", path: "/configuration" },
    { name: "Products", path: "/configuration/products" },
    { name: "Shift Presets", path: "/configuration/presets" },
    { name: "Break Schedules", path: "/configuration/breaks" },
    { name: "Downtime Types", path: "/configuration/downtime" },
    { name: "Activity Log", path: "/logs" },
  ] },
];
