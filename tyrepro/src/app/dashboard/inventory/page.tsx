"use client";

import { useEffect, useMemo, useState } from "react";
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch,
} from "firebase/firestore";
import { ArrowLeftRight, CheckCircle2, FileUp, Loader2, Minus, Package, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { stockCol, transfersCol, productsCol } from "@/lib/firestore-collections";
import { useStock } from "@/hooks/useStock";
import { useAuth } from "@/hooks/useAuth";
import { useNotifications } from "@/hooks/useNotifications";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Dropdown } from "@/components/ui/Dropdown";
import { QuantityInput } from "@/components/ui/QuantityInput";
import { DeleteConfirmDialog } from "@/components/ui/DeleteConfirmDialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { StatStrip } from "@/components/ui/StatStrip";
import type { StatItem } from "@/components/ui/StatStrip";
import { cn } from "@/lib/utils";
import type { Product, Stock, TyreType } from "@/types";
import { logActivity } from "@/lib/activityClient";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const WAREHOUSES = [
  { value: "", label: "All warehouses" },
  { value: "kurunegala", label: "Kurunegala" },
  { value: "anuradhapura", label: "Anuradhapura" },
];

const WH_OPTIONS = WAREHOUSES.slice(1);

function whLabel(id: string): string {
  return WAREHOUSES.find(w => w.value === id)?.label ?? id;
}

const BRANDS = ["CEAT", "ORION", "CEAT/ALTURA", "Other"];

const TYRE_TYPES: { value: TyreType; label: string; sizes: string }[] = [
  { value: "bike", label: "Bike", sizes: "e.g. 2.75-17, 3.00-17" },
  { value: "three_wheeler", label: "3-Wheeler", sizes: "e.g. 400-8, 4.00-8" },
  { value: "car", label: "Car", sizes: "e.g. 165/70 R13, 185/65 R15" },
  { value: "suv", label: "SUV / Jeep", sizes: "e.g. 215/65 R16, 265/70 R17" },
  { value: "van", label: "Van", sizes: "e.g. 195/70 R15, 165 R13" },
  { value: "truck", label: "Truck / Lorry", sizes: "e.g. 7.50-16, 10.00-20" },
  { value: "bus", label: "Bus", sizes: "e.g. 8.25-20, 9.00-20" },
  { value: "tractor", label: "Tractor", sizes: "e.g. 6.00-16, 7.50-16" },
  { value: "radial", label: "Radial", sizes: "e.g. 175/65 R14, 205/55 R16" },
];

const TUBE_TYPES = [
  { value: "tube_type", label: "Tube type" },
  { value: "tubeless", label: "Tubeless" },
];

const VEHICLE_OPTIONS = [
  { value: "", label: "All vehicle types" },
  ...TYRE_TYPES.map(t => ({ value: t.value as string, label: t.label })),
];

const QUICK_REASONS = {
  add: ["New stock received", "Customer return", "Stock count correction"],
  remove: ["Damaged", "Stock count correction", "Used in shop"],
};

const btnPrimary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-700 sm:h-10";
const btnOutline =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 sm:h-10";
const btnSmall =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";
const btnIcon =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-700";

const chip = (active: boolean) =>
  cn(
    "rounded-full border px-3.5 py-2 text-sm font-medium transition-colors",
    active
      ? "border-brand-600 bg-brand-50 text-brand-800"
      : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
  );

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

type StockStatus = "out" | "low" | "ok";

function numOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function parseQty(text: string): number {
  const n = parseInt(text, 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function stockStatus(s: Stock): StockStatus {
  const qty = numOr(s.qty, 0);
  const reorder = numOr(s.reorderLevel, 10);
  if (qty <= 0) return "out";
  if (qty <= reorder) return "low";
  return "ok";
}

function typeLabel(type?: string): string {
  return TYRE_TYPES.find(t => t.value === type)?.label ?? type ?? "";
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/* ------------------------------------------------------------------ */
/* Small shared pieces                                                 */
/* ------------------------------------------------------------------ */

function StockBar({ qty, reorderLevel }: { qty: number; reorderLevel: number }) {
  const pct = reorderLevel > 0 ? Math.min((qty / (reorderLevel * 3)) * 100, 100) : 50;
  const color =
    qty <= 0 ? "bg-gray-300"
      : qty <= reorderLevel ? "bg-orange-600"
        : "bg-emerald-600";
  return (
    <div aria-hidden="true" className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
      <div className={cn("h-full rounded-full", color)} style={{ width: `${Math.max(pct, 4)}%` }} />
    </div>
  );
}

function StockTag({ kind }: { kind: "low" | "out" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase leading-4 tracking-wide text-white",
        kind === "low" ? "bg-orange-700" : "bg-red-600"
      )}
    >
      {kind === "low" ? "Running low" : "Out of stock"}
    </span>
  );
}

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
      {message}
    </div>
  );
}

