"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import GandumBrand from "@/components/brand/GandumBrand";
import { useSidebar } from "../context/SidebarContext";
import {
  ChevronDownIcon,
  HorizontaLDots,
} from "../icons/index";
import { NavItem, navItems } from "./navItems";
import { getApiBaseUrl } from "@/lib/api";
import { pathAllowed, usePageAccess } from "@/lib/pageAccess";

const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, isHovered, setIsHovered, toggleMobileSidebar } = useSidebar();
  const pathname = usePathname();
  const { access } = usePageAccess(pathname || "/");
  const visibleNav = access ? navItems.map(item => item.subItems ? { ...item, subItems: item.subItems.filter(sub => pathAllowed(sub.path, access)) } : item).filter(item => item.subItems ? item.subItems.length > 0 : !!item.path && pathAllowed(item.path, access)) : [];
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let latest = 0;
    async function refresh() {
      const sequence = ++latest;
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/oee/approvals/pending-count`, { credentials: "include", headers: { "X-Requested-With": "XMLHttpRequest" }, signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load approval count");
        const data = await response.json() as { count: number };
        if (!controller.signal.aborted && sequence === latest && Number.isInteger(data.count) && data.count >= 0) setPendingCount(data.count);
      } catch { if (!controller.signal.aborted && sequence === latest) setPendingCount(null); }
    }
    void refresh();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30000);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("approval-count-changed", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => { controller.abort(); window.clearInterval(interval); window.removeEventListener("approval-count-changed", refresh); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", onVisible); };
  }, [pathname]);
  const isActive = (path: string) => path === pathname;
  const canShowSubmenu = isExpanded || isHovered || isMobileOpen;
  const activeSubmenuName =
    visibleNav.find((nav) =>
      nav.subItems?.some((subItem) => subItem.path === pathname)
    )?.name ?? null;
  const [submenu, setSubmenu] = useState<{ path: string; name: string | null }>({ path: pathname, name: activeSubmenuName });
  const openSubmenu = submenu.path === pathname ? submenu.name : activeSubmenuName;

  const handleSubmenuToggle = (name: string) => {
    setSubmenu({ path: pathname, name: openSubmenu === name ? null : name });
  };

  const renderMenuItems = (navItems: NavItem[]) => (
    <ul className="flex flex-col gap-2">
      {navItems.map((nav) => (
        <li key={nav.name}>
          {nav.subItems ? (
            <>
              <button
                aria-label={nav.name}
                aria-expanded={openSubmenu === nav.name}
                onClick={() => handleSubmenuToggle(nav.name)}
                className={`menu-item group ${openSubmenu === nav.name
                  ? "menu-item-active"
                  : "menu-item-inactive"
                  } cursor-pointer ${!isExpanded && !isHovered
                    ? "lg:justify-center"
                    : "lg:justify-start"
                  }`}
              >
                <span
                  className={`menu-item-icon ${openSubmenu === nav.name
                    ? "menu-item-icon-active"
                    : "menu-item-icon-inactive"
                    }`}
                >
                  {nav.icon}
                </span>
                {canShowSubmenu && (
                  <span className={`menu-item-text`}>{nav.name}</span>
                )}
                {canShowSubmenu && (
                  <ChevronDownIcon
                    className={`ml-auto h-5 w-5 shrink-0 transition-transform duration-200 ${openSubmenu === nav.name
                      ? "rotate-180 text-brand-500"
                      : ""
                      }`}
                  />
                )}
              </button>

              {canShowSubmenu && (
                <div
                  className={`overflow-hidden transition-all duration-300 ${openSubmenu === nav.name ? "max-h-[640px]" : "max-h-0"
                    }`}
                >
                  <ul className="mt-2 ml-9 space-y-1">
                    {nav.subItems.map((subItem) => (
                      <li key={subItem.name}>
                        <Link
                          href={subItem.path}
                          onClick={() => { if (isMobileOpen) toggleMobileSidebar(); }}
                          aria-current={isActive(subItem.path) ? "page" : undefined}
                          className={`menu-dropdown-item ${isActive(subItem.path)
                            ? "menu-dropdown-item-active"
                            : "menu-dropdown-item-inactive"
                            }`}
                        >
                          {subItem.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <Link
              href={nav.path || "#"}
              onClick={() => { if (isMobileOpen) toggleMobileSidebar(); }}
              aria-current={nav.path && isActive(nav.path) ? "page" : undefined}
              aria-label={nav.path === "/approvals" && pendingCount ? `${nav.name}: ${pendingCount} ${pendingCount === 1 ? "report" : "reports"} awaiting approval` : nav.name}
              title={nav.path === "/approvals" && pendingCount ? `${pendingCount} ${pendingCount === 1 ? "report" : "reports"} awaiting approval` : nav.name}
              className={`menu-item group ${nav.path && isActive(nav.path)
                ? "menu-item-active"
                : "menu-item-inactive"
                } ${!canShowSubmenu && nav.path === "/approvals" ? "lg:flex-col lg:gap-0" : ""}`}
            >
              <span
                className={`menu-item-icon ${nav.path && isActive(nav.path)
                  ? "menu-item-icon-active"
                  : "menu-item-icon-inactive"
                  }`}
              >
                {nav.icon}
              </span>
              {canShowSubmenu && (
                <span className={`menu-item-text`}>{nav.name}</span>
              )}
              {nav.path === "/approvals" && pendingCount != null && pendingCount > 0 && <span aria-hidden="true" className={`${canShowSubmenu ? "ml-auto min-h-8 gap-1.5 px-2 py-1 text-base" : "justify-center gap-1 pt-1 text-xs"} inline-flex shrink-0 animate-[approval-blink_1s_ease-in-out_infinite] items-center rounded-lg font-bold text-red-600 motion-reduce:animate-none dark:text-red-400`}><svg viewBox="0 0 24 24" className={`${canShowSubmenu ? "size-6" : "size-4"} shrink-0`} fill="currentColor"><path d="M10.3 3.5a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3l8-14ZM12 8a.9.9 0 0 0-.9.9v4.8a.9.9 0 1 0 1.8 0V8.9A.9.9 0 0 0 12 8Zm0 9.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Z" fillRule="evenodd" clipRule="evenodd" /></svg><span>{pendingCount > 99 ? "99+" : pendingCount}</span></span>}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <aside
      className={`fixed mt-16 flex flex-col lg:mt-0 top-0 px-5 left-0 bg-gradient-to-b from-orange-50 via-white to-white dark:from-gray-900 dark:via-gray-900 dark:to-gray-900 dark:border-gray-800 text-gray-900 h-[calc(100dvh-4rem)] lg:h-dvh transition-all duration-300 ease-in-out z-50 border-r border-orange-100
        ${isExpanded || isMobileOpen
          ? "w-[290px]"
          : isHovered
            ? "w-[290px]"
            : "w-[90px]"
        }
        ${isMobileOpen ? "translate-x-0" : "-translate-x-full"}
        lg:translate-x-0`}
      onMouseEnter={() => !isExpanded && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        className={`py-8 flex  ${!isExpanded && !isHovered ? "lg:justify-center" : "justify-start"
          }`}
      >
        <Link href="/" className="sidebar-brand-link flex items-center gap-3">
          <span className="sidebar-brand-motion flex items-center gap-4">
            {isExpanded || isHovered || isMobileOpen ? (
              <GandumBrand compact sidebar />
            ) : (
              <GandumBrand compact showTitle={false} />
            )}
          </span>
        </Link>
      </div>
      <div className="min-h-0 flex-1 flex flex-col overflow-y-auto duration-300 ease-linear no-scrollbar">
        <nav className="mb-6">
          <div className="flex flex-col gap-2">
            <div>
              <h2
                className={`mb-4 text-xs uppercase flex leading-[20px] text-gray-400 ${!isExpanded && !isHovered
                  ? "lg:justify-center"
                  : "justify-start"
                  }`}
              >
                {isExpanded || isHovered || isMobileOpen ? (
                  "Menu"
                ) : (
                  <HorizontaLDots />
                )}
              </h2>
              {renderMenuItems(visibleNav)}
            </div>
          </div>
        </nav>
      </div>
    </aside>
  );
};

export default AppSidebar;
