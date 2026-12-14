"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { MobileHeader } from "@/components/layout/MobileHeader";
import { LogoMark } from "@/components/ui/Logo";
import { PresenceTracker } from "@/components/layout/PresenceTracker";

const DRIVER_ALLOWED = ["/dashboard", "/dashboard/dispatch"];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { firebaseUser, appUser, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => {
      if (!firebaseUser) { router.replace("/login"); return; }
      if (appUser && !appUser.active) { router.replace("/login"); return; }
      if (appUser && (appUser.role as string) === "driver") {
        const allowed = DRIVER_ALLOWED.some(p => pathname === p || pathname.startsWith(p + "/"));
        if (!allowed) router.replace("/dashboard/dispatch");
      }
      setChecked(true);
    }, 150);
    return () => clearTimeout(t);
  }, [firebaseUser, appUser, loading, pathname, router]);

  if (loading || !checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-page">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" />
      </div>
    );
  }

  if (!firebaseUser || !appUser) return null;

  return (
    <div className="relative isolate min-h-screen w-full max-w-full overflow-x-hidden bg-page">
      {/* Subtle company-logo watermark shared by every dashboard page */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div className="absolute -left-28 -top-28 opacity-[0.035]">
          <LogoMark variant="auto" size={360} />
        </div>
        <div className="absolute -bottom-36 -right-36 opacity-[0.05]">
          <LogoMark variant="auto" size={560} />
        </div>
      </div>

      <div className="relative z-10 flex min-h-screen w-full max-w-full overflow-x-hidden">
        <div className="hidden md:fixed md:inset-y-0 md:z-30 md:flex md:w-60 md:flex-col">
          <Sidebar />
        </div>
        <main className="relative z-10 min-w-0 w-full max-w-full flex-1 overflow-x-hidden pb-20 md:ml-60 md:pb-0">
          <MobileHeader />
          {children}
        </main>
      </div>
      <div className="relative z-30">
        <MobileNav />
        <PresenceTracker />
      </div>
    </div>
  );
}
