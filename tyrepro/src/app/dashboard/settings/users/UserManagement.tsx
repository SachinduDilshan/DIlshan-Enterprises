"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { Pencil, Search, Shield, Trash2, UserPlus, UserX } from "lucide-react";
import { db } from "@/lib/firebase";
import { adminFetch } from "@/lib/adminApi";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DeleteConfirmDialog } from "@/components/ui/DeleteConfirmDialog";
import { Dropdown } from "@/components/ui/Dropdown";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Panel } from "@/components/ui/Panel";
import { cn, formatDate } from "@/lib/utils";
import type { AppUser } from "@/types";

/* ------------------------------------------------------------------ */
/* Constants and helpers                                               */
/* ------------------------------------------------------------------ */

type StaffUser = AppUser & { phone?: string | null; createdAt?: any };
type Role = "admin" | "sales_rep" | "driver";
type StatusFilter = "all" | "active" | "inactive";

const ROLE_OPTIONS = [
  { value: "admin", label: "Admin", hint: "Full access, including staff and settings" },
  { value: "sales_rep", label: "Sales rep", hint: "Invoices, shops, stock and returns. Cannot delete records" },
  { value: "driver", label: "Driver", hint: "Dispatch only" },
];

const ROLE_FILTER_OPTIONS = [{ value: "", label: "All roles" }, ...ROLE_OPTIONS.map(r => ({ value: r.value, label: r.label }))];

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  sales_rep: "Sales rep",
  driver: "Driver",
};

const ROLE_VARIANT: Record<string, "purple" | "info" | "default"> = {
  admin: "purple",
  sales_rep: "info",
  driver: "default",
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function initials(name?: string): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function badPhone(phone: string): boolean {
  if (!phone.trim()) return false;
  const digits = phone.replace(/\D/g, "");
  return digits.length < 9 || digits.length > 12;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

const btnSmall =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";
const btnIcon =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50";

function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
      {message}
    </div>
  );
}

function PasswordInput({
  label, value, onChange, error, hint, placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  hint?: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="w-full">
      <label className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
        <div className="relative mt-1.5">
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            value={value}
            onChange={e => onChange(e.target.value)}
            placeholder={placeholder}
            aria-invalid={error ? true : undefined}
            className={cn(
              "h-11 w-full rounded-lg border bg-white px-3 pr-16 text-base font-normal text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 sm:h-10 sm:text-sm",
              error
                ? "border-red-400 focus:border-red-500 focus:ring-red-100"
                : "border-gray-300 focus:border-brand-500 focus:ring-brand-100"
            )}
          />
          <button
            type="button"
            onClick={() => setShow(v => !v)}
            aria-pressed={show}
            className="absolute right-1 top-1/2 h-9 -translate-y-1/2 rounded-md px-3 text-sm font-medium text-brand-700 hover:bg-gray-100"
          >
            {show ? "Hide" : "Show"}
          </button>
        </div>
      </label>
      {error && <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-xs text-gray-600">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add staff                                                           */
/* ------------------------------------------------------------------ */

interface FormErrors {
  name?: string;
  email?: string;
  phone?: string;
  password?: string;
  form?: string;
}

function AddStaffModal({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("sales_rep");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);

  function clear(field: keyof FormErrors) {
    setErrors(prev => ({ ...prev, [field]: undefined, form: undefined }));
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const next: FormErrors = {};
    if (name.trim().length < 2) next.name = "Enter the person's full name.";
    if (!EMAIL.test(email.trim())) next.email = "Enter a valid email address.";
    if (badPhone(phone)) next.phone = "Enter a valid phone number, for example 077 123 4567.";
    if (password.length < 6) next.password = "Use at least 6 characters.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await adminFetch("/api/create-user", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          role,
          password,
        }),
      });
      onClose();
    } catch (err: any) {
      setErrors({ form: err.message });
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Add staff account"
      subtitle="They sign in with this email and password"
      onClose={onClose}
      size="md"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="add-staff-form" className="flex-1" loading={saving}>
            Create account
          </Button>
        </div>
      }
    >
      <form id="add-staff-form" onSubmit={handleCreate} noValidate className="space-y-4">
        <Input
          label="Full name *"
          value={name}
          onChange={e => { setName(e.target.value); clear("name"); }}
          placeholder="e.g. Kamal Perera"
          error={errors.name}
          autoComplete="off"
          maxLength={80}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Email *"
            type="email"
            inputMode="email"
            value={email}
            onChange={e => { setEmail(e.target.value); clear("email"); }}
            placeholder="name@example.com"
            error={errors.email}
            autoComplete="off"
          />
          <Input
            label="Phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={e => { setPhone(e.target.value); clear("phone"); }}
            placeholder="077 123 4567"
            error={errors.phone}
            autoComplete="off"
          />
        </div>
        <Dropdown label="Role *" value={role} onChange={v => setRole(v as Role)} options={ROLE_OPTIONS} />
        <PasswordInput
          label="Password *"
          value={password}
          onChange={v => { setPassword(v); clear("password"); }}
          placeholder="At least 6 characters"
          error={errors.password}
          hint="Give it to them privately. They can keep using it, and you can reset it later."
        />
        <FormError message={errors.form} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Edit staff                                                          */
