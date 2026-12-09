"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  collection, deleteDoc, doc, getDocs, limit, orderBy,
  query, startAfter, Timestamp, where,
} from "firebase/firestore";
import type { QueryConstraint, QueryDocumentSnapshot } from "firebase/firestore";
import { ChevronRight, FileText, Plus, Search, Trash2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/Badge";
import { DeleteConfirmDialog } from "@/components/ui/DeleteConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatStrip } from "@/components/ui/StatStrip";
import type { StatItem } from "@/components/ui/StatStrip";
import { cn, formatLKR } from "@/lib/utils";
import type { Invoice, InvoiceStatus } from "@/types";
import { logActivity } from "@/lib/activityClient";

/* ------------------------------------------------------------------ */
/* Constants and helpers                                               */
/* ------------------------------------------------------------------ */

const PAGE_SIZE = 20;
const DAY = 86_400_000;

const STATUS_FILTERS = [
  { value: "",          label: "All"       },
  { value: "confirmed", label: "Confirmed" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

const STATUS_LABEL: Record<InvoiceStatus, string> = {
  confirmed: "Confirmed",
  delivered: "Delivered",
  cancelled: "Cancelled",
  draft: "Draft",
};

const STATUS_BADGE: Record<InvoiceStatus, "success" | "info" | "danger" | "default"> = {
  confirmed: "info",
  delivered: "success",
  cancelled: "danger",
  draft: "default",
};

const PAYMENT_OPTIONS = [
  { value: "",        label: "All payment types" },
  { value: "cash",    label: "Cash" },
  { value: "card",    label: "Card" },
  { value: "cheque",  label: "Cheque" },
  { value: "pending", label: "Pending / credit" },
];

function paymentText(type?: string): string {
  if (!type) return "-";
  if (type === "cash") return "Cash";
  if (type === "card") return "Card";
  if (type === "pending") return "Pending";
  if (type === "cheque_custom") return "Cheque (custom date)";
  if (type.startsWith("cheque_")) return type.replace("cheque_", "Cheque ").replace(/d$/, " days");
  return type;
}

function paymentVariant(type?: string): "success" | "info" | "warning" | "default" {
  if (type === "cash") return "success";
  if (type === "card") return "info";
  if (type === "pending") return "warning";
  return "default";
}

function matchesPayment(type: string | undefined, filter: string): boolean {
  if (!filter) return true;
  if (filter === "cheque") return !!type?.startsWith("cheque");
  return type === filter;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function toDate(value: any): Date | null {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function dayLabel(d: Date): string {
  const diff = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
  });
}

function timeLabel(d: Date | null): string {
  if (!d) return "";
  return d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
}

interface MonthRow {
  id: string;
  amount: number;
  paymentType: string;
  status: string;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function InvoicesPage() {
  const { appUser } = useAuth();
  const isAdmin = appUser?.role === "admin";

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [payFilter, setPayFilter] = useState("");
  const [search, setSearch] = useState("");
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [toDelete, setToDelete] = useState<Invoice | null>(null);

  const [monthRows, setMonthRows] = useState<MonthRow[]>([]);
  const [monthLoading, setMonthLoading] = useState(true);
  const [monthFailed, setMonthFailed] = useState(false);

  // Ignore results from a request that has been replaced by a newer one
  const requestId = useRef(0);

  async function fetchInvoices(reset = false) {
    const id = ++requestId.current;
    setLoading(true);
    setError("");

    try {
      const constraints: QueryConstraint[] = [];
      if (statusFilter) constraints.push(where("status", "==", statusFilter));
      constraints.push(orderBy("invoiceDate", "desc"));
      if (!reset && lastDoc) constraints.push(startAfter(lastDoc));
      constraints.push(limit(PAGE_SIZE));

      const snap = await getDocs(query(collection(db, "invoices"), ...constraints));
      if (id !== requestId.current) return;

      const docs = snap.docs.map(d => ({ ...d.data(), id: d.id }) as Invoice);
      setInvoices(reset ? docs : prev => [...prev, ...docs]);
      setLastDoc(snap.docs[snap.docs.length - 1] ?? null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (err) {
      console.error("Invoices load error:", err);
      if (id === requestId.current) {
        setError("Could not load invoices. Check your connection and try again.");
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }

  useEffect(() => {
    fetchInvoices(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  // This month's figures for the summary strip (one date range, no extra index needed)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const start = new Date();
        start.setDate(1);
        start.setHours(0, 0, 0, 0);
        const snap = await getDocs(query(
          collection(db, "invoices"),
          where("invoiceDate", ">=", Timestamp.fromDate(start)),
          orderBy("invoiceDate", "desc")
        ));
        if (cancelled) return;
        setMonthRows(snap.docs.map(d => {
          const data = d.data() as any;
          return {
            id: d.id,
            amount: Number(data.totalAmount) || 0,
            paymentType: data.paymentType ?? "",
            status: data.status ?? "",
          };
        }));
      } catch (err) {
        console.error("Invoice summary load error:", err);
        if (!cancelled) setMonthFailed(true);
      } finally {
        if (!cancelled) setMonthLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function handleDelete(invoice: Invoice) {
    await deleteDoc(doc(collection(db, "invoices"), invoice.id));
    logActivity("invoice.delete", { type: "invoice", id: invoice.id, label: `${invoice.invoiceNo} · ${invoice.shopName}` }, formatLKR(invoice.totalAmount));
    setInvoices(prev => prev.filter(i => i.id !== invoice.id));
    setMonthRows(prev => prev.filter(r => r.id !== invoice.id));
    setToDelete(null);
  }

  /* ---------------- derived ---------------- */

  const monthStats = useMemo(() => {
    let total = 0, count = 0, paid = 0;
    let cheque = 0, chequeCount = 0, pending = 0, pendingCount = 0;
    for (const r of monthRows) {
      if (r.status === "cancelled" || r.status === "draft") continue;
      total += r.amount;
      count += 1;
      if (r.paymentType === "cash" || r.paymentType === "card") paid += r.amount;
      else if (r.paymentType.startsWith("cheque")) { cheque += r.amount; chequeCount += 1; }
      else if (r.paymentType === "pending") { pending += r.amount; pendingCount += 1; }
    }
    return { total, count, paid, cheque, chequeCount, pending, pendingCount };
  }, [monthRows]);

  const kpis: StatItem[] = [
    {
      label: "Sales this month",
      value: monthFailed ? "-" : formatLKR(monthStats.total),
      hint: monthFailed ? "Could not load" : plural(monthStats.count, "invoice"),
    },
    {
      label: "Paid at sale",
      value: monthFailed ? "-" : formatLKR(monthStats.paid),
      hint: monthStats.total > 0
        ? `${Math.round((monthStats.paid / monthStats.total) * 100)}% of sales (cash and card)`
        : "Cash and card",
    },
    {
      label: "Cheque sales",
      value: monthFailed ? "-" : formatLKR(monthStats.cheque),
      hint: plural(monthStats.chequeCount, "invoice"),
    },
    {
      label: "Pending / credit",
      value: monthFailed ? "-" : formatLKR(monthStats.pending),
      hint: plural(monthStats.pendingCount, "invoice"),
    },
  ];

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter(inv => {
      if (!matchesPayment(inv.paymentType, payFilter)) return false;
      if (!q) return true;
      return (
        inv.shopName?.toLowerCase().includes(q) ||
        inv.invoiceNo?.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, payFilter]);

  // Invoices arrive newest first, so each day's invoices sit together
  const groups = useMemo(() => {
    const out: { key: string; label: string; total: number; items: Invoice[] }[] = [];
    for (const inv of displayed) {
      const d = toDate(inv.invoiceDate);
      const key = d ? d.toDateString() : "none";
      let g = out[out.length - 1];
      if (!g || g.key !== key) {
        g = { key, label: d ? dayLabel(d) : "No date", total: 0, items: [] };
        out.push(g);
      }
      g.items.push(inv);
      if (inv.status !== "cancelled") g.total += Number(inv.totalAmount) || 0;
    }
    return out;
  }, [displayed]);

  const total = useMemo(
    () =>
      displayed
        .filter(i => i.status !== "cancelled")
        .reduce((s, i) => s + (Number(i.totalAmount) || 0), 0),
    [displayed]
  );

  const newInvoice = (
    <Link
      href="/dashboard/invoices/new"
      className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-700 sm:h-10"
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      New invoice
    </Link>
  );

  const firstLoad = loading && invoices.length === 0;
  const clientFilter = search.trim() !== "" || payFilter !== "";
  const hasFilters = clientFilter || statusFilter !== "";

  function clearFilters() {
    setSearch("");
    setPayFilter("");
    setStatusFilter("");
  }

  /* ---------------- render ---------------- */

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6 md:py-8">
      <PageHeader
        title="Invoices"
        description="Every sale, newest first"
        actions={newInvoice}
      />

      <StatStrip items={kpis} loading={monthLoading} className="mb-6" />

      {/* Search and payment filter */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_1fr]">
        <div>
          <label htmlFor="invoice-search" className="mb-1 block text-sm font-medium text-gray-700">
            Search
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              id="invoice-search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Shop or invoice number"
              className="h-[42px] w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-950 focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
          </div>
        </div>

        <Dropdown
          label="Payment"
          value={payFilter}
          onChange={setPayFilter}
          options={PAYMENT_OPTIONS}
        />
      </div>

      {/* Status tabs */}
      <div className="mb-6 border-b border-gray-200">
        <div
          role="tablist"
          aria-label="Invoice views"
          className="scrollbar-none -mb-px flex gap-1 overflow-x-auto"
        >
          {([
            { value: "", label: "All", count: monthRows.length },
            { value: "confirmed", label: "Confirmed", count: monthRows.filter(r => r.status === "confirmed").length },
            { value: "delivered", label: "Delivered", count: monthRows.filter(r => r.status === "delivered").length },
            { value: "cancelled", label: "Cancelled", count: monthRows.filter(r => r.status === "cancelled").length },
          ] as { value: string; label: string; count: number }[]).map(f => (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={statusFilter === f.value}
              onClick={() => setStatusFilter(f.value)}
              className={cn(
                "flex flex-shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors",
                statusFilter === f.value
                  ? "border-brand-600 text-gray-900"
                  : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-800"
              )}
            >
              {f.label}
              <span className="rounded-full bg-gray-100 px-1.5 text-xs tabular-nums text-gray-600">
                {f.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => fetchInvoices(true)}
            className="flex-shrink-0 font-medium underline"
          >
            Try again
          </button>
        </div>
      )}

      {/* First load */}
      {firstLoad && (
        <Panel flush>
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-gray-100" />
            ))}
          </div>
        </Panel>
      )}

      {/* Empty */}
      {!loading && !error && displayed.length === 0 && (
        <Panel>
          <div className="flex flex-col items-center py-10 text-center">
            <FileText className="mb-3 h-8 w-8 text-gray-400" aria-hidden="true" />
            <p className="text-sm font-medium text-gray-900">
              {hasFilters ? "No invoices match" : "No invoices yet"}
            </p>
            <p className="mt-1 text-sm text-gray-600">
              {hasFilters
                ? "Try a different search, payment type or status."
                : "Create your first invoice to record a sale."}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-3 text-sm font-medium text-brand-700 hover:underline"
              >
                Clear filters
              </button>
            ) : (
              <div className="mt-4">{newInvoice}</div>
            )}
          </div>
        </Panel>
      )}

      {/* List, grouped by day */}
      {displayed.length > 0 && (
        <Panel
          title={plural(displayed.length, "invoice")}
          description={
            clientFilter ? "Search and payment filter apply to loaded invoices only" : undefined
          }
          flush
        >
          {groups.map(g => (
            <div key={g.key}>
              <div className="flex items-center justify-between gap-3 border-b border-gray-100 bg-gray-50 px-4 py-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">
                  {g.label}
                </p>
                <p className="text-xs tabular-nums text-gray-600">
                  {plural(g.items.length, "invoice")} · {formatLKR(g.total)}
                </p>
              </div>

              <ul className="divide-y divide-gray-100 border-b border-gray-100 last:border-b-0">
                {g.items.map(inv => (
                  <li key={inv.id} className="flex items-center">
                    <Link
                      href={`/dashboard/invoices/${inv.id}`}
                      className="group flex min-h-[64px] min-w-0 flex-1 items-center gap-3 px-4 py-3 transition-colors hover:bg-gray-50"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="max-w-full truncate text-sm font-medium text-gray-900">
                            {inv.shopName}
                          </p>
                          <Badge variant={paymentVariant(inv.paymentType)}>
                            {paymentText(inv.paymentType)}
                          </Badge>
                          {inv.status !== "confirmed" && (
                            <Badge variant={STATUS_BADGE[inv.status] ?? "default"}>
                              {STATUS_LABEL[inv.status] ?? inv.status}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-gray-600">
                          {inv.invoiceNo}
                          {timeLabel(toDate(inv.invoiceDate)) && ` · ${timeLabel(toDate(inv.invoiceDate))}`}
                        </p>
                      </div>

                      <p
                        className={cn(
                          "flex-shrink-0 text-sm font-semibold tabular-nums",
                          inv.status === "cancelled" ? "text-gray-400 line-through" : "text-gray-900"
                        )}
                      >
                        {formatLKR(Number(inv.totalAmount) || 0)}
                      </p>

                      <ChevronRight
                        className="h-4 w-4 flex-shrink-0 text-gray-400 group-hover:text-gray-600"
                        aria-hidden="true"
                      />
                    </Link>

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setToDelete(inv)}
                        aria-label={`Delete invoice ${inv.invoiceNo}`}
                        title="Delete invoice"
                        className="mr-3 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="flex items-center justify-between rounded-b-xl border-t border-gray-200 bg-gray-50 px-4 py-3">
            <p className="text-sm font-medium text-gray-700">
              Total <span className="font-normal text-gray-600">(excluding cancelled)</span>
            </p>
            <p className="text-sm font-semibold tabular-nums text-gray-900">{formatLKR(total)}</p>
          </div>
        </Panel>
      )}

      {hasMore && !firstLoad && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => fetchInvoices(false)}
            disabled={loading}
            className="inline-flex h-11 items-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-60 sm:h-10"
          >
            {loading ? "Loading..." : "Load more invoices"}
          </button>
        </div>
      )}

      {toDelete && (
        <DeleteConfirmDialog
          title="Delete invoice"
          description={`${toDelete.invoiceNo} - ${toDelete.shopName}\n${formatLKR(toDelete.totalAmount)} · ${paymentText(toDelete.paymentType)}`}
          onConfirm={() => handleDelete(toDelete)}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}