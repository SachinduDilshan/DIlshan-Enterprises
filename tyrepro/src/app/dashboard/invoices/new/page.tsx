"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  doc, runTransaction, serverTimestamp,
  Timestamp, getDoc, increment, setDoc,
} from "firebase/firestore";
import { ArrowLeft, Banknote, Clock, CreditCard, Landmark, Plus, Trash2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/hooks/useAuth";
import { useShops } from "@/hooks/useShops";
import { useProducts } from "@/hooks/useProducts";
import { useStock } from "@/hooks/useStock";
import { cn, formatLKR } from "@/lib/utils";
import {
  invoicesCol, invoiceItemsCol, chequesCol, stockCol,
} from "@/lib/firestore-collections";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Dropdown } from "@/components/ui/Dropdown";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { triggerAlerts } from "@/lib/triggerAlerts";
import type { Invoice } from "@/types";
import { logActivity } from "@/lib/activityClient";
import { SearchSelect } from "@/components/ui/SearchSelect";
import type { SearchOption } from "@/components/ui/SearchSelect";

/* ------------------------------------------------------------------ */
/* Types and constants                                                 */
/* ------------------------------------------------------------------ */

interface LineItem {
  productId: string;
  productName: string;
  productSku: string;
  qty: number;
  unitPrice: number;
}

type Method = "cash" | "card" | "cheque" | "pending";
type Term = "" | "15" | "30" | "45" | "60" | "custom";

const METHODS: { value: Method; label: string; desc: string; icon: React.ElementType }[] = [
  { value: "cash", label: "Cash", desc: "Paid now", icon: Banknote },
  { value: "card", label: "Card", desc: "Debit or credit card", icon: CreditCard },
  { value: "cheque", label: "Cheque", desc: "Post-dated cheque", icon: Landmark },
  { value: "pending", label: "Pending", desc: "Collect payment later", icon: Clock },
];

const CHEQUE_TERMS = [15, 30, 45, 60];

// What gets saved on the invoice. Reports read these values.
function storedPaymentType(method: Method, term: Term): string {
  if (method !== "cheque") return method;
  if (term === "" || term === "custom") return "cheque_custom";
  return `cheque_${term}d`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/* Local date helpers (no UTC shift) */

function toInputDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dateInDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toInputDate(d);
}

