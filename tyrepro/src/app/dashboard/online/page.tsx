"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, onSnapshot } from "firebase/firestore";
import { Monitor, Shield, Smartphone } from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatStrip } from "@/components/ui/StatStrip";
import type { StatItem } from "@/components/ui/StatStrip";
import { ROLE_NAME } from "@/lib/activityActions";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Types and helpers                                                   */
/* ------------------------------------------------------------------ */

interface StaffDoc {
  uid: string;
  displayName?: string;
  email?: string;
  role?: string;
  active?: boolean;
}

interface PresenceDoc {
  uid: string;
  page?: string | null;
  state?: string;
  device?: string;
  lastSeen?: any;
  sessionStart?: any;
}

type Status = "online" | "idle" | "offline";
type Filter = "all" | "here" | "away";

// Someone counts as here if the app contacted the server in the last 3 minutes
const ONLINE_WINDOW = 3 * 60_000;

const ROLE_VARIANT: Record<string, "purple" | "info" | "default"> = {
  admin: "purple",
  sales_rep: "info",
  driver: "default",
};

const PAGES: [string, string][] = [
  ["/dashboard/invoices/new", "Creating an invoice"],
  ["/dashboard/invoices/", "Viewing an invoice"],
  ["/dashboard/invoices", "Invoices"],
  ["/dashboard/shops/new", "Adding a shop"],
  ["/dashboard/shops/", "Viewing a shop"],
  ["/dashboard/shops", "Shops"],
  ["/dashboard/cheques", "Cheques"],
  ["/dashboard/inventory", "Inventory"],
  ["/dashboard/uc-returns/new", "Adding a UC return"],
  ["/dashboard/uc-returns", "UC returns"],
  ["/dashboard/dispatch/new", "Planning a dispatch"],
  ["/dashboard/dispatch/", "Viewing a dispatch"],
  ["/dashboard/dispatch", "Dispatch"],
  ["/dashboard/reports", "Reports"],
  ["/dashboard/settings", "Settings"],
  ["/dashboard/online", "Live users"],
  ["/dashboard/activity", "Activity log"],
  ["/dashboard", "Dashboard"],
];

function pageLabel(path?: string | null): string {
  if (!path) return "";
  const hit = PAGES.find(([p]) =>
    p.endsWith("/") ? path.startsWith(p) : path === p || path.startsWith(p + "/")
  );
  return hit ? hit[1] : "Somewhere in the system";
}

function millis(value: any): number {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  const d = new Date(value).getTime();
  return Number.isFinite(d) ? d : 0;
}

function statusOf(p: PresenceDoc | undefined, now: number): Status {
  if (!p) return "offline";
  const seen = millis(p.lastSeen);
  if (!seen || p.state === "offline" || now - seen > ONLINE_WINDOW) return "offline";
  return p.state === "idle" ? "idle" : "online";
}

