"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SearchOption {
  value: string;
  label: string;
  /** small second line */
  hint?: string;
  /** bold text on the right, for example a price */
  meta?: string;
  /** small text on the right, for example stock */
  note?: string;
  noteTone?: "ok" | "low" | "out" | "muted";
  /** extra words that can be searched but are not shown */
  keywords?: string;
  /** lower numbers are listed first when matches are equally good */
  rank?: number;
  disabled?: boolean;
}

export interface SearchSelectProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchOption[];
  placeholder?: string;
  emptyText?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  maxResults?: number;
}

interface Place {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const NOTE_TONE: Record<NonNullable<SearchOption["noteTone"]>, string> = {
  ok: "text-emerald-700",
  low: "text-orange-700 dark:text-orange-400",
  out: "text-red-700",
  muted: "text-gray-500",
};

// "165/70 R13" and "165 70 r13" both become the same letters and digits
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function SearchSelect({
  label, value, onChange, options, placeholder = "Search...",
  emptyText = "Nothing matches your search", error, hint, disabled,
  className, id, maxResults = 40,
}: SearchSelectProps) {
  const autoId = useId();
  const baseId = id ?? autoId;
  const listId = `${baseId}-list`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find(o => o.value === value) ?? null;

  // Search text is built once per option list
  const indexed = useMemo(
    () => options.map(o => ({ o, hay: squash(`${o.label} ${o.hint ?? ""} ${o.keywords ?? ""}`), name: squash(o.label) })),
    [options]
  );

  const { shown, total } = useMemo(() => {
    const tokens = query.trim().split(/\s+/).map(squash).filter(Boolean);

    const scored: { o: SearchOption; score: number }[] = [];
    for (const { o, hay, name } of indexed) {
      let score = 0;
      let ok = true;
      for (const t of tokens) {
        const at = hay.indexOf(t);
        if (at < 0) { ok = false; break; }
        score += name.startsWith(t) ? 6 : name.includes(t) ? 4 : 2;
        if (at === 0) score += 1;
      }
      if (ok) scored.push({ o, score });
    }

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        (a.o.rank ?? 0) - (b.o.rank ?? 0) ||
        a.o.label.localeCompare(b.o.label, undefined, { numeric: true })
    );
    return { shown: scored.slice(0, maxResults).map(s => s.o), total: scored.length };
  }, [indexed, query, maxResults]);

