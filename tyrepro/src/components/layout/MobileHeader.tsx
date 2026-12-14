"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Settings } from "lucide-react";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/hooks/useAuth";
import { NotificationBell } from "@/components/ui/NotificationBell";
import { SignOutDialog } from "@/components/ui/SignOutDialog";
import { Logo } from "@/components/ui/Logo";
import { NAV_COLOR } from "@/lib/theme";
import { endSession } from "@/lib/activityClient";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  sales_rep: "Sales rep",
  driver: "Driver",
};

function initialsOf(name?: string): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function MobileHeader() {
  const { appUser } = useAuth();
  const pathname = usePathname();

  const role = appUser?.role ?? "sales_rep";
  const canSeeAlerts = role === "admin" || role === "sales_rep";
  const canSeeSettings = role === "admin";
  const settingsActive =
    pathname === "/dashboard/settings" || pathname.startsWith("/dashboard/settings/");
  const displayName = appUser?.displayName ?? "User";
  const initials = initialsOf(appUser?.displayName);

  const [menuOpen, setMenuOpen] = useState(false);
  const [showSignOut, setShowSignOut] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close the account menu when tapping outside it, or pressing Escape
  useEffect(() => {
    if (!menuOpen) return;

    function onPointerDown(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function handleSignOut() {
    // If this fails, the dialog shows the error and stays open
    await endSession();
    await signOut(auth);
    window.location.href = "/login";
  }

  function openSignOut() {
    setMenuOpen(false);
    setShowSignOut(true);
  }

  return (
    <>
      <header
        className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-white/10 px-4 md:hidden"
        style={{ backgroundColor: NAV_COLOR }}
      >
        {/* Brand */}
        <Link href="/dashboard" aria-label="Dilshan Enterprises, go to dashboard" className="min-w-0">
          <Logo variant="white" size={32} />
        </Link>

        {/* Actions */}
        <div ref={menuRef} className="relative flex items-center gap-2">
          {canSeeSettings && (
            <Link
              href="/dashboard/settings"
              aria-label="Settings"
              aria-current={settingsActive ? "page" : undefined}
              title="Settings"
              onClick={() => setMenuOpen(false)}
              className={`flex h-10 w-10 items-center justify-center rounded-lg border text-white transition-colors active:scale-95 ${settingsActive
                  ? "border-white/30 bg-white/25"
                  : "border-white/10 bg-white/10 text-white/85 hover:bg-white/20"
                }`}
            >
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          )}

          {canSeeAlerts && <NotificationBell position="mobile-header" />}

          <button
            ref={buttonRef}
            type="button"
            onClick={() => setMenuOpen(v => !v)}
            aria-label={`Account menu for ${displayName}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={`flex h-10 w-10 items-center justify-center rounded-full text-xs font-semibold text-white ring-1 transition-colors active:scale-95 ${menuOpen ? "bg-white/25 ring-white/30" : "bg-indigo-500/40 ring-white/10"
              }`}
          >
            {initials}
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Account"
              className="absolute right-0 top-12 z-[70] w-64 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg"
            >
              <div className="flex items-center gap-3 border-b border-gray-100 p-4">
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-gray-50 text-sm font-semibold text-gray-700"
                >
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900">{displayName}</p>
                  {appUser?.email && (
                    <p className="truncate text-xs text-gray-600">{appUser.email}</p>
                  )}
                  <p className="text-xs text-gray-600">{ROLE_LABEL[role] ?? role}</p>
                </div>
              </div>

              <div className="border-b border-gray-100 p-3">
                <p className="mb-2 text-xs font-medium text-gray-600">Appearance</p>
                <ThemeSwitcher />
              </div>

              <div className="p-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={openSignOut}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50 active:bg-red-100"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {showSignOut && (
        <SignOutDialog
          name={appUser?.displayName}
          email={appUser?.email}
          role={appUser?.role}
          onConfirm={handleSignOut}
          onCancel={() => setShowSignOut(false)}
        />
      )}
    </>
  );
}