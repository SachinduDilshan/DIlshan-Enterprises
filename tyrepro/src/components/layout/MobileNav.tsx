"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, FileText, Package, Truck,
  BarChart3, CalendarClock, RotateCcw, Settings,
  Grid2x2, X, Store,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { NAV_COLOR } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { Activity, History } from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  icon: React.ElementType;
  roles: string[];
  badge?: string;
}

const TABS: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard, roles: ["admin", "sales_rep", "driver"] },
  { href: "/dashboard/invoices", label: "Invoice", icon: FileText, roles: ["admin", "sales_rep"] },
  { href: "/dashboard/inventory", label: "Stock", icon: Package, roles: ["admin", "sales_rep"] },
  { href: "/dashboard/dispatch", label: "Dispatch", icon: Truck, roles: ["admin", "sales_rep", "driver"], badge: "Soon" },
];

const MORE_ITEMS: NavItem[] = [
  { href: "/dashboard/shops", label: "Shops", icon: Store, roles: ["admin", "sales_rep"] },
  { href: "/dashboard/cheques", label: "Cheques", icon: CalendarClock, roles: ["admin", "sales_rep"] },
  { href: "/dashboard/uc-returns", label: "Returns", icon: RotateCcw, roles: ["admin", "sales_rep"] },
  { href: "/dashboard/reports", label: "Reports", icon: BarChart3, roles: ["admin", "sales_rep"] },
  { href: "/dashboard/settings", label: "Settings", icon: Settings, roles: ["admin"] },
  { href: "/dashboard/online", label: "Live users", icon: Activity, roles: ["admin"] },
  { href: "/dashboard/activity", label: "Activity", icon: History, roles: ["admin"] },
];

export function MobileNav() {
  const pathname = usePathname();
  const { appUser } = useAuth();
  const role = appUser?.role ?? "sales_rep";

  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    function checkMobile() {
      setIsMobile(window.innerWidth < 768);
    }
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Close the More sheet whenever the page changes
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // While the sheet is open: Escape closes it and the page behind does not scroll
  useEffect(() => {
    if (!moreOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreOpen(false);
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [moreOpen]);

  const tabs = TABS.filter(t => t.roles.includes(role));
  const moreItems = MORE_ITEMS.filter(t => t.roles.includes(role));

  function isActive(href: string) {
    return href === "/dashboard"
      ? pathname === href
      : pathname === href || pathname.startsWith(href + "/");
  }

  const moreActive = moreItems.some(m => isActive(m.href));

  if (!mounted || !isMobile) return null;

  const tabBase =
    "relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 pb-1.5 pt-2 text-[10px] font-medium transition-colors";

  return createPortal(
    <>
      {/* Bottom bar */}
      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-[9999] flex items-stretch border-t border-white/10"
        style={{ backgroundColor: NAV_COLOR, paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {tabs.map(({ href, label, icon: Icon, badge }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setMoreOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(tabBase, active ? "bg-white/35 text-white" : "text-white/55 active:bg-white/20")}
            >
              {active && (
                <span aria-hidden="true" className="absolute inset-x-3 top-0 h-0.5 rounded-b bg-indigo-300" />
              )}
              <span className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {badge && (
                  <span
                    className="absolute -right-6 -top-1.5 rounded px-1 text-[8px] font-bold leading-3 bg-indigo-300"
                    style={{ color: NAV_COLOR }}
                  >
                    {badge}
                  </span>
                )}
              </span>
              {label}
            </Link>
          );
        })}

        {moreItems.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen(v => !v)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(
              tabBase,
              moreActive || moreOpen ? "bg-white/35 text-white" : "text-white/55 active:bg-white/20"
            )}
          >
            {(moreActive || moreOpen) && (
              <span aria-hidden="true" className="absolute inset-x-3 top-0 h-0.5 rounded-b bg-indigo-300" />
            )}
            <Grid2x2 className="h-5 w-5" aria-hidden="true" />
            More
          </button>
        )}
      </nav>

      {/* More sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-[9998] flex items-end bg-black/50"
          onClick={() => setMoreOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More pages"
            onClick={e => e.stopPropagation()}
            className="w-full rounded-t-2xl border-t border-white/10 px-4 pt-3"
            style={{
              backgroundColor: NAV_COLOR,
              paddingBottom: "calc(88px + env(safe-area-inset-bottom))",
            }}
          >
            <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />

            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-medium text-white">More</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-white/70 transition-colors hover:text-white active:bg-white/20"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {moreItems.map(({ href, label, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-xl border px-2 py-3 text-xs font-medium transition-colors",
                      active
                        ? "border-indigo-300 bg-white/35 text-white"
                        : "border-white/10 bg-white/10 text-white/70 active:bg-white/20"
                    )}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}