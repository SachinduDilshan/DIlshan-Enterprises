"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { collection, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/firebase";
import { useShops } from "@/hooks/useShops";
import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { logActivity } from "@/lib/activityClient";

const WAREHOUSES = [
  { value: "anuradhapura", label: "Anuradhapura" },
  { value: "kurunegala", label: "Kurunegala" },
];

interface Errors {
  name?: string;
  ownerName?: string;
  city?: string;
  phone?: string;
  form?: string;
}

export default function NewShopPage() {
  const router = useRouter();
  const { shops } = useShops(false);

  const [name, setName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [warehouse, setWarehouse] = useState("anuradhapura");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  // Gentle warning if this looks like a shop that is already saved
  const duplicate = useMemo(() => {
    const n = name.trim().toLowerCase();
    const c = city.trim().toLowerCase();
    if (!n || !c) return null;
    return (
      shops.find(
        s => s.name?.trim().toLowerCase() === n && (s.city ?? "").trim().toLowerCase() === c
      ) ?? null
    );
  }, [shops, name, city]);

  function clear(field: keyof Errors) {
    setErrors(prev => (prev[field] || prev.form ? { ...prev, [field]: undefined, form: undefined } : prev));
  }

  function validate(): Errors {
    const next: Errors = {};
    if (!name.trim()) next.name = "Enter the shop name.";
    if (!ownerName.trim()) next.ownerName = "Enter the owner's name.";
    if (!city.trim()) next.city = "Enter the town or city.";
    const digits = phone.replace(/\D/g, "");
    if (phone.trim() && (digits.length < 9 || digits.length > 12)) {
      next.phone = "Enter a valid phone number, for example 077 123 4567.";
    }
    return next;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      const ref = doc(collection(db, "shops"));
      await setDoc(ref, {
        id: ref.id,
        name: name.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        city: city.trim(),
        address: address.trim(),
        assignedWarehouseId: warehouse,
        outstandingBalance: 0,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      logActivity("shop.create", { type: "shop", id: ref.id, label: name.trim() }, `${name.trim()} · ${city.trim()}`);
      router.push(`/dashboard/shops/${ref.id}`);
    } catch (err) {
      console.error("Add shop error:", err);
      setErrors({ form: "Could not save the shop. Check your connection and try again." });
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 pb-36 md:px-6 md:py-8 md:pb-10">
      <Link
        href="/dashboard/shops"
        className="mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Shops
      </Link>

      <PageHeader
        title="Add shop"
        description="Save a new customer so you can raise invoices for them"
      />

      <form onSubmit={handleSubmit} noValidate className="space-y-6">

        <Panel title="Shop" description="Who you are selling to">
          <div className="space-y-4">
            <Input
              label="Shop name *"
              value={name}
              onChange={e => { setName(e.target.value); clear("name"); }}
              placeholder="e.g. Perera Tyre Centre"
              error={errors.name}
              maxLength={80}
              autoComplete="off"
              autoFocus
            />

            {duplicate && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                A shop called {duplicate.name} in {duplicate.city} is already saved. Check you are not adding it twice.
              </p>
            )}

            <Input
              label="Owner name *"
              value={ownerName}
              onChange={e => { setOwnerName(e.target.value); clear("ownerName"); }}
              placeholder="e.g. Kamal Perera"
              error={errors.ownerName}
              maxLength={80}
              autoComplete="off"
            />
          </div>
        </Panel>

        <Panel title="Contact and location" description="How to reach and find the shop">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={e => { setPhone(e.target.value); clear("phone"); }}
                placeholder="e.g. 077 123 4567"
                error={errors.phone}
                autoComplete="off"
              />
              <Input
                label="Town or city *"
                value={city}
                onChange={e => { setCity(e.target.value); clear("city"); }}
                placeholder="e.g. Anuradhapura"
                error={errors.city}
                maxLength={60}
                autoComplete="off"
              />
            </div>

            <div>
              <label htmlFor="shop-address" className="mb-1.5 block text-sm font-medium text-gray-700">
                Address <span className="font-normal text-gray-600">(optional)</span>
              </label>
              <textarea
                id="shop-address"
                rows={3}
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Street, landmark or directions"
                maxLength={200}
                className="w-full resize-none rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900 placeholder:text-gray-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 sm:text-sm"
              />
            </div>
          </div>
        </Panel>

        <Panel title="Supply" description="Which warehouse normally serves this shop">
          <Dropdown
            label="Supplying warehouse"
            value={warehouse}
            onChange={setWarehouse}
            options={WAREHOUSES}
          />
        </Panel>

        {/* Actions. Stay visible while scrolling. */}
        <div className="sticky bottom-16 z-30 -mx-4 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur md:bottom-0 md:mx-0 md:rounded-xl md:border">
          {errors.form && (
            <div
              role="alert"
              className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
            >
              {errors.form}
            </div>
          )}
          <div className="flex gap-3">
            <Button
              type="button"
              variant="secondary"
              className="flex-1 sm:flex-none"
              onClick={() => router.push("/dashboard/shops")}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" className="flex-1 sm:flex-none" loading={saving}>
              Save shop
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}