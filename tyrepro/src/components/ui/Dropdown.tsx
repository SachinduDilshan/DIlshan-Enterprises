"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DropdownOption {
  value: string;
  label: string;
  hint?: string;      // small second line, for example a SKU and price
  disabled?: boolean;
}

export interface DropdownProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  id?: string;
}

interface Place {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

function firstEnabled(opts: DropdownOption[]): number {
  return opts.findIndex(o => !o.disabled);
}

function lastEnabled(opts: DropdownOption[]): number {
  for (let i = opts.length - 1; i >= 0; i--) if (!opts[i].disabled) return i;
  return -1;
}

function stepEnabled(opts: DropdownOption[], from: number, dir: 1 | -1): number {
  const n = opts.length;
  if (n === 0) return -1;
  let i = from;
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    if (!opts[i].disabled) return i;
  }
  return from;
}

export function Dropdown({
  label, value, onChange, options, placeholder, disabled, error, hint, className, id,
}: DropdownProps) {
  const autoId = useId();
  const baseId = id ?? autoId;
  const listId = `${baseId}-list`;

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<Place | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedIndex = options.findIndex(o => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  // Work out where the list goes: below the button, or above it when there is no room
  const reposition = useCallback(() => {
    const el = buttonRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight;
    const below = vh - r.bottom - 12;
    const above = r.top - 12;
    const wanted = Math.min(options.length * 48 + 8, 288);
    const up = below < Math.min(wanted, 220) && above > below;
    setPlace({
      left: r.left,
      width: r.width,
      top: up ? undefined : r.bottom + 4,
      bottom: up ? vh - r.top + 4 : undefined,
      maxHeight: Math.max(120, Math.min(288, up ? above : below)),
    });
  }, [options.length]);

  function openList() {
    if (disabled) return;
    reposition();
    setActive(selectedIndex >= 0 ? selectedIndex : firstEnabled(options));
    setOpen(true);
  }

  function closeList(refocus = true) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }

  function choose(i: number) {
    const option = options[i];
    if (!option || option.disabled) return;
    onChange(option.value);
    closeList();
  }

  // While open: close on outside tap, and follow the button if the page scrolls or resizes
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open, reposition]);

  // Keep the highlighted option in view
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openList();
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive(i => stepEnabled(options, i, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive(i => stepEnabled(options, i, -1));
        break;
      case "Home":
        e.preventDefault();
        setActive(firstEnabled(options));
        break;
      case "End":
        e.preventDefault();
        setActive(lastEnabled(options));
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        if (active >= 0) choose(active);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation(); // do not also close a popup form around it
        closeList();
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  return (
    <div className={cn("w-full", className)}>
      {label && (
        <label id={`${baseId}-label`} htmlFor={baseId} className="mb-1.5 block text-sm font-medium text-gray-700">
          {label}
        </label>
      )}

      <button
        ref={buttonRef}
        id={baseId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={label ? `${baseId}-label ${baseId}` : undefined}
        aria-activedescendant={open && active >= 0 ? `${baseId}-opt-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        disabled={disabled}
        onClick={() => (open ? closeList(false) : openList())}
        onKeyDown={onKeyDown}
        className={cn(
          "flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-left text-base transition-colors focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-gray-50 sm:min-h-[40px] sm:text-sm",
          error
            ? "border-red-400 focus:border-red-500 focus:ring-red-100"
            : open
              ? "border-brand-500 ring-2 ring-brand-100"
              : "border-gray-300 hover:border-gray-400 focus:border-brand-500 focus:ring-brand-100"
        )}
      >
        <span className={cn("min-w-0 flex-1 break-words leading-5", selected ? "text-gray-900" : "text-gray-500")}>
          {selected ? selected.label : placeholder ?? "Select..."}
        </span>
        <ChevronDown
          className={cn("h-4 w-4 flex-shrink-0 text-gray-500 transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {error && (
        <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>
      )}
      {hint && !error && <p className="mt-1.5 text-xs text-gray-600">{hint}</p>}

      {open && place && typeof document !== "undefined" &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-labelledby={label ? `${baseId}-label` : undefined}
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
            {options.length === 0 && (
              <li className="px-3 py-3 text-sm text-gray-600">No options available</li>
            )}
            {options.map((o, i) => (
              <li
                key={o.value || `empty-${i}`}
                id={`${baseId}-opt-${i}`}
                role="option"
                data-index={i}
                aria-selected={o.value === value}
                aria-disabled={o.disabled || undefined}
                onMouseEnter={() => { if (!o.disabled) setActive(i); }}
                onMouseDown={e => e.preventDefault()}
                onClick={() => choose(i)}
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm",
                  o.disabled && "cursor-not-allowed opacity-50",
                  i === active ? "bg-brand-50" : "hover:bg-gray-50"
                )}
              >
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block break-words",
                      o.value === value ? "font-medium text-gray-900" : "text-gray-800"
                    )}
                  >
                    {o.label}
                  </span>
                  {o.hint && <span className="mt-0.5 block text-xs text-gray-600">{o.hint}</span>}
                </span>
                {o.value === value && (
                  <Check className="h-4 w-4 flex-shrink-0 text-brand-600" aria-hidden="true" />
                )}
              </li>
            ))}
          </ul>,
          document.body
        )}
    </div>
  );
}