"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  collection, getDocs, limit, onSnapshot, orderBy, query,
  startAfter, Timestamp, where,
} from "firebase/firestore";
import type { QueryConstraint, QueryDocumentSnapshot } from "firebase/firestore";
import { ClipboardList, FileSpreadsheet, Search, Shield } from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/Badge";
import { Dropdown } from "@/components/ui/Dropdown";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatStrip } from "@/components/ui/StatStrip";
import type { StatItem } from "@/components/ui/StatStrip";
import { ACTIONS, CATEGORY_LABEL, ROLE_NAME, actionMeta } from "@/lib/activityActions";
import type { Tone } from "@/lib/activityActions";
import { exportToExcel } from "@/lib/exportUtils";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Types and helpers                                                   */
/* ------------------------------------------------------------------ */

interface LogDoc {
  id: string;
  uid: string;
  name?: string;
  email?: string;
  role?: string;
  action: string;
  category?: string;
  targetType?: string | null;
  targetId?: string | null;
  targetLabel?: string | null;
  details?: string | null;
  ip?: string | null;
  device?: string | null;
  createdAt?: any;
}

const PAGE_SIZE = 150;
const DAY = 86_400_000;

const PERIODS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "all", label: "All time" },
];

const ROLE_VARIANT: Record<string, "purple" | "info" | "default"> = {
  admin: "purple",
  sales_rep: "info",
  driver: "default",
};

const TONE_DOT: Record<Tone, string> = {
  neutral: "bg-gray-400",
  success: "bg-emerald-600",
  warning: "bg-amber-500",
  danger: "bg-red-500",
};

const CATEGORY_OPTIONS = [
  { value: "", label: "All activity" },
  ...Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label })),
];

function periodStart(key: string): Date | null {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (key === "today") return d;
  if (key === "7d") { d.setDate(d.getDate() - 6); return d; }
  if (key === "30d") { d.setDate(d.getDate() - 29); return d; }
  return null;
}

function toDate(value: any): Date | null {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function dayLabel(d: Date): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - day.getTime()) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
}