function span(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

function initials(name?: string): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

const DOT: Record<Status, string> = {
  online: "bg-emerald-500",
  idle: "bg-amber-500",
  offline: "bg-gray-400",
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function LiveUsersPage() {
  const { appUser } = useAuth();
  const isAdmin = appUser?.role === "admin";

  const [staff, setStaff] = useState<StaffDoc[]>([]);
  const [presence, setPresence] = useState<Record<string, PresenceDoc>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [filter, setFilter] = useState<Filter>("all");

  // Refresh the "5 min ago" wording and the online status every 15 seconds
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let usersReady = false;
    let presenceReady = false;
    const finish = () => {
      if (usersReady && presenceReady) setLoading(false);
    };
    const fail = (err: unknown) => {
      console.error("Live users load error:", err);
      setError(
        "Could not load live activity. Check that the Firestore rules for presence allow admins to read it."
      );
      setLoading(false);
    };

    const unsubUsers = onSnapshot(
      collection(db, "users"),
      snap => {
        setStaff(snap.docs.map(d => ({ ...(d.data() as any), uid: d.id }) as StaffDoc));
        usersReady = true;
        finish();
      },
      fail
    );
    const unsubPresence = onSnapshot(
      collection(db, "presence"),
      snap => {
        const map: Record<string, PresenceDoc> = {};
        snap.docs.forEach(d => { map[d.id] = { ...(d.data() as any), uid: d.id }; });
        setPresence(map);
        presenceReady = true;
        setError("");
        finish();
      },
      fail
    );
    return () => { unsubUsers(); unsubPresence(); };
  }, [isAdmin]);

  const rows = useMemo(() => {
    const order: Record<Status, number> = { online: 0, idle: 1, offline: 2 };
    return staff
      .filter(u => u.active !== false)
      .map(u => {
        const p = presence[u.uid];
        return { u, p, status: statusOf(p, now) };
      })
      .sort((a, b) => {
        if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
        const diff = millis(b.p?.lastSeen) - millis(a.p?.lastSeen);
        return diff !== 0 ? diff : (a.u.displayName ?? "").localeCompare(b.u.displayName ?? "");
      });
  }, [staff, presence, now]);

  const counts = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    let online = 0, idle = 0, offline = 0, today = 0;
    for (const r of rows) {
      if (r.status === "online") online += 1;
      else if (r.status === "idle") idle += 1;
      else offline += 1;
      if (millis(r.p?.lastSeen) >= startOfDay.getTime()) today += 1;
    }
    return { online, idle, offline, today, total: rows.length };
  }, [rows]);

  const shown = rows.filter(r => {
    if (filter === "here") return r.status !== "offline";
    if (filter === "away") return r.status === "offline";
    return true;
  });

  const kpis: StatItem[] = [
    { label: "Online now", value: String(counts.online), hint: "Using the system" },
    { label: "Idle", value: String(counts.idle), hint: "Open but not in use" },
    { label: "Offline", value: String(counts.offline), hint: `of ${plural(counts.total, "staff member")}` },
    { label: "Active today", value: String(counts.today), hint: "Used the system today" },
  ];

  if (!isAdmin) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-6">
        <Panel>
          <div className="flex flex-col items-center py-8 text-center">
            <Shield className="mb-3 h-8 w-8 text-gray-400" aria-hidden="true" />
            <p className="text-sm font-medium text-gray-900">Admin access required</p>
            <p className="mt-1 text-sm text-gray-600">Only an admin can see who is online.</p>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6 md:py-8">
      <PageHeader
        title="Live users"
        description="Who is using the system right now. This page updates by itself."
        actions={
          <Link
            href="/dashboard/activity"
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:h-10"
          >
            Open activity log
          </Link>
        }
      />

      <StatStrip items={kpis} loading={loading} className="mb-6" />

      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <div
        className="scrollbar-none -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0"
        role="group"
        aria-label="Filter staff"
      >
        {([
          { key: "all", label: "Everyone", count: counts.total },
          { key: "here", label: "Here now", count: counts.online + counts.idle },
          { key: "away", label: "Offline", count: counts.offline },
        ] as { key: Filter; label: string; count: number }[]).map(f => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "inline-flex h-10 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors",
              filter === f.key
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            )}
          >
            {f.label}
            <span
              className={cn(
                "rounded-full px-1.5 text-xs tabular-nums",
                filter === f.key ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"
              )}
            >
              {f.count}
            </span>
          </button>
        ))}
      </div>

      <Panel
        title="Staff"
        description="Online means the app contacted the server in the last 3 minutes"
        flush
      >
        {loading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map(i => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-gray-100" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-medium text-gray-900">
              {filter === "here" ? "Nobody is using the system right now" : "No staff to show"}
            </p>
            <p className="mt-1 text-sm text-gray-600">
              People appear here a minute after they open the app.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {shown.map(({ u, p, status }) => {
              const isMe = u.uid === appUser?.uid;
              const seen = millis(p?.lastSeen);
              const since = millis(p?.sessionStart);
              const DeviceIcon = p?.device === "Mobile" ? Smartphone : Monitor;

              return (
                <li key={u.uid} className="px-4 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="relative flex-shrink-0">
                        <div
                          aria-hidden="true"
                          className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100 text-sm font-semibold text-gray-700"
                        >
                          {initials(u.displayName)}
                        </div>
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white",
                            DOT[status]
                          )}
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {u.displayName || u.email}
                          </p>
                          {isMe && <span className="text-xs text-gray-600">(you)</span>}
                          <Badge variant={ROLE_VARIANT[u.role ?? ""] ?? "default"}>
                            {ROLE_NAME[u.role ?? ""] ?? u.role}
                          </Badge>
                        </div>
                        <p className="text-xs text-gray-600">
                          {status === "online" && (
                            <span className="font-medium text-emerald-700">
                              Online{since ? ` for ${span(now - since)}` : ""}
                            </span>
                          )}
                          {status === "idle" && (
                            <span className="font-medium text-amber-800">
                              Idle, the app is open but not in use
                            </span>
                          )}
                          {status === "offline" &&
                            (seen
                              ? `Last seen ${span(now - seen)} ago`
                              : "Has not used the system yet")}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:justify-end">
                      {status !== "offline" && p?.page && (
                        <div className="flex items-center gap-1.5 text-sm text-gray-700">
                          <DeviceIcon className="h-4 w-4 text-gray-500" aria-hidden="true" />
                          <span>{pageLabel(p.page)}</span>
                          {p.device && <span className="text-xs text-gray-600">({p.device})</span>}
                        </div>
                      )}
                      <Link
                        href={`/dashboard/activity?user=${u.uid}`}
                        className="text-sm font-medium text-brand-700 hover:underline"
                      >
                        View activity
                      </Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}