/* ------------------------------------------------------------------ */

function EditStaffModal({
  user, isSelf, onClose,
}: {
  user: StaffUser;
  isSelf: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(user.displayName ?? "");
  const [email, setEmail] = useState(user.email ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [role, setRole] = useState<Role>((user.role as Role) ?? "sales_rep");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);

  const roleChanged = role !== user.role;
  const emailChanged = email.trim().toLowerCase() !== (user.email ?? "").toLowerCase();

  function clear(field: keyof FormErrors) {
    setErrors(prev => ({ ...prev, [field]: undefined, form: undefined }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    const next: FormErrors = {};
    if (name.trim().length < 2) next.name = "Enter the person's full name.";
    if (!EMAIL.test(email.trim())) next.email = "Enter a valid email address.";
    if (badPhone(phone)) next.phone = "Enter a valid phone number, for example 077 123 4567.";
    if (password && password.length < 6) next.password = "Use at least 6 characters.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    // Send only what actually changed
    const body: Record<string, any> = {};
    if (name.trim() !== (user.displayName ?? "")) body.displayName = name.trim();
    if (emailChanged) body.email = email.trim().toLowerCase();
    if (phone.trim() !== (user.phone ?? "")) body.phone = phone.trim();
    if (roleChanged) body.role = role;
    if (password) body.newPassword = password;

    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      await adminFetch(`/api/users/${user.uid}`, { method: "PATCH", body: JSON.stringify(body) });
      onClose();
    } catch (err: any) {
      setErrors({ form: err.message });
      setSaving(false);
    }
  }

  return (
    <Modal
      title="Edit staff account"
      subtitle={user.email}
      onClose={onClose}
      size="md"
      footer={
        <div className="flex gap-3">
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="edit-staff-form" className="flex-1" loading={saving}>
            Save changes
          </Button>
        </div>
      }
    >
      <form id="edit-staff-form" onSubmit={handleSave} noValidate className="space-y-4">
        <Input
          label="Full name *"
          value={name}
          onChange={e => { setName(e.target.value); clear("name"); }}
          error={errors.name}
          autoComplete="off"
          maxLength={80}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Email *"
            type="email"
            inputMode="email"
            value={email}
            onChange={e => { setEmail(e.target.value); clear("email"); }}
            error={errors.email}
            autoComplete="off"
          />
          <Input
            label="Phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={e => { setPhone(e.target.value); clear("phone"); }}
            placeholder="077 123 4567"
            error={errors.phone}
            autoComplete="off"
          />
        </div>

        {emailChanged && !errors.email && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            They will have to sign in with the new email address. Alert emails will go to it too.
          </p>
        )}

        <Dropdown
          label="Role *"
          value={role}
          onChange={v => setRole(v as Role)}
          options={ROLE_OPTIONS}
          disabled={isSelf}
          hint={isSelf ? "You cannot change your own role." : undefined}
        />

        {roleChanged && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            Their access changes as soon as you save.
          </p>
        )}

        <div className="border-t border-gray-100 pt-4">
          <PasswordInput
            label="New password"
            value={password}
            onChange={v => { setPassword(v); clear("password"); }}
            placeholder="Leave empty to keep the current password"
            error={errors.password}
            hint={
              isSelf
                ? "Fill this in only if you want to change your own password."
                : "Fill this in to reset their password. They are signed out of other devices."
            }
          />
        </div>

        <FormError message={errors.form} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Page section                                                        */
/* ------------------------------------------------------------------ */

export default function UserManagement() {
  const { appUser } = useAuth();
  const isAdmin = appUser?.role === "admin";

  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);
  const [toDeactivate, setToDeactivate] = useState<StaffUser | null>(null);
  const [toDelete, setToDelete] = useState<StaffUser | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    // No orderBy here: it would hide any account that has no createdAt date
    return onSnapshot(
      collection(db, "users"),
      snap => {
        setUsers(snap.docs.map(d => ({ ...(d.data() as any), uid: d.id }) as StaffUser));
        setLoadError("");
        setLoading(false);
      },
      err => {
        console.error("Users load error:", err);
        setLoadError("Could not load staff accounts.");
        setLoading(false);
      }
    );
  }, [isAdmin]);

  /* ---------------- actions ---------------- */

  async function runAction(user: StaffUser, task: () => Promise<unknown>) {
    setBusyUid(user.uid);
    setActionError("");
    try {
      await task();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setBusyUid(null);
    }
  }

  function setActive(user: StaffUser, active: boolean) {
    return runAction(user, () =>
      adminFetch(`/api/users/${user.uid}`, { method: "PATCH", body: JSON.stringify({ active }) })
    );
  }

  async function confirmDeactivate(user: StaffUser) {
    await setActive(user, false);
    setToDeactivate(null);
  }

  async function confirmDelete(user: StaffUser) {
    await runAction(user, () => adminFetch(`/api/users/${user.uid}`, { method: "DELETE" }));
    setToDelete(null);
  }

  /* ---------------- derived ---------------- */

  const counts = useMemo(() => {
    const active = users.filter(u => u.active !== false).length;
    return { all: users.length, active, inactive: users.length - active };
  }, [users]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter(u => {
        if (statusFilter === "active" && u.active === false) return false;
        if (statusFilter === "inactive" && u.active !== false) return false;
        if (roleFilter && u.role !== roleFilter) return false;
        if (!q) return true;
        return (
          u.displayName?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          (u.phone ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.displayName ?? "").localeCompare(b.displayName ?? ""));
  }, [users, search, roleFilter, statusFilter]);

  const hasFilters = search.trim() !== "" || roleFilter !== "" || statusFilter !== "all";

  /* ---------------- render ---------------- */

  if (!isAdmin) {
    return (
      <Panel>
        <div className="flex flex-col items-center py-8 text-center">
          <Shield className="mb-3 h-8 w-8 text-gray-400" aria-hidden="true" />
          <p className="text-sm font-medium text-gray-900">Admin access required</p>
          <p className="mt-1 text-sm text-gray-600">Only an admin can manage staff accounts.</p>
        </div>
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      {(loadError || actionError) && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{loadError || actionError}</span>
          {actionError && (
            <button
              type="button"
              onClick={() => setActionError("")}
              className="flex-shrink-0 font-medium underline"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {/* Search and filters */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_1fr]">
        <div>
          <label htmlFor="staff-search" className="mb-1.5 block text-sm font-medium text-gray-700">
            Search
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              id="staff-search"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Name, email or phone"
              className="h-11 w-full rounded-lg border border-gray-300 bg-white pl-9 pr-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 sm:h-10 sm:text-sm"
            />
          </div>
        </div>
        <Dropdown label="Role" value={roleFilter} onChange={setRoleFilter} options={ROLE_FILTER_OPTIONS} />
      </div>

      <div
        className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0"
        role="group"
        aria-label="Filter by status"
      >
        {([
          { key: "all", label: "All", count: counts.all },
          { key: "active", label: "Active", count: counts.active },
          { key: "inactive", label: "Inactive", count: counts.inactive },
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

      <Panel
        title="Staff accounts"
        description={loading ? "Loading" : plural(shown.length, "account")}
        flush
        action={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-700"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add staff
          </button>
        }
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
              {hasFilters ? "No accounts match" : "No staff accounts yet"}
            </p>
            <p className="mt-1 text-sm text-gray-600">
              {hasFilters ? "Try a different search or filter." : "Add the first staff member."}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={() => { setSearch(""); setRoleFilter(""); setStatusFilter("all"); }}
                className="mt-3 text-sm font-medium text-brand-700 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {shown.map(u => {
              const isMe = u.uid === appUser?.uid;
              const inactive = u.active === false;
              const busy = busyUid === u.uid;

              return (
                <li key={u.uid} className="px-4 py-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div
                        aria-hidden="true"
                        className={cn(
                          "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 text-sm font-semibold",
                          inactive ? "text-gray-500" : "text-gray-700"
                        )}
                      >
                        {initials(u.displayName)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p
                            className={cn(
                              "truncate text-sm font-medium",
                              inactive ? "text-gray-600" : "text-gray-900"
                            )}
                          >
                            {u.displayName || "Unnamed"}
                          </p>
                          {isMe && <span className="text-xs text-gray-600">(you)</span>}
                          <Badge variant={ROLE_VARIANT[u.role] ?? "default"}>
                            {ROLE_LABEL[u.role] ?? u.role}
                          </Badge>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                              inactive
                                ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200"
                                : "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                            )}
                          >
                            {inactive ? "Inactive" : "Active"}
                          </span>
                        </div>
                        <p className="truncate text-xs text-gray-600">
                          {u.email}
                          {u.phone ? ` · ${u.phone}` : ""}
                        </p>
                        {u.createdAt && (
                          <p className="text-xs text-gray-600">Added {formatDate(u.createdAt)}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(u)}
                        disabled={busy}
                        aria-label="Edit staff account"
                        title="Edit"
                        className="inline-flex h-9 w-9 sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-gray-300 bg-white px-0 sm:px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>

                      {!isMe && (
                        <>
                          {inactive ? (
                            <button
                              type="button"
                              onClick={() => setActive(u, true)}
                              disabled={busy}
                              className="inline-flex h-9 items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-medium text-emerald-700 transition-colors hover:border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {busy ? "Saving..." : "Activate"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setToDeactivate(u)}
                              disabled={busy}
                              className="inline-flex h-9 items-center rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-medium text-red-700 transition-colors hover:border-red-300 hover:bg-red-100 hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Deactivate
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setToDelete(u)}
                            disabled={busy}
                            aria-label={`Delete ${u.displayName || u.email}`}
                            title="Delete account"
                            className={btnIcon}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {showAdd && <AddStaffModal onClose={() => setShowAdd(false)} />}

      {editing && (
        <EditStaffModal
          key={editing.uid}
          user={editing}
          isSelf={editing.uid === appUser?.uid}
          onClose={() => setEditing(null)}
        />
      )}

      {toDeactivate && (
        <ConfirmDialog
          title="Deactivate account?"
          description={`${toDeactivate.displayName} (${toDeactivate.email}) will be signed out and cannot sign in until you activate the account again. Their records are kept.`}
          confirmLabel="Deactivate"
          icon={UserX}
          iconBg="bg-red-50"
          iconColor="text-red-600"
          confirmClassName="bg-red-600 text-white hover:bg-red-700"
          onConfirm={() => confirmDeactivate(toDeactivate)}
          onCancel={() => setToDeactivate(null)}
        />
      )}

      {toDelete && (
        <DeleteConfirmDialog
          title="Delete account"
          description={`${toDelete.displayName || toDelete.email}\n${toDelete.email} · ${ROLE_LABEL[toDelete.role] ?? toDelete.role}\nTheir sign-in is removed for good. Invoices and other records they created are kept.`}
          onConfirm={() => confirmDelete(toDelete)}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  );
}