function daysFromToday(dateStr: string): number | null {
  if (!dateStr) return null;
  const due = new Date(`${dateStr}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

async function nextInvoiceNo(): Promise<string> {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const dateStr = `${year}${month}${day}`;

  const counterRef = doc(db, "counters", "invoices");
  const snap = await getDoc(counterRef);
  const next = (snap.exists() ? snap.data().count : 0) + 1;
  return `INV-${dateStr}-${String(next).padStart(4, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

const TYPE_LABEL: Record<string, string> = {
  bike: "Bike", three_wheeler: "3-Wheeler", car: "Car", suv: "SUV / Jeep", van: "Van",
  truck: "Truck / Lorry", bus: "Bus", tractor: "Tractor", radial: "Radial",
};

export default function NewInvoicePage() {
  const router = useRouter();
  const { appUser } = useAuth();

  const { shops } = useShops();
  const { products } = useProducts();
  const { stock } = useStock();

  const [shopId, setShopId] = useState("");
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [method, setMethod] = useState<Method>("cash");
  const [term, setTerm] = useState<Term>("");
  const [chequeNo, setChequeNo] = useState("");
  const [bank, setBank] = useState("");
  const [chequeDueDate, setChequeDueDate] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isCheque = method === "cheque";
  const isPending = method === "pending";
  const isCard = method === "card";
  const total = lineItems.reduce((s, li) => s + li.qty * li.unitPrice, 0);
  const units = lineItems.reduce((s, li) => s + li.qty, 0);
  const selectedShop = shops.find(s => s.id === shopId) ?? null;
  const balance = Number(selectedShop?.outstandingBalance) || 0;

  const todayStr = toInputDate(new Date());
  const dueIn = daysFromToday(chequeDueDate);

  const shopOptions = useMemo(
    () =>
      shops.map((s): SearchOption => ({
        value: s.id,
        label: s.name,
        hint: [s.ownerName, s.city].filter(Boolean).join(" · ") || undefined,
        keywords: [s.ownerName, s.city, (s as any).phone].filter(Boolean).join(" "),
      })),
    [shops]
  );

  // The first stock record of each tyre, the same one the invoice takes stock from
  const stockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of stock) {
      if (!map.has(s.productId)) map.set(s.productId, Number(s.qty) || 0);
    }
    return map;
  }, [stock]);

  const productOptions = useMemo(
    () =>
      products.map((p): SearchOption => {
        const avail = stockByProduct.get(p.id) ?? 0;
        const type = TYPE_LABEL[p.type] ?? p.type;
        return {
          value: p.id,
          label: p.name,
          hint: [p.sku, type].filter(Boolean).join(" · "),
          meta: `Rs ${Number(p.unitPrice || 0).toLocaleString("en-LK")}`,
          note: avail <= 0 ? "Out of stock" : `${avail} in stock`,
          noteTone: avail <= 0 ? "out" : avail <= 5 ? "low" : "ok",
          keywords: [p.size, (p as any).pattern, p.brand, type].filter(Boolean).join(" "),
          rank: avail > 0 ? 0 : 1,
        };
      }),
    [products, stockByProduct]
  );

  useEffect(() => {
    nextInvoiceNo().then(setInvoiceNo);
  }, []);

  /* ---------------- payment helpers ---------------- */

  function chooseMethod(next: Method) {
    setMethod(next);
    setError("");
    if (next !== "cheque") {
      setTerm("");
      setChequeDueDate("");
    }
  }

  function chooseTerm(next: Term) {
    setTerm(next);
    setError("");
    if (next !== "" && next !== "custom") {
      setChequeDueDate(dateInDays(parseInt(next, 10)));
    }
    // Custom date keeps whatever date is showing so it can be adjusted
  }

  /* ---------------- line item helpers ---------------- */

  function addLine() {
    setLineItems(prev => [
      ...prev,
      { productId: "", productName: "", productSku: "", qty: 1, unitPrice: 0 },
    ]);
  }

  function removeLine(index: number) {
    setLineItems(prev => prev.filter((_, i) => i !== index));
  }

  function updateLine(index: number, field: keyof LineItem, value: string | number) {
    setLineItems(prev => prev.map((li, i) => {
      if (i !== index) return li;
      if (field === "productId" && typeof value === "string") {
        const product = products.find(p => p.id === value);
        return {
          ...li,
          productId: value,
          productName: product?.name ?? "",
          productSku: product?.sku ?? "",
          unitPrice: product?.unitPrice ?? 0,
        };
      }
      return { ...li, [field]: value };
    }));
  }

  function handleQtyChange(index: number, raw: string) {
    const val = raw === "" ? 1 : parseInt(raw);
    if (!isNaN(val) && val >= 1) updateLine(index, "qty", val);
  }

  function handlePriceChange(index: number, raw: string) {
    const val = raw === "" ? 0 : parseFloat(raw);
    if (!isNaN(val) && val >= 0) updateLine(index, "unitPrice", val);
  }

  function getAvailableStock(productId: string): number {
    return stock.find(s => s.productId === productId)?.qty ?? 0;
  }

  /* ---------------- submit ---------------- */

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!shopId) { setError("Please select a shop."); return; }
    if (lineItems.length === 0) { setError("Add at least one product."); return; }
    if (lineItems.find(li => !li.productId)) {
      setError("Please select a product for each line item."); return;
    }
    if (isCheque && (!chequeNo.trim() || !bank.trim())) {
      setError("Please enter the cheque number and bank name."); return;
    }
    if (isCheque && !chequeDueDate) {
      setError("Choose when the cheque is due."); return;
    }

    for (const li of lineItems) {
      const avail = getAvailableStock(li.productId);
      if (li.qty > avail) {
        setError(`Not enough stock for ${li.productName}. Available: ${avail}`);
        return;
      }
    }

    setSaving(true);

    try {
      const paymentType = storedPaymentType(method, term);
      const firstStock = stock.find(s => s.productId === lineItems[0].productId);

      // 1. Raise the invoice counter
      const counterRef = doc(db, "counters", "invoices");
      await runTransaction(db, async tx => {
        const snap = await tx.get(counterRef);
        const next = (snap.exists() ? snap.data().count : 0) + 1;
        tx.set(counterRef, { count: next }, { merge: true });
      });

      // 2. Create the invoice
      const invoiceRef = doc(invoicesCol);
      await setDoc(invoiceRef, {
        id: invoiceRef.id,
        invoiceNo,
        shopId,
        shopName: selectedShop?.name ?? "",
        warehouseId: firstStock?.warehouseId ?? "",
        warehouseName: firstStock?.warehouseName ?? "",
        totalAmount: total,
        paymentType: paymentType as Invoice["paymentType"],
        status: "confirmed",
        notes: "",
        invoiceDate: serverTimestamp(),
        createdBy: appUser?.uid ?? "",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 3. Save the product lines
      const itemsCol = invoiceItemsCol(invoiceRef.id);
      for (const li of lineItems) {
        const itemRef = doc(itemsCol);
        await setDoc(itemRef, {
          id: itemRef.id,
          invoiceId: invoiceRef.id,
          productId: li.productId,
          productName: li.productName,
          productSku: li.productSku,
          qty: li.qty,
          unitPrice: li.unitPrice,
          lineTotal: li.qty * li.unitPrice,
        });
      }

      // 4. Reduce stock
      for (const li of lineItems) {
        const matchingStock = stock.find(s => s.productId === li.productId);
        if (matchingStock) {
          const stockRef = doc(stockCol, matchingStock.id);
          await runTransaction(db, async tx => {
            const stockSnap = await tx.get(stockRef);
            if (stockSnap.exists()) {
              const current = (stockSnap.data() as any).qty ?? 0;
              tx.update(stockRef, {
                qty: Math.max(0, current - li.qty),
                updatedAt: serverTimestamp(),
              });
            }
          });
        }
      }

      // 5. Create the cheque record
      if (isCheque && chequeDueDate) {
        const due = new Date(`${chequeDueDate}T23:59:59`);
        const chequeRef = doc(chequesCol);
        await setDoc(chequeRef, {
          id: chequeRef.id,
          shopId,
          shopName: selectedShop?.name ?? "",
          invoiceId: invoiceRef.id,
          invoiceNo,
          chequeNo: chequeNo.trim(),
          bank: bank.trim(),
          amount: total,
          dueDate: Timestamp.fromDate(due),
          status: "pending",
          createdAt: serverTimestamp(),
        });
      }

      // 6. Pending and cheque sales are owed money until paid or deposited
      if (isPending || isCheque) {
        try {
          const shopRef = doc(db, "shops", shopId);
          await runTransaction(db, async tx => {
            const shopSnap = await tx.get(shopRef);
            if (shopSnap.exists()) {
              tx.update(shopRef, {
                outstandingBalance: increment(total),
                updatedAt: serverTimestamp(),
              });
            }
          });
        } catch { }
      }

      router.push(`/dashboard/invoices/${invoiceRef.id}`)
      logActivity("invoice.create", { type: "invoice", id: invoiceRef.id, label: `${invoiceNo}${selectedShop?.name ?? ""}` }, `${formatLKR(total)} · ${paymentType}`);
      triggerAlerts();
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  }

  /* ---------------- render ---------------- */

  const termPill = (active: boolean) =>
    cn(
      "h-10 rounded-full border px-4 text-sm font-medium transition-colors",
      active
        ? "border-brand-600 bg-brand-50 text-brand-800"
        : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
    );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 pb-36 md:px-6 md:py-8 md:pb-10">
      <Link
        href="/dashboard/invoices"
        className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Invoices
      </Link>

      <PageHeader
        eyebrow={invoiceNo ? `Invoice ${invoiceNo}` : "Preparing invoice number"}
        title="New invoice"
        description="Choose the shop, add the tyres, then pick how it is paid"
      />

      <form onSubmit={handleSubmit} noValidate className="space-y-6">

        {/* 1. Customer */}
        <Panel title="1. Customer" description="Which shop is buying">
          <SearchSelect
            label="Shop *"
            value={shopId}
            onChange={v => { setShopId(v); setError(""); }}
            options={shopOptions}
            placeholder="Search shop name, owner or town..."
            emptyText="No shops match your search"
          />

          {selectedShop && (
            <dl className="mt-4 grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-gray-600">Owner</dt>
                <dd className="mt-0.5 font-medium text-gray-900">{selectedShop.ownerName || "-"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">City</dt>
                <dd className="mt-0.5 font-medium text-gray-900">{selectedShop.city || "-"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">Outstanding</dt>
                <dd className={cn("mt-0.5 font-medium", balance > 0 ? "text-amber-800" : "text-gray-900")}>
                  {balance > 0 ? formatLKR(balance) : "No balance"}
                </dd>
              </div>
            </dl>
          )}
        </Panel>

        {/* 2. Products */}
        <Panel
          title="2. Products"
          description={
            lineItems.length > 0
              ? `${plural(lineItems.length, "item")} · ${plural(units, "unit")}`
              : "Add each tyre being sold"
          }
          action={
            <Button type="button" variant="secondary" size="sm" onClick={addLine}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add product
            </Button>
          }
        >
          {lineItems.length === 0 ? (
            <button
              type="button"
              onClick={addLine}
              className="flex w-full flex-col items-center gap-1 rounded-lg border-2 border-dashed border-gray-300 px-4 py-8 text-sm text-gray-600 transition-colors hover:border-brand-400 hover:text-brand-700"
            >
              <Plus className="h-5 w-5" aria-hidden="true" />
              Add the first product
            </button>
          ) : (
            <ul className="space-y-4">
              {lineItems.map((li, idx) => {
                const avail = getAvailableStock(li.productId);
                const overStock = li.productId !== "" && li.qty > avail;

                return (
                  <li key={idx} className="rounded-lg border border-gray-200 p-3 sm:p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">
                        Item {idx + 1}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        aria-label={`Remove item ${idx + 1}`}
                        className="-mr-2 flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <SearchSelect
                      label="Tyre *"
                      value={li.productId}
                      onChange={id => updateLine(idx, "productId", id)}
                      options={productOptions}
                      placeholder="Search size, pattern or code..."
                      emptyText="No tyres match. Try the size, for example 165/70 R13."
                    />

                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <Input
                        label="Quantity"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={li.qty === 0 ? "" : li.qty}
                        onChange={e => handleQtyChange(idx, e.target.value)}
                      />
                      <Input
                        label="Unit price (Rs)"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={li.unitPrice === 0 ? "" : li.unitPrice}
                        onChange={e => handlePriceChange(idx, e.target.value)}
                      />
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                      {li.productId ? (
                        <span className={overStock ? "font-medium text-red-700" : "text-gray-600"}>
                          {overStock ? `Only ${avail} in stock` : `${avail} in stock`}
                        </span>
                      ) : (
                        <span />
                      )}
                      <span className="font-semibold tabular-nums text-gray-900">
                        {formatLKR(li.qty * li.unitPrice)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {/* 3. Payment */}
        <Panel title="3. Payment" description="How the shop pays">
          <div
            role="radiogroup"
            aria-label="Payment method"
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            {METHODS.map(({ value, label, desc, icon: Icon }) => {
              const selected = method === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => chooseMethod(value)}
                  className={cn(
                    "flex min-h-[88px] flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors",
                    selected
                      ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600"
                      : "border-gray-300 bg-white hover:bg-gray-50"
                  )}
                >
                  <Icon
                    className={cn("h-5 w-5", selected ? "text-brand-700" : "text-gray-600")}
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-gray-900">{label}</span>
                  <span className="text-xs text-gray-600">{desc}</span>
                </button>
              );
            })}
          </div>

          {isCheque && (
            <div className="mt-5 space-y-4 border-t border-gray-100 pt-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Bank *"
                  placeholder="e.g. Commercial Bank"
                  value={bank}
                  onChange={e => setBank(e.target.value)}
                />
                <Input
                  label="Cheque number *"
                  placeholder="e.g. 001234"
                  value={chequeNo}
                  onChange={e => setChequeNo(e.target.value)}
                />
              </div>

              <div>
                <p className="mb-2 text-sm font-medium text-gray-700">When is the cheque due? *</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Cheque due date options">
                  {CHEQUE_TERMS.map(n => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={term === String(n)}
                      onClick={() => chooseTerm(String(n) as Term)}
                      className={termPill(term === String(n))}
                    >
                      {n} days
                    </button>
                  ))}
                  <button
                    type="button"
                    aria-pressed={term === "custom"}
                    onClick={() => chooseTerm("custom")}
                    className={termPill(term === "custom")}
                  >
                    Custom date
                  </button>
                </div>

                {term === "" && (
                  <p className="mt-2 text-xs text-gray-600">
                    Pick a time period, or choose Custom date to enter your own.
                  </p>
                )}

                {term !== "" && (
                  <div className="mt-3 space-y-3">
                    <Input
                      label="Due date (you can change it)"
                      type="date"
                      min={todayStr}
                      value={chequeDueDate}
                      onChange={e => {
                        setChequeDueDate(e.target.value);
                        setTerm("custom");
                      }}
                    />
                    {chequeDueDate && (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
                        <span className="text-sm text-amber-900">
                          {dueIn === 0
                            ? "Due today"
                            : dueIn === 1
                              ? "Due tomorrow"
                              : dueIn !== null && dueIn > 1
                                ? `Due in ${dueIn} days`
                                : "Due date"}
                        </span>
                        <span className="text-right text-sm font-semibold text-amber-900">
                          {new Date(`${chequeDueDate}T12:00:00`).toLocaleDateString("en-GB", {
                            day: "numeric", month: "long", year: "numeric",
                          })}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {isPending && (
            <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              This invoice will be added to the shop's outstanding balance. Collect payment later.
            </p>
          )}

          {isCard && (
            <p className="mt-5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
              Confirm the card payment has gone through on the terminal before saving.
            </p>
          )}
        </Panel>

        {/* Total and confirm. Stays visible while scrolling. */}
        <div className="sticky bottom-16 z-30 -mx-4 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur md:bottom-0 md:mx-0 md:rounded-xl md:border">
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
            >
              {error}
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-gray-600">
                {lineItems.length === 0
                  ? "No items yet"
                  : `${plural(lineItems.length, "item")} · ${plural(units, "unit")}`}
              </p>
              <p className="text-xl font-semibold tabular-nums text-gray-900">{formatLKR(total)}</p>
            </div>
            <Button type="submit" size="lg" loading={saving}>
              Confirm invoice
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}