function timeLabel(d: Date | null): string {
  return d ? d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }) : "";
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// Where the item can still be opened. Deleted items have nothing to open.
function targetHref(log: LogDoc): string | null {
  if (!log.targetId || log.action.endsWith(".delete")) return null;
  if (log.targetType === "invoice") return `/dashboard/invoices/${log.targetId}`;
  if (log.targetType === "shop") return `/dashboard/shops/${log.targetId}`;
  if (log.targetType === "dispatch") return `/dashboard/dispatch/${log.targetId}`;
  return null;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function ActivityLogPage() {
  const { appUser } = useAuth();
  const isAdmin = appUser?.role === "admin";

  const [logs, setLogs] = useState<LogDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [period, setPeriod] = useState("7d");
  const [userFilter, setUserFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [search, setSearch] = useState("");
  const [staffNames, setStaffNames] = useState<Record<string, string>>({});

  const requestId = useRef(0);

  // Open already filtered when arriving from the Live users page
  useEffect(() => {
    const u = new URLSearchParams(window.location.search).get("user");
    if (u) setUserFilter(u);
  }, []);

  // Staff names for the person filter
  useEffect(() => {
    if (!isAdmin) return;
    return onSnapshot(
      collection(db, "users"),
      snap => {
        const map: Record<string, string> = {};
        snap.docs.forEach(d => {
          const data = d.data() as any;
          map[d.id] = data.displayName || data.email || d.id;
        });
        setStaffNames(map);
      },
      () => {}
    );
  }, [isAdmin]);

  async function load(reset: boolean) {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const constraints: QueryConstraint[] = [];
      const start = periodStart(period);
      if (start) constraints.push(where("createdAt", ">=", Timestamp.fromDate(start)));
      constraints.push(orderBy("createdAt", "desc"));
      if (!reset && lastDoc) constraints.push(startAfter(lastDoc));
      constraints.push(limit(PAGE_SIZE));

      const snap = await getDocs(query(collection(db, "activityLogs"), ...constraints));
      if (id !== requestId.current) return;

      const docs = snap.docs.map(d => ({ ...(d.data() as any), id: d.id }) as LogDoc);
      setLogs(reset ? docs : prev => [...prev, ...docs]);
      setLastDoc(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (err) {
      console.error("Activity log load error:", err);
      if (id === requestId.current) {
        setError(
          "Could not load the activity log. Check that the Firestore rules for activityLogs allow admins to read it."
        );
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (isAdmin) load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, isAdmin]);

  /* ---------------- derived ---------------- */

  const userOptions = useMemo(() => {
    const map = new Map<string, string>(Object.entries(staffNames));
    for (const l of logs) if (!map.has(l.uid)) map.set(l.uid, l.name || l.email || l.uid);
    const list = Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [{ value: "", label: "Everyone" }, ...list];
  }, [staffNames, logs]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter(l => {
      if (userFilter && l.uid !== userFilter) return false;
      if (catFilter && (l.category ?? actionMeta(l.action).category) !== catFilter) return false;
      if (!q) return true;
      return [
        actionMeta(l.action).label, l.name, l.email, l.targetLabel, l.details,
      ].some(v => (v ?? "").toLowerCase().includes(q));
    });
  }, [logs, userFilter, catFilter, search]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: LogDoc[] }[] = [];
    for (const l of shown) {
      const d = toDate(l.createdAt);
      const key = d ? d.toDateString() : "none";
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = { key, label: d ? dayLabel(d) : "No date", items: [] };
        out.push(g);
      }
      g.items.push(l);
    }
    return out;
  }, [shown]);

  const stats = useMemo(() => {
    const people = new Set(shown.map(l => l.uid));
    const deletions = shown.filter(l => l.action.endsWith(".delete")).length;
    const latest = toDate(shown[0]?.createdAt);
    return { people: people.size, deletions, latest };
  }, [shown]);

  const kpis: StatItem[] = [
    { label: "Actions", value: String(shown.length), hint: "Matching your filters" },
    { label: "People", value: String(stats.people), hint: "Who did something" },
    {
      label: "Deletions",
      value: String(stats.deletions),
      hint: stats.deletions > 0 ? <span className="text-red-700">Worth a look</span> : "None",
    },
    {
      label: "Latest",
      value: stats.latest ? timeLabel(stats.latest) : "-",
      hint: stats.latest ? dayLabel(stats.latest) : "No activity yet",
    },
  ];

  function handleExport() {
    exportToExcel(
      shown.map(l => {
        const d = toDate(l.createdAt);
        return {
          "Date": d ? d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "",
          "Time": timeLabel(d),
          "Person": l.name ?? "",
          "Email": l.email ?? "",
          "Role": ROLE_NAME[l.role ?? ""] ?? l.role ?? "",
          "Action": actionMeta(l.action).label,
          "Item": l.targetLabel ?? "",
          "Details": l.details ?? "",
          "Device": l.device ?? "",
          "IP address": l.ip ?? "",
        };
      }),
      "Activity-log",
      "Activity"
    );
  }

  const hasFilters = userFilter !== "" || catFilter !== "" || search.trim() !== "";

  if (!isAdmin) {
    return (
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:px-6">
        <Panel>
          <div className="flex flex-col items-center py-8 text-center">
            <Shield className="mb-3 h-8 w-8 text-gray-400" aria-hidden="true" />
            <p className="text-sm font-medium text-gray-900">Admin access required</p>
            <p className="mt-1 text-sm text-gray-600">Only an admin can see the activity log.</p>
          </div>
        </Panel>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6 md:py-8">
      <PageHeader
        title="Activity log"
        description="What each person did in the system, newest first"
        actions={
          <button
            type="button"
            onClick={handleExport}
            disabled={shown.length === 0}
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10"
          >
            <FileSpreadsheet className="h-4 w-4 text-gray-500" aria-hidden="true" />
            Excel
          </button>
        }
      />

      <StatStrip items={kpis} loading={loading && logs.length === 0} className="mb-6" />

      {/* Filters */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_1fr_1fr]">
        <div>
          <label htmlFor="activity-search" className="mb-1.5 block text-sm font-medium text-gray-700">
            Search
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              id="activity-search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Person, invoice, shop or detail"
              className="h-11 w-full rounded-lg border border-gray-300 bg-white pl-9 pr-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 sm:h-10 sm:text-sm"
            />
          </div>
        </div>
        <Dropdown label="Person" value={userFilter} onChange={setUserFilter} options={userOptions} />
        <Dropdown label="Type of activity" value={catFilter} onChange={setCatFilter} options={CATEGORY_OPTIONS} />
      </div>

      <div
        className="scrollbar-none -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0"
        role="group"
        aria-label="Time period"
      >
        {PERIODS.map(p => (
          <button
            key={p.key}
            type="button"
            aria-pressed={period === p.key}
            onClick={() => setPeriod(p.key)}
            className={cn(
              "inline-flex h-10 flex-shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors",
              period === p.key
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <button type="button" onClick={() => load(true)} className="flex-shrink-0 font-medium underline">
            Try again
          </button>
        </div>
      )}

      {loading && logs.length === 0 && (
        <Panel flush>
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-gray-100" />
            ))}
          </div>
        </Panel>
      )}

      {!loading && !error && shown.length === 0 && (
        <Panel>
          <div className="flex flex-col items-center py-10 text-center">
            <ClipboardList className="mb-3 h-8 w-8 text-gray-400" aria-hidden="true" />
            <p className="text-sm font-medium text-gray-900">
              {hasFilters ? "No activity matches" : "No activity recorded in this period"}
            </p>
            <p className="mt-1 text-sm text-gray-600">
              {hasFilters
                ? hasMore
                  ? "Try another filter, or load older entries below."
                  : "Try a different person, type or search."
                : "Activity appears here as people use the system."}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => { setUserFilter(""); setCatFilter(""); setSearch(""); }}
                className="mt-3 text-sm font-medium text-brand-700 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        </Panel>
      )}

      {shown.length > 0 && (
        <Panel
          title={plural(shown.length, "entry")}
          description={
            hasMore
              ? `Showing the latest ${logs.length} entries. Load more to go further back.`
              : undefined
          }
          flush
        >
          {groups.map(g => (
            <div key={g.key}>
              <div className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-4 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">{g.label}</p>
                <p className="text-xs tabular-nums text-gray-600">{plural(g.items.length, "entry")}</p>
              </div>

              <ul className="divide-y divide-gray-100 border-b border-gray-100 last:border-b-0">
                {g.items.map(l => {
                  const meta = ACTIONS[l.action] ?? actionMeta(l.action);
                  const href = targetHref(l);
                  const time = timeLabel(toDate(l.createdAt));
                  return (
                    <li key={l.id} className="flex gap-3 px-4 py-3">
                      <span
                        aria-hidden="true"
                        className={cn("mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full", TONE_DOT[meta.tone])}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <p className="text-sm text-gray-900">
                            <span className="font-medium">{l.name || l.email || "Someone"}</span>{" "}
                            <span className="text-gray-700">{meta.label.charAt(0).toLowerCase() + meta.label.slice(1)}</span>
                          </p>
                          <p className="flex-shrink-0 text-xs tabular-nums text-gray-600">{time}</p>
                        </div>

                        {(l.targetLabel || l.details) && (
                          <p className="mt-0.5 break-words text-sm text-gray-700">
                            {l.targetLabel &&
                              (href ? (
                                <Link href={href} className="font-medium text-brand-700 hover:underline">
                                  {l.targetLabel}
                                </Link>
                              ) : (
                                <span className="font-medium">{l.targetLabel}</span>
                              ))}
                            {l.targetLabel && l.details ? " · " : ""}
                            {l.details && <span className="text-gray-600">{l.details}</span>}
                          </p>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600">
                          <Badge variant={ROLE_VARIANT[l.role ?? ""] ?? "default"}>
                            {ROLE_NAME[l.role ?? ""] ?? l.role}
                          </Badge>
                          <span>{CATEGORY_LABEL[(l.category ?? meta.category) as keyof typeof CATEGORY_LABEL]}</span>
                          {l.device && <span>· {l.device}</span>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </Panel>
      )}

      {hasMore && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => load(false)}
            disabled={loading}
            className="inline-flex h-11 items-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-60 sm:h-10"
          >
            {loading ? "Loading..." : "Load older entries"}
          </button>
        </div>
      )}
    </div>
  );
}