  // Put the list under the box, or above it when there is no room (also works above a phone keyboard)
  const reposition = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const below = vh - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 220 && above > below;
    setPlace({
      left: r.left,
      width: r.width,
      top: up ? undefined : r.bottom + 4,
      bottom: up ? window.innerHeight - r.top + 4 : undefined,
      maxHeight: Math.max(140, Math.min(360, up ? above : below)),
    });
  }, []);

  function openList() {
    if (disabled) return;
    reposition();
    setOpen(true);
  }

  function closeList() {
    setOpen(false);
    setQuery("");
  }

  function choose(option: SearchOption | undefined) {
    if (!option || option.disabled) return;
    onChange(option.value);
    closeList();
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t) || listRef.current?.contains(t)) return;
      closeList();
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    window.visualViewport?.addEventListener("resize", reposition);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      window.visualViewport?.removeEventListener("resize", reposition);
    };
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openList();
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive(i => Math.min(i + 1, shown.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive(i => Math.max(i - 1, 0));
        break;
      case "Home":
        if (e.ctrlKey) { e.preventDefault(); setActive(0); }
        break;
      case "End":
        if (e.ctrlKey) { e.preventDefault(); setActive(Math.max(shown.length - 1, 0)); }
        break;
      case "Enter":
        e.preventDefault();
        choose(shown[active]);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation(); // do not also close a popup form around it
        closeList();
        break;
      case "Tab":
        closeList();
        break;
    }
  }

  return (
    <div className={cn("w-full", className)}>
      {label && (
        <label htmlFor={baseId} className="mb-1.5 block text-sm font-medium text-gray-700">
          {label}
        </label>
      )}

      <div ref={wrapRef} className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          id={baseId}
          type="text"
          role="combobox"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${baseId}-opt-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          disabled={disabled}
          value={open ? query : selected?.label ?? ""}
          placeholder={selected ? selected.label : placeholder}
          onFocus={openList}
          onClick={() => { if (!open) openList(); }}
          onChange={e => {
            setQuery(e.target.value);
            setActive(0);
            if (!open) openList();
          }}
          onKeyDown={onKeyDown}
          className={cn(
            "h-11 w-full truncate rounded-lg border bg-white pl-9 pr-10 text-base text-gray-900 focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-gray-50 sm:h-10 sm:text-sm",
            selected && !open ? "placeholder:text-gray-900" : "placeholder:text-gray-500",
            error
              ? "border-red-400 focus:border-red-500 focus:ring-red-100"
              : "border-gray-300 focus:border-brand-500 focus:ring-brand-100"
          )}
        />
        {selected && !disabled ? (
          <button
            type="button"
            aria-label="Clear selection"
            onMouseDown={e => e.preventDefault()}
            onClick={() => { onChange(""); setQuery(""); inputRef.current?.focus(); }}
            className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <ChevronDown
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
            aria-hidden="true"
          />
        )}
      </div>

      {error && <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>}
      {hint && !error && <p className="mt-1.5 text-xs text-gray-600">{hint}</p>}

      {open && place && typeof document !== "undefined" &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            style={{
              position: "fixed",
              left: place.left,
              width: place.width,
              top: place.top,
              bottom: place.bottom,
              maxHeight: place.maxHeight,
            }}
            className="z-[100001] overflow-y-auto overscroll-contain rounded-lg border border-gray-200 bg-white p-1 shadow-lg"
          >
            {shown.length === 0 && (
              <li role="presentation" className="px-3 py-5 text-center text-sm text-gray-600">
                {emptyText}
              </li>
            )}

            {shown.map((o, i) => (
              <li
                key={o.value}
                id={`${baseId}-opt-${i}`}
                role="option"
                data-index={i}
                aria-selected={o.value === value}
                aria-disabled={o.disabled || undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={e => e.preventDefault()}
                onClick={() => choose(o)}
                className={cn(
                  "flex min-h-[52px] cursor-pointer items-center gap-3 rounded-md px-3 py-2",
                  i === active ? "bg-brand-50" : "hover:bg-gray-50",
                  o.disabled && "cursor-not-allowed opacity-50"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span
                    title={o.label}
                    className={cn(
                      "block truncate text-sm text-gray-900",
                      o.value === value ? "font-semibold" : "font-medium"
                    )}
                  >
                    {o.label}
                  </span>
                  {o.hint && <span className="block truncate text-xs text-gray-600">{o.hint}</span>}
                </span>

                {(o.meta || o.note) && (
                  <span className="flex-shrink-0 text-right">
                    {o.meta && (
                      <span className="block text-sm font-semibold tabular-nums text-gray-900">{o.meta}</span>
                    )}
                    {o.note && (
                      <span className={cn("block text-xs", NOTE_TONE[o.noteTone ?? "muted"])}>{o.note}</span>
                    )}
                  </span>
                )}

                {o.value === value && (
                  <Check className="h-4 w-4 flex-shrink-0 text-brand-600" aria-hidden="true" />
                )}
              </li>
            ))}

            {total > shown.length && (
              <li role="presentation" className="px-3 py-2 text-center text-xs text-gray-600">
                Showing {shown.length} of {total}. Keep typing to narrow it down.
              </li>
            )}
          </ul>,
          document.body
        )}

      {open && (
        <span className="sr-only" role="status" aria-live="polite">
          {total === 0 ? emptyText : `${total} ${total === 1 ? "result" : "results"}`}
        </span>
      )}
    </div>
  );
}