function QuickReasons({
  options, value, onPick,
}: {
  options: string[];
  value: string;
  onPick: (reason: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Quick reasons">
      {options.map(r => (
        <button key={r} type="button" aria-pressed={value === r} onClick={() => onPick(r)} className={chip(value === r)}>
          {r}
        </button>
      ))}
    </div>
  );
}

function BeforeAfter({
  rows,
}: {
  rows: { label: string; before: number; after: number }[];
}) {
  return (
    <div className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-gray-50 text-sm">
      {rows.map(r => (
        <div key={r.label} className="flex items-center justify-between gap-3 px-3 py-2.5">
          <span className="text-gray-700">{r.label}</span>
          <span className="tabular-nums text-gray-900">
            <span className="text-gray-600">{r.before}</span>
            <span className="mx-2 text-gray-500" aria-hidden="true">to</span>
            <span className="sr-only"> to </span>
            <span className="font-semibold">{r.after}</span>
            <span className="ml-1 text-gray-600">units</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add or remove stock on one row                                      */
/* ------------------------------------------------------------------ */

function AdjustStockModal({
  item, mode, onClose, onStockChanged,
}: {
  item: Stock;
  mode: "add" | "remove";
  onClose: () => void;
  onStockChanged: () => void;
}) {
  const adding = mode === "add";
  const [qtyText, setQtyText] = useState("1");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [qtyError, setQtyError] = useState("");
  const [error, setError] = useState("");

  const current = numOr(item.qty, 0);
  const qty = parseQty(qtyText);
  const after = adding ? current + qty : Math.max(0, current - qty);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError("");

    if (qty < 1) { setQtyError("Enter how many units."); return; }
    if (!adding && qty > current) { setQtyError(`Only ${current} units are in stock.`); return; }

    setSaving(true);
    try {
      await runTransaction(db, async tx => {
        const ref = doc(stockCol, item.id);
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("Stock record not found.");
        const latest = numOr((snap.data() as Stock).qty, 0);
        if (!adding && qty > latest) throw new Error(`Only ${latest} units are in stock now.`);
        tx.update(ref, {
          qty: adding ? latest + qty : latest - qty,
          updatedAt: serverTimestamp(),
        });
      });

      await addDoc(collection(db, "stockAdjustments"), {
        stockId: item.id,
        warehouseId: item.warehouseId,
        warehouseName: item.warehouseName,
        productId: item.productId,
        productName: item.productName,
        mode,
        qty,
        reason: reason.trim() || null,
        adjustedAt: serverTimestamp(),
      });

      logActivity(adding ? "stock.adjust_add" : "stock.adjust_remove", {
        type: "stock",
        id: item.id, label: `${item.productName} · ${item.warehouseName}`
      }, `${qty} units${reason.trim() ? ` · ${reason.trim()}` : ""}`);
      onStockChanged();
      onClose();
    } catch (err: any) {
      setError(err?.message ?? "Could not update the stock.");
      setSaving(false);
    }
  }

  return (
    <Modal
      title={adding ? "Add stock" : "Remove stock"}
      subtitle={`${item.productName} · ${item.warehouseName}`}
      onClose={onClose}
      size="sm"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="adjust-stock-form"
            variant={adding ? "primary" : "danger"}
            className="flex-1"
            loading={saving}
          >
            {adding ? "Add stock" : "Remove stock"}
          </Button>
        </div>
      }
    >
      <form id="adjust-stock-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        <QuantityInput
          label={adding ? "Units to add *" : "Units to remove *"}
          value={qtyText}
          onChange={v => { setQtyText(v); setQtyError(""); setError(""); }}
          max={adding ? undefined : current}
          error={qtyError}
          hint={!adding ? `${current} units in stock` : undefined}
        />

        <BeforeAfter rows={[{ label: item.warehouseName, before: current, after }]} />

        <div>
          <p className="mb-2 text-sm font-medium text-gray-700">
            Reason <span className="font-normal text-gray-600">(optional)</span>
          </p>
          <QuickReasons options={QUICK_REASONS[mode]} value={reason} onPick={setReason} />
          <Input
            className="mt-3"
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder="Or type your own reason"
            aria-label="Reason"
            maxLength={120}
          />
        </div>

        <FormError message={error} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Add stock to a warehouse                                            */
/* ------------------------------------------------------------------ */

function AddStockModal({
  products, stock, onClose, onStockChanged,
}: {
  products: Product[];
  stock: Stock[];
  onClose: () => void;
  onStockChanged: () => void;
}) {
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("anuradhapura");
  const [qtyText, setQtyText] = useState("");
  const [reorderText, setReorderText] = useState("10");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ product?: string; qty?: string; reorder?: string; form?: string }>({});

  const selectedProduct = products.find(p => p.id === productId);
  const existing = stock.find(s => s.warehouseId === warehouseId && s.productId === productId);
  const current = existing ? numOr(existing.qty, 0) : 0;
  const qty = parseQty(qtyText);

  const productOptions = useMemo(
    () =>
      products.map(p => ({
        value: p.id,
        label: p.name,
        hint: `${p.sku} · ${typeLabel(p.type)}`,
      })),
    [products]
  );

  // Suggest the reorder level already saved for this product and warehouse
  useEffect(() => {
    setReorderText(String(existing ? numOr(existing.reorderLevel, 10) : 10));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, warehouseId]);

  function clear(field: keyof typeof errors) {
    setErrors(prev => ({ ...prev, [field]: undefined, form: undefined }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const reorder = parseInt(reorderText, 10);
    const next: typeof errors = {};
    if (!productId) next.product = "Choose a product.";
    if (qty < 1) next.qty = "Enter how many units you are adding.";
    if (!Number.isFinite(reorder) || reorder < 1) next.reorder = "Enter a number of 1 or more.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const stockDocId = `${warehouseId}_${productId}`;
      const stockRef = doc(stockCol, stockDocId);

      await runTransaction(db, async tx => {
        const snap = await tx.get(stockRef);
        if (snap.exists()) {
          tx.update(stockRef, {
            qty: numOr((snap.data() as Stock).qty, 0) + qty,
            reorderLevel: reorder,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(stockRef, {
            id: stockDocId,
            warehouseId,
            warehouseName: whLabel(warehouseId),
            productId,
            productName: selectedProduct?.name ?? "",
            productSku: selectedProduct?.sku ?? "",
            productType: selectedProduct?.type ?? "bike",
            qty,
            reorderLevel: reorder,
            updatedAt: serverTimestamp(),
          });
        }
      });
      logActivity("stock.add", { type: "stock", id: stockDocId, label: `${selectedProduct?.name ?? ""} · ${whLabel(warehouseId)}` }, `${qty} units`);

      onStockChanged();
      onClose();
    } catch (err: any) {
      setErrors({ form: err?.message ?? "Could not add the stock." });
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Add stock to warehouse"
      subtitle="Record tyres received into a warehouse"
      onClose={onClose}
      size="md"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="add-stock-form" className="flex-1" loading={saving}>
            Add stock
          </Button>
        </div>
      }
    >
      <form id="add-stock-form" onSubmit={handleSave} noValidate className="space-y-4">
        <Dropdown
          label="Product *"
          value={productId}
          onChange={v => { setProductId(v); clear("product"); }}
          options={productOptions}
          placeholder="Choose a product..."
          error={errors.product}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Dropdown
            label="Warehouse *"
            value={warehouseId}
            onChange={v => setWarehouseId(v)}
            options={WH_OPTIONS}
          />
          <Input
            label="Low stock warning at"
            type="number"
            min={1}
            value={reorderText}
            onChange={e => { setReorderText(e.target.value); clear("reorder"); }}
            hint="You are warned when stock falls to this number"
            error={errors.reorder}
          />
        </div>

        <QuantityInput
          label="Units to add *"
          value={qtyText}
          onChange={v => { setQtyText(v); clear("qty"); }}
          error={errors.qty}
        />

        {productId && (
          <div className="space-y-2">
            <BeforeAfter
              rows={[{ label: whLabel(warehouseId), before: current, after: current + qty }]}
            />
            {!existing && (
              <p className="text-xs text-gray-600">
                This product is not in {whLabel(warehouseId)} yet, so a new stock record will be created.
              </p>
            )}
          </div>
        )}

        <FormError message={errors.form} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Transfer between warehouses                                         */
/* ------------------------------------------------------------------ */

function TransferModal({ stock, onClose }: { stock: Stock[]; onClose: () => void }) {
  const { appUser } = useAuth();

  const [fromWh, setFromWh] = useState("kurunegala");
  const [toWh, setToWh] = useState("anuradhapura");
  const [productId, setProductId] = useState("");
  const [qtyText, setQtyText] = useState("1");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ product?: string; qty?: string; form?: string }>({});

  const fromStock = stock.filter(s => s.warehouseId === fromWh && numOr(s.qty, 0) > 0);
  const selected = fromStock.find(s => s.productId === productId);
  const fromQty = selected ? numOr(selected.qty, 0) : 0;
  const toRecord = stock.find(s => s.warehouseId === toWh && s.productId === productId);
  const toQty = toRecord ? numOr(toRecord.qty, 0) : 0;
  const qty = parseQty(qtyText);

  const productOptions = fromStock.map(s => ({
    value: s.productId,
    label: s.productName,
    hint: `${numOr(s.qty, 0)} available · ${s.productSku}`,
  }));

  function changeFrom(v: string) {
    setFromWh(v);
    setProductId("");
    setErrors({});
    if (v === toWh) setToWh(WH_OPTIONS.find(w => w.value !== v)?.value ?? "");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const next: typeof errors = {};
    if (!selected) next.product = "Choose the product to move.";
    else if (qty < 1) next.qty = "Enter how many units to move.";
    else if (qty > fromQty) next.qty = `Only ${fromQty} units are available.`;
    if (!next.product && fromWh === toWh) next.form = "Choose two different warehouses.";
    setErrors(next);
    if (Object.keys(next).length > 0 || !selected) return;

    setSaving(true);
    try {
      const fromLabel = whLabel(fromWh);
      const toLabel = whLabel(toWh);
      const fromDocId = `${fromWh}_${selected.productId}`;
      const toDocId = `${toWh}_${selected.productId}`;

      // Move the stock first, so a failed transfer never leaves a record behind
      await runTransaction(db, async tx => {
        const fromRef = doc(stockCol, fromDocId);
        const toRef = doc(stockCol, toDocId);
        const fromSnap = await tx.get(fromRef);
        const toSnap = await tx.get(toRef);

        if (!fromSnap.exists()) throw new Error("Source stock not found.");
        const available = numOr((fromSnap.data() as Stock).qty, 0);
        if (available < qty) throw new Error(`Only ${available} units are available now.`);

        tx.update(fromRef, { qty: available - qty, updatedAt: serverTimestamp() });

        if (toSnap.exists()) {
          tx.update(toRef, {
            qty: numOr((toSnap.data() as Stock).qty, 0) + qty,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(toRef, {
            ...fromSnap.data(),
            id: toDocId,
            warehouseId: toWh,
            warehouseName: toLabel,
            qty,
            updatedAt: serverTimestamp(),
          });
        }
      });

      const transferRef = doc(transfersCol);
      await setDoc(transferRef, {
        id: transferRef.id,
        fromWarehouseId: fromWh,
        fromWarehouseName: fromLabel,
        toWarehouseId: toWh,
        toWarehouseName: toLabel,
        productId: selected.productId,
        productName: selected.productName,
        productSku: selected.productSku,
        qty,
        status: "completed",
        createdBy: appUser?.uid ?? "",
        transferDate: serverTimestamp(),
        completedAt: serverTimestamp(),
      });
      logActivity("stock.transfer", { type: "stock", id: transferRef.id, label: selected.productName }, `${qty} units, ${fromLabel} to ${toLabel}`);

      onClose();
    } catch (err: any) {
      setErrors({ form: err?.message ?? "The transfer failed." });
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Transfer stock"
      subtitle="Move tyres from one warehouse to another"
      onClose={onClose}
      size="md"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="transfer-stock-form" className="flex-1" loading={saving}>
            Transfer
          </Button>
        </div>
      }
    >
      <form id="transfer-stock-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Dropdown label="From *" value={fromWh} onChange={changeFrom} options={WH_OPTIONS} />
          <Dropdown
            label="To *"
            value={toWh}
            onChange={v => { setToWh(v); setErrors({}); }}
            options={WH_OPTIONS.filter(w => w.value !== fromWh)}
          />
        </div>

        <Dropdown
          label="Product *"
          value={productId}
          onChange={v => { setProductId(v); setErrors({}); }}
          options={productOptions}
          placeholder={
            fromStock.length === 0
              ? `Nothing in stock at ${whLabel(fromWh)}`
              : "Choose a product..."
          }
          error={errors.product}
          disabled={fromStock.length === 0}
        />

        <QuantityInput
          label="Units to move *"
          value={qtyText}
          onChange={v => { setQtyText(v); setErrors({}); }}
          max={selected ? fromQty : undefined}
          error={errors.qty}
          hint={selected ? `${fromQty} available at ${whLabel(fromWh)}` : undefined}
        />

        {selected && qty > 0 && qty <= fromQty && (
          <BeforeAfter
            rows={[
              { label: whLabel(fromWh), before: fromQty, after: fromQty - qty },
              { label: whLabel(toWh), before: toQty, after: toQty + qty },
            ]}
          />
        )}

        <FormError message={errors.form} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* CEAT PDF price-list import                                          */
/* ------------------------------------------------------------------ */

type ImportAction = "add" | "update" | "skip";
type MatchKind = "exact" | "possible";
type RowFilter = "all" | "new" | "changed" | "same" | "possible";

type CeatBaseRow = {
  size: string;
  brand: string;
  type: TyreType;
  pattern: string;
  plyRating: number | null;
  construction: "tube_type" | "tubeless";
  dealerPrice: number;
  dealerNettPrice: number;
  supplierCategory: string;
  effectiveDate: string;
};

type CeatImportRow = CeatBaseRow & {
  key: string;
  match?: Product;
  matchKind?: MatchKind;
  repeated?: boolean;
  action: ImportAction;
};

const importInput =
  "mt-1 h-9 w-full rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100";

function normalizeProductPart(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Map the supplier's section headings to the vehicle types supported by the
 * existing catalogue. Keep the original heading separately in
 * supplierCategory so narrower CEAT segments (TBR, LTR, Industrial, Graders)
 * are not lost even when they share the catalogue's broad Truck type.
 */
function inferCeatType(category: string, size: string, pattern = ""): TyreType {
  const c = category.toUpperCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
  const p = pattern.toUpperCase();

  // Exact vehicle sections in the CEAT price list.
  if (/THREE\s*WHEELER/.test(c)) return "three_wheeler";
  if (/MOTORCYCLE|SCOOTER/.test(c)) return "bike";
  if (/AGRICULTURAL/.test(c)) return "tractor";
  if (/SUV\s+RADIAL|RADIAL\s+SUV/.test(c)) return "suv";
  if (/PASS(?:ENGER)?\.?\s*VAN|RADIAL\s+VAN/.test(c)) return "van";
  if (/PASS(?:ENGER)?\.?\s*CAR|RADIAL\s+CAR/.test(c)) return "car";
  // The supplier groups Jeep applications with light-truck tyres; use the
  // catalogue's existing SUV / Jeep vehicle type for that combined section.
  if (/JEEP/.test(c) && /LIGHT TRUCK/.test(c)) return "suv";

  // The combined TRUCK/BUS section contains individual bus products such as
  // BUS SPECIAL. Classify those as Bus; the remaining rows are Truck.
  if (/\bBUS\b/.test(c) && !/TRUCK/.test(c)) return "bus";
  if (/BUS\s+SPECIAL/.test(p)) return "bus";

  // CEAT's LTR, TBR, Light Truck & Jeep, Industrial and Grader sections are
  // commercial/heavy-duty applications. The current Product/TyreType model
  // has no separate LTR, TBR, Industrial or Grader enum, so map them to Truck
  // while preserving their exact PDF heading in supplierCategory.
  if (/TRUCK|\bTBR\b|\bLTR\b|JEEP|INDUSTRIAL|GRADER/.test(c)) return "truck";

  // Europe Range has no vehicle heading. Use explicit pattern hints first,
  // then tyre width as a fallback; mark the original section for review.
  if (/EUROPE\s+RANGE/.test(c)) {
    if (/SUV|CZAR|CROSS\s*DRIVE/.test(p)) return "suv";
    if (/VAN/.test(p)) return "van";
    if (/TRUCK|TBR/.test(p)) return "truck";
    const width = Number(size.match(/^\s*(\d{3})/)?.[1] ?? 0);
    return width >= 245 ? "suv" : "car";
  }

  // Unknown supplier sections should remain visible as a conservative car
  // classification rather than being silently labelled as a truck.
  return "car";
}

function parseCeatPriceListLines(lines: string[]): CeatBaseRow[] {
  const rows: CeatBaseRow[] = [];
  let category = "";
  let construction: "tube_type" | "tubeless" = "tube_type";
  let effectiveDate = "";
  const ignoredSections = /FLAPS|\bTUBES\b/i;
  // Match the actual CEAT PDF section names, including headings that were
  // previously missed (TRUCK, JEEP/LIGHT TRUCK and passenger radial variants).
  const categoryPattern = /^(TRUCK\s*\/\s*BUS|TRUCK(?:\s*\(.*\))?|BUS(?:\s*\(.*\))?|JEEP\s*\/\s*LIGHT TRUCK|LIGHT TRUCK(?:\s*&\s*JEEP)?|LIGHT TRUCK & TRUCK RADIAL|LTR|TBR|PASS(?:ENGER)?\.?\s*CAR(?:\s+RADIAL)?|PASS(?:ENGER)?\.?\s*VAN(?:\s+RADIAL)?|SUV RADIAL|RADIAL CAR|RADIAL VAN|THREE WHEELER|MOTORCYCLE|SCOOTER|AGRICULTURAL|INDUSTRIALS?|GRADERS?(?:\s*\/\s*INDUSTRIAL)?|EUROPE RANGE|FLAPS)/i;

  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    const dateMatch = line.match(/EFFECTIVE\s+(\d{1,2}(?:ST|ND|RD|TH)?\s+[A-Z]+\s+\d{4})/i);
    if (dateMatch) {
      const parsed = new Date(dateMatch[1].replace(/(ST|ND|RD|TH)/i, ""));
      if (!Number.isNaN(parsed.getTime())) effectiveDate = parsed.toISOString().slice(0, 10);
    }
    if (categoryPattern.test(line) && !/[\d,]{3,}/.test(line)) {
      category = line;
      // Reset the section default so a previous tubeless heading cannot leak
      // into the next category. Explicit row markers still take precedence.
      construction = /TUBELESS/i.test(line) ? "tubeless" : "tube_type";
      continue;
    }
    if (/^MOTORCYCLE\s*\(TUBELESS\)/i.test(line) || /^SCOOTER\s*\(TUBELESS\)/i.test(line)) construction = "tubeless";
    if (/^MOTORCYCLE\s*\(TUBE TYPE\)/i.test(line) || /^SCOOTER\s*\(TUBE TYPE\)/i.test(line)) construction = "tube_type";

    // Rows end with dealer price and dealer nett price. Extract the two
    // amounts first, then parse the variable-width size/brand/PR/pattern area.
    const priceMatch = line.match(/^(.*?)\s+([\d,]{3,})\s+([\d,]{3,})$/);
    if (!priceMatch) continue;
    const beforePrices = priceMatch[1].trim();
    const brandMatch = beforePrices.match(/\b(CEAT(?:\s*\/\s*ALTURA)?|ORION|RPG)\b/i);
    if (!brandMatch) continue;
    const brand = brandMatch[1].replace(/\s+/g, "").toUpperCase();
    const brandIndex = brandMatch.index ?? 0;
    const size = beforePrices.slice(0, brandIndex).trim();
    let tail = beforePrices.slice(brandIndex + brandMatch[0].length).trim();
    if (!size || !/\d/.test(size)) continue;
    // PR is optional. Some supplier rows have a blank PR cell; INDIA is a
    // manufacturing-origin marker, not a ply rating.
    const firstToken = tail.match(/^(\d{1,2})\s*/);
    let plyRating: number | null = null;
    if (firstToken) {
      if (/^\d{1,2}$/.test(firstToken[1])) plyRating = Number(firstToken[1]);
      tail = tail.slice(firstToken[0].length).trim();
    }
    const pattern = tail;
    if (!pattern) continue;

    // The supplier's tubes and flaps are not tyre products in the current
    // catalogue model, so keep them out rather than misclassifying them.
    if (ignoredSections.test(category) || /BUTYL TUBE/i.test(pattern)) continue;
    const rowType = inferCeatType(category, size, pattern);
    const rowConstruction = /\bTL\b|\(TL\)/i.test(pattern) ? "tubeless"
      : /\bTTF?\b|\(TT\)/i.test(pattern) ? "tube_type"
        : /TUBELESS/i.test(category) ? "tubeless"
          : /TUBE TYPE/i.test(category) ? "tube_type"
            : ["car", "suv", "van", "radial"].includes(rowType) ? "tubeless" : construction;
    const dealerPrice = Number(priceMatch[2].replace(/,/g, ""));
    const dealerNettPrice = Number(priceMatch[3].replace(/,/g, ""));
    if (!Number.isFinite(dealerPrice) || dealerPrice <= 0 || !Number.isFinite(dealerNettPrice) || dealerNettPrice <= 0) continue;
    rows.push({
      size, brand, type: rowType, pattern, plyRating,
      construction: rowConstruction, dealerPrice, dealerNettPrice,
      supplierCategory: category || "Uncategorised", effectiveDate,
    });
  }
  return rows;
}

function importedSku(row: Pick<CeatBaseRow, "size" | "brand" | "type" | "construction" | "plyRating" | "pattern">): string {
  const parts = [row.size, row.brand, row.type, row.construction, row.plyRating ?? "NA", row.pattern]
    .map(v => String(v).toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, ""));
  return parts.join("-").slice(0, 90);
}

function productConstruction(p: Product): "tube_type" | "tubeless" {
  const c = (p as any).construction;
  if (c === "tubeless" || c === "tube_type") return c;
  if (/-TL$/i.test(String(p.sku ?? "")) || /tubeless/i.test(String(p.name ?? ""))) return "tubeless";
  return "tube_type";
}

/**
 * Find the catalogue product a price list row belongs to.
 * exact    = same SKU, or same size, brand, type, construction and pattern
 * possible = an older product with no pattern saved that looks like the same tyre
 */
function findImportMatch(
  row: CeatBaseRow,
  products: Product[]
): { product: Product; kind: MatchKind } | null {
  const sku = importedSku(row);
  const bySku = products.find(p => p.sku === sku);
  if (bySku) return { product: bySku, kind: "exact" };

  const sameBase = products.filter(p =>
    normalizeProductPart(p.brand) === normalizeProductPart(row.brand) &&
    normalizeProductPart(p.size) === normalizeProductPart(row.size) &&
    p.type === row.type &&
    productConstruction(p) === row.construction
  );

  const pattern = normalizeProductPart(row.pattern);
  const exact = sameBase.find(p => {
    const known = normalizeProductPart((p as any).pattern);
    if (!known || known !== pattern) return false;
    const ply = (p as any).plyRating;
    return !ply || !row.plyRating || ply === row.plyRating;
  });
  if (exact) return { product: exact, kind: "exact" };

  const older = sameBase.filter(p => !normalizeProductPart((p as any).pattern));
  if (older.length === 1) return { product: older[0], kind: "possible" };
  return null;
}

function priceChanged(row: CeatImportRow): boolean {
  if (!row.match) return false;
  const oldPrice = Math.round(Number(row.match.unitPrice) || 0);
  const oldNett = Math.round(Number((row.match as any).dealerNettPrice) || 0);
  return oldPrice !== Math.round(row.dealerPrice) || oldNett !== Math.round(row.dealerNettPrice);
}

function rowStatus(row: CeatImportRow): "new" | "changed" | "same" | "possible" {
  if (!row.match) return "new";
  if (row.matchKind === "possible") return "possible";
  return priceChanged(row) ? "changed" : "same";
}

function rs(n: number): string {
  return `Rs ${Math.round(n).toLocaleString("en-LK")}`;
}

function CeatPdfImportModal({
  products, onClose,
}: {
  products: Product[];
  onClose: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<CeatImportRow[]>([]);
  const [filter, setFilter] = useState<RowFilter>("all");
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [imported, setImported] = useState<{ created: number; updated: number; skipped: number } | null>(null);

  async function handleFile(nextFile?: File) {
    setError(""); setNotice(""); setRows([]); setImported(null); setFilter("all");
    if (!nextFile) return;
    if (nextFile.type !== "application/pdf" && !nextFile.name.toLowerCase().endsWith(".pdf")) {
      setError("Choose a PDF price list."); return;
    }
    if (nextFile.size > 20 * 1024 * 1024) {
      setError("The PDF is larger than 20 MB. Please use a smaller file."); return;
    }
    setFile(nextFile);
    setProcessing(true);
    try {
      // Install pdfjs-dist in the project. Parsing runs in the browser; the PDF
      // is not sent to a third-party service or stored in Firebase Storage.
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      // Load the matching PDF.js worker as an external ES module. Do not use
      // new URL(..., import.meta.url) here: Next.js may bundle the .mjs worker
      // as a classic asset and Terser then fails on import.meta/module syntax.
      // Pinning the worker to pdfjs.version keeps the API and worker versions aligned.
      pdfjs.GlobalWorkerOptions.workerSrc =
        `https://unpkg.com/pdfjs-dist@${pdfjs.version}/legacy/build/pdf.worker.min.mjs`;
      const data = new Uint8Array(await nextFile.arrayBuffer());
      const pdf = await pdfjs.getDocument({ data }).promise;
      const lines: string[] = [];
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
        const page = await pdf.getPage(pageNo);
        const content = await page.getTextContent();
        const grouped = new Map<number, { x: number; text: string }[]>();
        for (const item of content.items as any[]) {
          if (!item.str?.trim() || !item.transform) continue;
          const y = Math.round(item.transform[5] / 2) * 2;
          const list = grouped.get(y) ?? [];
          list.push({ x: item.transform[4], text: item.str });
          grouped.set(y, list);
        }
        // Array.from avoids requiring downlevelIteration for Map iterators
        // when the project targets older JavaScript versions.
        const pageLines = Array.from(grouped.entries())
          .sort((a, b) => b[0] - a[0])
          .map(([, parts]) => parts.sort((a, b) => a.x - b.x).map(part => part.text).join(" "));
        lines.push(...pageLines);
      }
      const extracted = parseCeatPriceListLines(lines);
      if (!extracted.length) {
        throw new Error("No product rows could be read. This PDF may be scanned or use an unsupported layout. Use a text-based PDF or add OCR support.");
      }

      const seenSkus = new Set<string>();
      const nextRows: CeatImportRow[] = extracted.map((row, index) => {
        const found = findImportMatch(row, products);
        const sku = importedSku(row);
        const repeated = seenSkus.has(sku);
        seenSkus.add(sku);

        let action: ImportAction = "add";
        if (found) {
          const draft = { ...row, key: "", match: found.product, matchKind: found.kind, action: "skip" as ImportAction };
          // A price list that is already in the catalogue is updated only where the price moved
          action = found.kind === "exact" && priceChanged(draft) ? "update" : "skip";
        }
        if (repeated) action = "skip";

        return {
          ...row,
          key: `${index}-${normalizeProductPart(row.size)}-${normalizeProductPart(row.pattern)}`,
          match: found?.product,
          matchKind: found?.kind,
          repeated,
          action,
        };
      });

      setRows(nextRows);
      const possibleSkipped = lines.filter(line => /BUTYL TUBE|FLAPS/i.test(line)).length;
      setNotice(`${pdf.numPages} pages scanned. ${nextRows.length} tyre rows extracted.${possibleSkipped ? ` ${possibleSkipped} tube/flap rows were excluded because the current catalogue is for tyres.` : ""}`);
    } catch (err: any) {
      setError(err?.message ?? "Could not read this PDF.");
    } finally {
      setProcessing(false);
    }
  }

  function updateRow(key: string, changes: Partial<CeatImportRow>) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...changes } : row));
  }

  function updateAllPriceChanges() {
    setRows(current => current.map(row =>
      row.match && row.matchKind === "exact" && !row.repeated && priceChanged(row)
        ? { ...row, action: "update" }
        : row
    ));
  }

  function skipAllExisting() {
    setRows(current => current.map(row => row.match ? { ...row, action: "skip" } : row));
  }

  async function handleImport() {
    if (saving) return;
    const selected = rows.filter(row => row.action !== "skip");
    if (!selected.length) { setError("Choose at least one product to add or update."); return; }
    const invalid = selected.find(row => !row.size.trim() || !row.brand.trim() || !row.pattern.trim() || !Number.isFinite(row.dealerPrice) || row.dealerPrice <= 0 || !Number.isFinite(row.dealerNettPrice) || row.dealerNettPrice <= 0);
    if (invalid) { setError(`Check the size, brand, pattern and prices for ${invalid.size || "one product"}.`); return; }

    // Two rows must never write to the same product or the same SKU
    const updateTargets = new Set<string>();
    const newSkus = new Set<string>();
    for (const row of selected) {
      if (row.action === "update" && row.match) {
        if (updateTargets.has(row.match.id)) {
          setError(`Two rows would update the same product (${row.match.name}). Skip one of them.`);
          return;
        }
        updateTargets.add(row.match.id);
      } else {
        const sku = importedSku(row);
        if (newSkus.has(sku) || products.some(p => p.sku === sku)) {
          setError(`${row.size} ${row.pattern} already exists in the catalogue or twice in this import. Choose Update match or Skip.`);
          return;
        }
        newSkus.add(sku);
      }
    }

    setSaving(true); setError("");
    let created = 0; let updated = 0;
    try {
      const writes: { row: CeatImportRow; ref: any; isUpdate: boolean }[] = selected.map(row => {
        const isUpdate = row.action === "update" && !!row.match;
        return { row, ref: isUpdate ? doc(productsCol, row.match!.id) : doc(productsCol), isUpdate };
      });
      // Keep every Firestore batch below the 500-write limit.
      for (let start = 0; start < writes.length; start += 400) {
        const chunk = writes.slice(start, start + 400);
        const batch = writeBatch(db);
        for (const { row, ref, isUpdate } of chunk) {
          const constructionLabel = row.construction === "tubeless" ? "Tubeless" : "Tube Type";
          const name = `${row.size} ${row.brand} ${row.pattern} ${constructionLabel}`.replace(/\s+/g, " ").trim();
          const productData = {
            name, sku: isUpdate ? row.match!.sku : importedSku(row), brand: row.brand,
            type: row.type, size: row.size.trim(), unitPrice: row.dealerPrice,
            dealerPrice: row.dealerPrice, dealerNettPrice: row.dealerNettPrice,
            pattern: row.pattern.trim(), plyRating: row.plyRating,
            construction: row.construction, supplier: "CEAT",
            supplierCategory: row.supplierCategory, priceListEffectiveDate: row.effectiveDate || null,
            source: "pdf_import", active: isUpdate ? row.match!.active !== false : true,
            updatedAt: serverTimestamp(),
          };
          if (isUpdate) {
            batch.update(ref, productData);
            updated += 1;
          } else {
            batch.set(ref, { ...productData, id: ref.id, createdAt: serverTimestamp() });
            created += 1;
          }
        }
        await batch.commit();
      }
      const skipped = rows.length - selected.length;
      setImported({ created, updated, skipped });
      if (created > 0) logActivity("product.create", { type: "product", label: `CEAT PDF import: ${file?.name ?? "PDF"}` }, `${created} products added`);
      if (updated > 0) logActivity("product.update", { type: "product", label: `CEAT PDF import: ${file?.name ?? "PDF"}` }, `${updated} products updated`);
    } catch (err: any) {
      setError(err?.message ?? "The products could not be imported. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  const addCount = rows.filter(r => r.action === "add").length;
  const updateCount = rows.filter(r => r.action === "update").length;
  const skipCount = rows.filter(r => r.action === "skip").length;

  const counts = {
    all: rows.length,
    new: rows.filter(r => rowStatus(r) === "new").length,
    changed: rows.filter(r => rowStatus(r) === "changed").length,
    same: rows.filter(r => rowStatus(r) === "same").length,
    possible: rows.filter(r => rowStatus(r) === "possible").length,
  };
  const visibleRows = rows.filter(r => filter === "all" || rowStatus(r) === filter);
  const filterChips: { key: RowFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "new", label: "New" },
    { key: "changed", label: "Price changes" },
    { key: "same", label: "No change" },
    { key: "possible", label: "Possible match" },
  ];

  return (
    <Modal
      title="Import CEAT price list"
      subtitle="Upload a supplier PDF, review the extracted tyre products, then import them into your catalogue."
      onClose={onClose}
      size="xl"
      footer={imported ? (
        <Button type="button" className="w-full" onClick={onClose}>Done</Button>
      ) : (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="button" onClick={handleImport} loading={saving} disabled={!rows.length || addCount + updateCount === 0}>
            Import {addCount + updateCount} products
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        {!imported && (
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-4 py-7 text-center transition-colors hover:border-brand-400 hover:bg-brand-50/40">
            <FileUp className="mb-2 h-8 w-8 text-gray-500" aria-hidden="true" />
            <span className="text-sm font-semibold text-gray-900">{file ? file.name : "Choose a CEAT price list PDF"}</span>
            <span className="mt-1 text-xs text-gray-500">PDF only · Maximum 20 MB · Text-based PDFs</span>
            <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={e => handleFile(e.target.files?.[0])} />
          </label>
        )}

        {processing && <div className="flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-3 text-sm text-blue-800"><Loader2 className="h-4 w-4 animate-spin" /> Reading PDF pages and extracting product rows…</div>}
        {notice && !imported && <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">{notice}</p>}
        <FormError message={error} />

        {imported && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-center gap-2 font-semibold text-emerald-900"><CheckCircle2 className="h-5 w-5" /> Import completed</div>
            <p className="mt-2 text-sm text-emerald-800">{imported.created} products added · {imported.updated} updated · {imported.skipped} skipped</p>
          </div>
        )}

        {rows.length > 0 && !imported && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-gray-50 p-3"><p className="text-xl font-semibold tabular-nums text-gray-900">{addCount}</p><p className="text-xs text-gray-600">New</p></div>
              <div className="rounded-lg bg-amber-50 p-3"><p className="text-xl font-semibold tabular-nums text-amber-800">{updateCount}</p><p className="text-xs text-amber-800">Update</p></div>
              <div className="rounded-lg bg-gray-50 p-3"><p className="text-xl font-semibold tabular-nums text-gray-900">{skipCount}</p><p className="text-xs text-gray-600">Skipped</p></div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter rows">
                {filterChips.filter(f => f.key === "all" || counts[f.key] > 0).map(f => (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={filter === f.key}
                    onClick={() => setFilter(f.key)}
                    className={chip(filter === f.key)}
                  >
                    {f.label} <span className="tabular-nums opacity-70">{counts[f.key]}</span>
                  </button>
                ))}
              </div>
              {counts.changed + counts.same + counts.possible > 0 && (
                <div className="flex flex-wrap gap-2">
                  {counts.changed > 0 && (
                    <button type="button" onClick={updateAllPriceChanges} className={btnSmall}>
                      Update all price changes ({counts.changed})
                    </button>
                  )}
                  <button type="button" onClick={skipAllExisting} className={btnSmall}>
                    Skip everything already in the catalogue
                  </button>
                </div>
              )}
            </div>

            <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-1">
              {visibleRows.length === 0 && (
                <p className="py-8 text-center text-sm text-gray-600">Nothing matches this filter.</p>
              )}
              {visibleRows.map(row => {
                const status = rowStatus(row);
                return (
                  <div key={row.key} className={cn("rounded-lg border border-gray-200 p-3", row.action === "skip" && "opacity-70")}>
                    <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {status === "new" && <Badge variant="success">New</Badge>}
                      {status === "changed" && <Badge variant="info">Price change</Badge>}
                      {status === "same" && <Badge>No change</Badge>}
                      {status === "possible" && <Badge variant="warning">Possible match</Badge>}
                      {row.repeated && <Badge variant="danger">Repeated in the PDF</Badge>}
                      {status === "changed" && row.match && (
                        <span className="text-xs tabular-nums text-gray-600">
                          {rs(Number(row.match.unitPrice) || 0)} to {rs(row.dealerPrice)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-xs text-gray-600">Tyre size
                            <input value={row.size} onChange={e => updateRow(row.key, { size: e.target.value })} className={importInput} />
                          </label>
                          <label className="text-xs text-gray-600">Pattern
                            <input value={row.pattern} onChange={e => updateRow(row.key, { pattern: e.target.value })} className={importInput} />
                          </label>
                          <label className="text-xs text-gray-600">Brand
                            <input value={row.brand} onChange={e => updateRow(row.key, { brand: e.target.value })} className={importInput} />
                          </label>
                          <label className="text-xs text-gray-600">Vehicle type
                            <select value={row.type} onChange={e => updateRow(row.key, { type: e.target.value as TyreType })} className={importInput}>
                              {TYRE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                            </select>
                          </label>
                          <label className="col-span-2 text-xs text-gray-600">CEAT PDF vehicle section
                            <input value={row.supplierCategory} readOnly title="Original category heading extracted from the CEAT PDF" className="mt-1 h-9 w-full rounded-md border border-gray-200 bg-gray-50 px-2 text-sm text-gray-700" />
                          </label>
                          <label className="text-xs text-gray-600">Dealer price (Rs)
                            <input type="number" min="1" value={row.dealerPrice} onChange={e => updateRow(row.key, { dealerPrice: Number(e.target.value) })} className={importInput} />
                          </label>
                          <label className="text-xs text-gray-600">Dealer nett (Rs)
                            <input type="number" min="1" value={row.dealerNettPrice} onChange={e => updateRow(row.key, { dealerNettPrice: Number(e.target.value) })} className={importInput} />
                          </label>
                          <label className="text-xs text-gray-600">PR
                            <input type="number" min="1" value={row.plyRating ?? ""} onChange={e => updateRow(row.key, { plyRating: e.target.value ? Number(e.target.value) : null })} className={importInput} />
                          </label>
                          <label className="text-xs text-gray-600">Construction
                            <select value={row.construction} onChange={e => updateRow(row.key, { construction: e.target.value as "tube_type" | "tubeless" })} className={importInput}>
                              <option value="tube_type">Tube type</option><option value="tubeless">Tubeless</option>
                            </select>
                          </label>
                        </div>
                        {row.match && (
                          <p className={cn("text-xs font-medium", status === "possible" ? "text-amber-700" : "text-gray-600")}>
                            {status === "possible" ? "Possible existing match" : "Existing product"}: {row.match.name}
                          </p>
                        )}
                      </div>
                      <select
                        aria-label={`Import action for ${row.size} ${row.pattern}`}
                        value={row.action}
                        onChange={e => updateRow(row.key, { action: e.target.value as ImportAction })}
                        className="h-9 w-full rounded-lg border border-gray-300 bg-white px-2 text-sm text-gray-900 sm:w-36"
                      >
                        <option value="add">Add new</option>
                        {row.match && <option value="update">Update match</option>}
                        <option value="skip">Skip</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-gray-500">Dealer Price with VAT is saved as the catalogue unit price. Dealer Nett Price, PR, pattern, construction and supplier category are also retained. Products already in the catalogue are updated only when the price changed; check anything marked Possible match before choosing Update match.</p>
          </>
        )}
        <p className="text-xs text-gray-500">PDF text is extracted locally in this browser. Scanned/image-only PDFs need OCR and are not supported by this importer.</p>
      </div>
    </Modal>
  );
}


/* ------------------------------------------------------------------ */
/* Add or edit a product                                               */
/* ------------------------------------------------------------------ */

function ProductModal({ existing, onClose }: { existing?: Product; onClose: () => void }) {
  const [name, setName] = useState(existing?.name ?? "");
  const [brand, setBrand] = useState(existing?.brand ?? "CEAT");
  const [customBrand, setCustomBrand] = useState("");
  const [size, setSize] = useState(existing?.size ?? "");
  const [type, setType] = useState<TyreType>(existing?.type ?? "bike");
  const [tubeType, setTubeType] = useState<"tube_type" | "tubeless">((existing as any)?.construction === "tubeless" ? "tubeless" : "tube_type");
  const [pattern, setPattern] = useState(String((existing as any)?.pattern ?? ""));
  const [plyRatingText, setPlyRatingText] = useState((existing as any)?.plyRating ? String((existing as any).plyRating) : "");
  const [nettPriceText, setNettPriceText] = useState((existing as any)?.dealerNettPrice ? String((existing as any).dealerNettPrice) : "");
  const [priceText, setPriceText] = useState(existing?.unitPrice ? String(existing.unitPrice) : "");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ size?: string; brand?: string; price?: string; form?: string }>({});

  const selectedTypeInfo = TYRE_TYPES.find(t => t.value === type);

  function buildName() {
    const b = brand === "Other" ? customBrand : brand;
    const tube = tubeType === "tubeless" ? "Tubeless" : "Tube Type";
    return `${size} ${b} ${pattern} ${tube}`.replace(/\s+/g, " ").trim();
  }

  function buildSku() {
    const b = brand === "Other" ? customBrand : brand;
    const typeCode: Record<TyreType, string> = {
      bike: "BK", three_wheeler: "3W", car: "CR", suv: "SV", van: "VN",
      truck: "TK", bus: "BS", tractor: "TR", radial: "RD",
    };
    const tube = tubeType === "tubeless" ? "TL" : "TT";
    return `${size.replace(/[^0-9./RrXx]/g, "")}-${b.toUpperCase().slice(0, 4)}-${typeCode[type]}-${tube}`
      .replace(/\s/g, "");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const finalBrand = brand === "Other" ? customBrand.trim() : brand;
    const unitPrice = parseFloat(priceText);
    const next: typeof errors = {};
    if (!size.trim()) next.size = "Enter the tyre size.";
    if (!finalBrand) next.brand = "Enter the brand name.";
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) next.price = "Enter a price above 0.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    const finalName = name.trim() || buildName();
    const sku = existing?.sku ?? buildSku();
    try {
      if (existing) {
        const nettPrice = nettPriceText.trim() ? Number(nettPriceText) : null;
        const plyRating = plyRatingText.trim() ? Number(plyRatingText) : null;
        await updateDoc(doc(productsCol, existing.id), {
          name: finalName, brand: finalBrand, size: size.trim(), type, unitPrice,
          dealerPrice: unitPrice, dealerNettPrice: Number.isFinite(nettPrice) ? nettPrice : null,
          pattern: pattern.trim(), plyRating: Number.isFinite(plyRating) ? plyRating : null,
          construction: tubeType, updatedAt: serverTimestamp(),
        } as any);
      } else {
        const productRef = doc(productsCol);
        const nettPrice = nettPriceText.trim() ? Number(nettPriceText) : null;
        const plyRating = plyRatingText.trim() ? Number(plyRatingText) : null;
        await setDoc(productRef, {
          id: productRef.id, sku, name: finalName, brand: finalBrand, type, size: size.trim(),
          unitPrice, dealerPrice: unitPrice, dealerNettPrice: Number.isFinite(nettPrice) ? nettPrice : null,
          pattern: pattern.trim(), plyRating: Number.isFinite(plyRating) ? plyRating : null,
          construction: tubeType, active: true, createdAt: serverTimestamp(),
        } as any);
      }
      logActivity(existing ? "product.update" : "product.create", {
        type: "product",
        id: existing?.id,
        label: finalName,
      });
      onClose();
    } catch (err: any) {
      setErrors({ form: err?.message ?? "Could not save the product." });
      setSaving(false);
    }
  }

  return (
    <Modal
      title={existing ? "Edit product" : "Add product"}
      subtitle={existing ? existing.sku : "Add a tyre to the catalogue"}
      onClose={onClose}
      size="lg"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="product-form" className="flex-1" loading={saving}>
            {existing ? "Save changes" : "Add product"}
          </Button>
        </div>
      }
    >
      <form id="product-form" onSubmit={handleSave} noValidate className="space-y-5">
        <div>
          <p className="mb-2 text-sm font-medium text-gray-700">Vehicle type *</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Vehicle type">
            {TYRE_TYPES.map(t => (
              <button
                key={t.value}
                type="button"
                aria-pressed={type === t.value}
                onClick={() => setType(t.value)}
                className={chip(type === t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-gray-700">Construction *</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Construction">
            {TUBE_TYPES.map(t => (
              <button
                key={t.value}
                type="button"
                aria-pressed={tubeType === t.value}
                onClick={() => setTubeType(t.value as "tube_type" | "tubeless")}
                className={chip(tubeType === t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-gray-700">Brand *</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Brand">
            {BRANDS.map(b => (
              <button
                key={b}
                type="button"
                aria-pressed={brand === b}
                onClick={() => { setBrand(b); setErrors(p => ({ ...p, brand: undefined })); }}
                className={chip(brand === b)}
              >
                {b}
              </button>
            ))}
          </div>
          {brand === "Other" && (
            <Input
              className="mt-3"
              aria-label="Brand name"
              value={customBrand}
              onChange={e => { setCustomBrand(e.target.value); setErrors(p => ({ ...p, brand: undefined })); }}
              placeholder="Enter the brand name"
              error={errors.brand}
            />
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Tyre size *"
            value={size}
            onChange={e => { setSize(e.target.value); setErrors(p => ({ ...p, size: undefined })); }}
            placeholder={selectedTypeInfo?.sizes.replace("e.g. ", "") ?? "2.75-17"}
            hint={selectedTypeInfo ? `${selectedTypeInfo.label}: ${selectedTypeInfo.sizes}` : undefined}
            error={errors.size}
          />
          <Input
            label="Unit price (Rs) *"
            type="number"
            min={1}
            value={priceText}
            onChange={e => { setPriceText(e.target.value); setErrors(p => ({ ...p, price: undefined })); }}
            placeholder="e.g. 12500"
            error={errors.price}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Pattern"
            value={pattern}
            onChange={e => setPattern(e.target.value)}
            placeholder="e.g. BULAND, ZOOM X3"
          />
          <Input
            label="Ply rating (PR)"
            type="number"
            min={1}
            value={plyRatingText}
            onChange={e => setPlyRatingText(e.target.value)}
            placeholder="e.g. 6"
          />
        </div>

        <Input
          label="Dealer nett price (Rs)"
          type="number"
          min={0}
          value={nettPriceText}
          onChange={e => setNettPriceText(e.target.value)}
          placeholder="Optional"
          hint="Imported CEAT price lists include this as a separate price."
        />

        <Input
          label="Display name"
          value={name || buildName()}
          onChange={e => setName(e.target.value)}
          hint="Filled in automatically. Change it if you want a different name."
        />

        {!existing && (
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-xs text-gray-600">
            SKU:{" "}
            <span className="break-all font-mono font-medium text-gray-900">{buildSku()}</span>
          </div>
        )}

        <FormError message={errors.form} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Stock row                                                           */
/* ------------------------------------------------------------------ */

function StockRow({
  item, canEdit, onDelete, onStockChanged,
}: {
  item: Stock;
  canEdit: boolean;
  onDelete: (item: Stock) => void;
  onStockChanged: () => void;
}) {
  const [adjustMode, setAdjustMode] = useState<"add" | "remove" | null>(null);

  const status = stockStatus(item);
  const qty = numOr(item.qty, 0);
  const reorder = numOr(item.reorderLevel, 10);

  const qtyBlock = (
    <>
      <p
        className={cn(
          "text-xl font-semibold tabular-nums",
          status === "out" ? "text-red-700" : status === "low" ? "text-orange-700 dark:text-orange-400" : "text-gray-900"
        )}
      >
        {qty}
      </p>
      <p className="text-xs text-gray-600">units</p>
    </>
  );

  return (
    <li className="px-4 py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="text-sm font-medium text-gray-900">{item.productName}</p>
                {status !== "ok" && <StockTag kind={status} />}
              </div>
              <p className="mt-0.5 text-xs text-gray-600">
                {item.productSku}
                {item.productType ? ` · ${typeLabel(item.productType)}` : ""}
                {` · reorder at ${reorder}`}
              </p>
            </div>
            <div className="flex-shrink-0 text-right sm:hidden">{qtyBlock}</div>
          </div>
          <StockBar qty={qty} reorderLevel={reorder} />
        </div>

        <div className="hidden w-20 flex-shrink-0 text-right sm:block">{qtyBlock}</div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setAdjustMode("add")} className={btnSmall}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
            <button
              type="button"
              onClick={() => setAdjustMode("remove")}
              disabled={status === "out"}
              className={btnSmall}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
              Remove
            </button>
            <button
              type="button"
              onClick={() => onDelete(item)}
              aria-label={`Delete stock record for ${item.productName}`}
              title="Delete stock record"
              className={btnIcon}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {adjustMode && (
        <AdjustStockModal
          item={item}
          mode={adjustMode}
          onClose={() => setAdjustMode(null)}
          onStockChanged={onStockChanged}
        />
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

type InventoryTab = "stock" | "products";
type StatusFilter = "all" | "low" | "out";

export default function InventoryPage() {
  const { appUser } = useAuth();
  const canEdit = appUser?.role === "admin" || appUser?.role === "sales_rep";
  const isAdmin = appUser?.role === "admin";
  const { refreshAlerts } = useNotifications();

  const [tab, setTab] = useState<InventoryTab>("stock");
  const [warehouseId, setWarehouseId] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [showTransfer, setShowTransfer] = useState(false);
  const [showAddStock, setShowAddStock] = useState(false);
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showCeatImport, setShowCeatImport] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | undefined>();
  const [deleteProduct, setDeleteProduct] = useState<Product | undefined>();
  const [deleteStock, setDeleteStock] = useState<Stock | undefined>();
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleteRequest, setBulkDeleteRequest] = useState<{ ids: string[]; mode: "selected" | "all" } | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");

  // Every warehouse's stock is loaded once. The warehouse filter is applied below,
  // so the popups always see the full picture.
  const { stock: allStock, loading: stockLoading } = useStock();
  const stock = useMemo(
    () => (warehouseId ? allStock.filter(s => s.warehouseId === warehouseId) : allStock),
    [allStock, warehouseId]
  );

  const [products, setProducts] = useState<Product[]>([]);
  const [prodLoading, setProdLoad] = useState(true);

  useEffect(() => {
    const q = query(productsCol, orderBy("name"));
    return onSnapshot(
      q,
      snap => {
        setProducts(snap.docs.map(d => ({ ...(d.data() as Product), id: d.id })));
        setProdLoad(false);
      },
      () => setProdLoad(false)
    );
  }, []);

  /* ---------------- actions ---------------- */

  async function handleStockChanged() {
    await new Promise(resolve => setTimeout(resolve, 1000));
    await refreshAlerts();
  }

  async function handleDeleteProduct(p: Product) {
    logActivity("product.delete", { type: "product", id: p.id, label: p.name });
    await deleteDoc(doc(productsCol, p.id));
    setDeleteProduct(undefined);
  }

  async function handleDeleteStock(s: Stock) {
    logActivity("stock.delete", { type: "stock", id: s.id, label: `${s.productName} · ${s.warehouseName}` });
    await deleteDoc(doc(stockCol, s.id));
    setDeleteStock(undefined);
  }

  function toggleProductSelection(productId: string) {
    setSelectedProductIds(current => {
      const next = new Set(current);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  function toggleVisibleProductSelection() {
    setSelectedProductIds(current => {
      const next = new Set(current);
      const allVisibleSelected = productsShown.length > 0 && productsShown.every(p => next.has(p.id));
      productsShown.forEach(p => allVisibleSelected ? next.delete(p.id) : next.add(p.id));
      return next;
    });
  }

  async function handleBulkDeleteProducts() {
    if (!bulkDeleteRequest || bulkDeleting) return;
    const ids = bulkDeleteRequest.ids;
    const mode = bulkDeleteRequest.mode;
    setBulkDeleting(true);
    setBulkDeleteError("");
    try {
      // Keep each batch below Firestore's 500-write limit.
      for (let start = 0; start < ids.length; start += 400) {
        const batch = writeBatch(db);
        ids.slice(start, start + 400).forEach(id => batch.delete(doc(productsCol, id)));
        await batch.commit();
      }
      // One activity entry, not one per product
      logActivity(
        "product.delete",
        { type: "product", label: mode === "all" ? "All products" : "Selected products" },
        `${ids.length} products deleted`
      );
      setSelectedProductIds(current => {
        const next = new Set(current);
        ids.forEach(id => next.delete(id));
        return next;
      });
      setBulkDeleteRequest(null);
    } catch (err) {
      console.error("Bulk product deletion failed", err);
      // Pass the error on so the confirmation dialog shows it and stays open
      throw err;
    } finally {
      setBulkDeleting(false);
    }
  }

  async function toggleProductActive(p: Product) {
    logActivity(p.active === false ? "product.activate" : "product.deactivate", { type: "product", id: p.id, label: p.name });
    await updateDoc(doc(productsCol, p.id), {
      // Products without an explicit active flag are treated as active.
      active: p.active === false,
      updatedAt: serverTimestamp(),
    });
  }


  /* ---------------- derived ---------------- */

  const q = search.trim().toLowerCase();

  const stockStats = useMemo(() => {
    let units = 0;
    let low = 0;
    let out = 0;
    for (const s of stock) {
      units += numOr(s.qty, 0);
      const st = stockStatus(s);
      if (st === "low") low += 1;
      if (st === "out") out += 1;
    }
    return { units, low, out };
  }, [stock]);

  const stockBase = useMemo(
    () =>
      stock.filter(s => {
        const matchSearch =
          !q ||
          s.productName?.toLowerCase().includes(q) ||
          s.productSku?.toLowerCase().includes(q);
        const matchVehicle = !vehicle || s.productType === vehicle;
        return matchSearch && matchVehicle;
      }),
    [stock, q, vehicle]
  );

  const baseCounts = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const s of stockBase) {
      const st = stockStatus(s);
      if (st === "low") low += 1;
      if (st === "out") out += 1;
    }
    return { all: stockBase.length, low, out };
  }, [stockBase]);

  const stockShown = useMemo(() => {
    const rank: Record<StockStatus, number> = { out: 0, low: 1, ok: 2 };
    return stockBase
      .filter(s => statusFilter === "all" || stockStatus(s) === statusFilter)
      .sort((a, b) => {
        const diff = rank[stockStatus(a)] - rank[stockStatus(b)];
        return diff !== 0 ? diff : (a.productName ?? "").localeCompare(b.productName ?? "");
      });
  }, [stockBase, statusFilter]);

  const byWarehouse = useMemo(() => {
    const map = new Map<string, Stock[]>();
    for (const s of stockShown) {
      const key = s.warehouseName ?? "Unassigned";
      map.set(key, [...(map.get(key) ?? []), s]);
    }
    return Array.from(map.entries());
  }, [stockShown]);

  const productsShown = useMemo(
    () =>
      products.filter(p => {
        const matchSearch =
          !q || p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q);
        const matchVehicle = !vehicle || p.type === vehicle;
        return matchSearch && matchVehicle;
      }),
    [products, q, vehicle]
  );

  const activeProducts = products.filter(p => p.active !== false).length;
  const inactiveProducts = products.length - activeProducts;
  const loading = stockLoading || prodLoading;

  const kpis: StatItem[] = [
    {
      label: "Units on hand",
      value: stockStats.units.toLocaleString("en-LK"),
      hint: plural(stock.length, "SKU"),
    },
    {
      label: "Active products",
      value: String(activeProducts),
      hint: inactiveProducts > 0 ? `${inactiveProducts} inactive` : "In the catalogue",
    },
    {
      label: "Running low",
      value: String(stockStats.low),
      hint: stockStats.low > 0
        ? <span className="text-orange-700 dark:text-orange-400">At or below reorder level</span>
        : "None",
    },
    {
      label: "Out of stock",
      value: String(stockStats.out),
      hint: stockStats.out > 0
        ? <span className="text-red-700">Restock needed</span>
        : "None",
    },
  ];

  const hasStockFilters = q !== "" || vehicle !== "" || statusFilter !== "all" || warehouseId !== "";

  function clearFilters() {
    setSearch("");
    setVehicle("");
    setStatusFilter("all");
    setWarehouseId("");
  }

  /* ---------------- render ---------------- */

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6 md:py-8">
      <PageHeader
        title="Inventory"
        description="Stock levels by warehouse and the product catalogue"
      />

      <StatStrip items={kpis} loading={loading} className="mb-6" />

      {/* Tabs and section-specific actions */}
      <div className="mb-6 flex flex-col gap-3 border-b border-gray-200 sm:flex-row sm:items-end sm:justify-between">
        <div
          role="tablist"
          aria-label="Inventory sections"
          className="scrollbar-none -mb-px flex min-w-0 gap-1 overflow-x-auto"
        >
          {([
            { key: "stock", label: "Stock levels", count: allStock.length },
            { key: "products", label: "Product catalogue", count: products.length },
          ] as { key: InventoryTab; label: string; count: number }[]).map(t => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => { setTab(t.key); setStatusFilter("all"); }}
              className={cn(
                "flex flex-shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors",
                tab === t.key
                  ? "border-brand-600 text-gray-900"
                  : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-800"
              )}
            >
              {t.label}
              <span className="rounded-full bg-gray-100 px-1.5 text-xs tabular-nums text-gray-600">
                {t.count}
              </span>
            </button>
          ))}
        </div>

        {canEdit && (
          <div className="flex flex-shrink-0 items-center gap-2 pb-2 sm:pb-1">
            {tab === "stock" ? (
              <>
                <button type="button" onClick={() => setShowTransfer(true)} className={btnOutline}>
                  <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                  Transfer
                </button>
                <button type="button" onClick={() => setShowAddStock(true)} className={btnPrimary}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add stock
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setShowCeatImport(true)} className={btnOutline}>
                  <FileUp className="h-4 w-4" aria-hidden="true" />
                  Import PDF
                </button>
                <button type="button" onClick={() => setShowAddProduct(true)} className={btnPrimary}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add product
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      <div
        className={cn(
          "mb-4 grid gap-3 sm:grid-cols-2",
          tab === "stock" ? "lg:grid-cols-[minmax(0,1.4fr)_1fr_1fr]" : "lg:grid-cols-[minmax(0,1.4fr)_1fr]"
        )}
      >
        <div>
          <label htmlFor="inventory-search" className="mb-1.5 block text-sm font-medium text-gray-700">
            Search
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              id="inventory-search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={tab === "stock" ? "Product name or SKU" : "Search products"}
              className="h-11 w-full rounded-lg border border-gray-300 bg-white pl-9 pr-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 sm:h-10 sm:text-sm"
            />
          </div>
        </div>

        {tab === "stock" && (
          <Dropdown label="Warehouse" value={warehouseId} onChange={setWarehouseId} options={WAREHOUSES} />
        )}
        <Dropdown label="Vehicle type" value={vehicle} onChange={setVehicle} options={VEHICLE_OPTIONS} />
      </div>

      {/* ---------------- STOCK TAB ---------------- */}
      {tab === "stock" && (
        <>
          <div
            className="scrollbar-none -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0"
            role="group"
            aria-label="Filter by stock status"
          >
            {([
              { key: "all", label: "All", count: baseCounts.all },
              { key: "low", label: "Running low", count: baseCounts.low },
              { key: "out", label: "Out of stock", count: baseCounts.out },
            ] as { key: StatusFilter; label: string; count: number }[]).map(f => (
              <button
                key={f.key}
                type="button"
                aria-pressed={statusFilter === f.key}
                onClick={() => setStatusFilter(f.key)}
                className={cn(
                  "inline-flex h-10 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-colors",
                  statusFilter === f.key
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                )}
              >
                {f.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 text-xs tabular-nums",
                    statusFilter === f.key ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"
                  )}
                >
                  {f.count}
                </span>
              </button>
            ))}
          </div>

          {stockLoading && (
            <Panel flush>
              <div className="space-y-2 p-4">
                {[0, 1, 2, 3].map(i => (
                  <div key={i} className="h-16 animate-pulse rounded-lg bg-gray-100" />
                ))}
              </div>
            </Panel>
          )}

          {!stockLoading && stockShown.length === 0 && (
            <Panel>
              <div className="flex flex-col items-center py-10 text-center">
                <Package className="mb-3 h-8 w-8 text-gray-400" aria-hidden="true" />
                <p className="text-sm font-medium text-gray-900">
                  {hasStockFilters ? "No stock matches these filters" : "No stock recorded yet"}
                </p>
                <p className="mt-1 text-sm text-gray-600">
                  {hasStockFilters
                    ? "Try a different search or clear the filters."
                    : "Add stock to a warehouse to start tracking levels."}
                </p>
                {hasStockFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-3 text-sm font-medium text-brand-700 hover:underline"
                  >
                    Clear filters
                  </button>
                ) : (
                  canEdit && (
                    <button type="button" onClick={() => setShowAddStock(true)} className={cn(btnPrimary, "mt-4")}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add stock
                    </button>
                  )
                )}
              </div>
            </Panel>
          )}

          {!stockLoading && byWarehouse.length > 0 && (
            <div className="space-y-6">
              {byWarehouse.map(([whName, items]) => (
                <Panel
                  key={whName}
                  title={whName}
                  description={`${items
                    .reduce((s, i) => s + numOr(i.qty, 0), 0)
                    .toLocaleString("en-LK")} units · ${plural(items.length, "SKU")}`}
                  flush
                >
                  <ul className="divide-y divide-gray-100">
                    {items.map(item => (
                      <StockRow
                        key={item.id}
                        item={item}
                        canEdit={canEdit}
                        onDelete={setDeleteStock}
                        onStockChanged={handleStockChanged}
                      />
                    ))}
                  </ul>
                </Panel>
              ))}
            </div>
          )}
        </>
      )}

      {/* ---------------- PRODUCTS TAB ---------------- */}
      {tab === "products" && (
        <>
          {prodLoading && (
            <Panel flush>
              <div className="space-y-2 p-4">
                {[0, 1, 2, 3].map(i => (
                  <div key={i} className="h-16 animate-pulse rounded-lg bg-gray-100" />
                ))}
              </div>
            </Panel>
          )}

          {!prodLoading && isAdmin && products.length > 0 && (
            <div className="mb-3 flex flex-col gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex min-h-9 items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={productsShown.length > 0 && productsShown.every(p => selectedProductIds.has(p.id))}
                  onChange={toggleVisibleProductSelection}
                  aria-label="Select all visible products"
                  disabled={productsShown.length === 0}
                  className="h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                />
                Select all visible ({productsShown.length})
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-gray-600">{selectedProductIds.size} selected</span>
                <button
                  type="button"
                  disabled={selectedProductIds.size === 0 || bulkDeleting}
                  onClick={() => { setBulkDeleteError(""); setBulkDeleteRequest({ ids: Array.from(selectedProductIds), mode: "selected" }); }}
                  className={cn(btnSmall, "border-red-200 text-red-700 hover:bg-red-50")}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete selected
                </button>
                <button
                  type="button"
                  disabled={products.length === 0 || bulkDeleting}
                  onClick={() => { setBulkDeleteError(""); setBulkDeleteRequest({ ids: products.map(p => p.id), mode: "all" }); }}
                  className={cn(btnSmall, "border-red-300 bg-red-50 text-red-800 hover:bg-red-100")}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete all ({products.length})
                </button>
              </div>
            </div>
          )}

          {!prodLoading && productsShown.length === 0 && (
            <Panel>
              <div className="flex flex-col items-center py-10 text-center">
                <Package className="mb-3 h-8 w-8 text-gray-400" aria-hidden="true" />
                <p className="text-sm font-medium text-gray-900">
                  {q || vehicle ? "No products match" : "No products yet"}
                </p>
                <p className="mt-1 text-sm text-gray-600">
                  {q || vehicle
                    ? "Try a different search or vehicle type."
                    : "Add your first product to the catalogue."}
                </p>
                {q || vehicle ? (
                  <button
                    type="button"
                    onClick={() => { setSearch(""); setVehicle(""); }}
                    className="mt-3 text-sm font-medium text-brand-700 hover:underline"
                  >
                    Clear filters
                  </button>
                ) : (
                  canEdit && (
                    <button type="button" onClick={() => setShowAddProduct(true)} className={cn(btnPrimary, "mt-4")}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add product
                    </button>
                  )
                )}
              </div>
            </Panel>
          )}

          {!prodLoading && productsShown.length > 0 && (
            <Panel title={plural(productsShown.length, "product")} flush>
              <ul className="divide-y divide-gray-100">
                {productsShown.map(p => (
                  <li key={p.id} className="px-4 py-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      {isAdmin && (
                        <input
                          type="checkbox"
                          checked={selectedProductIds.has(p.id)}
                          onChange={() => toggleProductSelection(p.id)}
                          aria-label={`Select ${p.name}`}
                          className="h-4 w-4 shrink-0 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p
                            className={cn(
                              "text-sm font-medium",
                              p.active === false ? "text-gray-500" : "text-gray-900"
                            )}
                          >
                            {p.name}
                          </p>
                          <Badge>{typeLabel(p.type)}</Badge>
                          {p.active === false
                            ? <Badge variant="danger">Inactive</Badge>
                            : <Badge variant="success">Active</Badge>}
                        </div>
                        <p className="mt-0.5 text-xs text-gray-600">
                          {p.sku} · {p.brand} · Rs {p.unitPrice?.toLocaleString()}
                        </p>
                      </div>

                      {canEdit && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditProduct(p)}
                            aria-label={`Edit ${p.name}`}
                            title="Edit product"
                            className={cn(btnSmall, "w-9 justify-center px-0 sm:w-auto sm:px-3")}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden sm:inline">Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleProductActive(p)}
                            className={cn(
                              btnSmall,
                              p.active === false
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800"
                                : "border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100 hover:text-red-800"
                            )}
                          >
                            {p.active === false ? "Activate" : "Deactivate"}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeleteProduct(p)}
                              aria-label={`Delete ${p.name}`}
                              title="Delete product"
                              className={btnIcon}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}

      {/* Popups */}
      {showTransfer && <TransferModal stock={allStock} onClose={() => setShowTransfer(false)} />}

      {showAddStock && (
        <AddStockModal
          products={products.filter(p => p.active !== false)}
          stock={allStock}
          onClose={() => setShowAddStock(false)}
          onStockChanged={handleStockChanged}
        />
      )}

      {showAddProduct && <ProductModal onClose={() => setShowAddProduct(false)} />}

      {showCeatImport && <CeatPdfImportModal products={products} onClose={() => setShowCeatImport(false)} />}

      {editProduct && <ProductModal existing={editProduct} onClose={() => setEditProduct(undefined)} />}

      {bulkDeleteRequest && (
        <>
          {bulkDeleteError && <div role="alert" className="fixed bottom-4 left-4 right-4 z-[100] mx-auto max-w-md rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg">{bulkDeleteError}</div>}
          <DeleteConfirmDialog
            title={bulkDeleteRequest.mode === "all" ? "Delete all products?" : "Delete selected products?"}
            description={bulkDeleteRequest.mode === "all"
              ? `This will permanently delete all ${bulkDeleteRequest.ids.length} products in the catalogue, including products hidden by the current filters. Existing stock records are not deleted. This action cannot be undone.`
              : `This will permanently delete ${bulkDeleteRequest.ids.length} selected products. This action cannot be undone.`}
            onConfirm={handleBulkDeleteProducts}
            onCancel={() => { if (!bulkDeleting) { setBulkDeleteRequest(null); setBulkDeleteError(""); } }}
          />
        </>
      )}

      {deleteProduct && (
        <DeleteConfirmDialog
          title="Delete product"
          description={`${deleteProduct.name} (${deleteProduct.sku})`}
          onConfirm={() => handleDeleteProduct(deleteProduct)}
          onCancel={() => setDeleteProduct(undefined)}
        />
      )}

      {deleteStock && (
        <DeleteConfirmDialog
          title="Delete stock record"
          description={`${deleteStock.productName} · ${deleteStock.warehouseName}\nCurrent qty: ${deleteStock.qty} units`}
          onConfirm={() => handleDeleteStock(deleteStock)}
          onCancel={() => setDeleteStock(undefined)}
        />
      )}
    </div>
  );
}