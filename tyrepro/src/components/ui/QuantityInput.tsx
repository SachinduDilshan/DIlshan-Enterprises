"use client";

import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface QuantityInputProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  error?: string;
  hint?: string;
  className?: string;
}

// A number box with minus and plus buttons. The value is kept as text,
// so the box can be cleared and a new number typed straight away.
export function QuantityInput({
  label, value, onChange, min = 1, max, error, hint, className,
}: QuantityInputProps) {
  const id = useId();
  const parsed = parseInt(value, 10);
  const current = Number.isFinite(parsed) ? parsed : 0;

  function set(n: number) {
    let next = Math.max(min, n);
    if (max !== undefined) next = Math.min(max, next);
    onChange(String(next));
  }

  const stepper =
    "flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-50 active:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className={cn("w-full", className)}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-gray-700">
          {label}
        </label>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Decrease quantity"
          onClick={() => set(current - 1)}
          disabled={current <= min}
          className={stepper}
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>

        <input
          id={id}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onChange={e => onChange(e.target.value.replace(/[^\d]/g, ""))}
          onFocus={e => e.currentTarget.select()}
          aria-invalid={error ? true : undefined}
          className={cn(
            "h-11 min-w-0 flex-1 rounded-lg border bg-white text-center text-lg font-semibold tabular-nums text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2",
            error
              ? "border-red-400 focus:border-red-500 focus:ring-red-100"
              : "border-gray-300 focus:border-brand-500 focus:ring-brand-100"
          )}
        />

        <button
          type="button"
          aria-label="Increase quantity"
          onClick={() => set(current + 1)}
          disabled={max !== undefined && current >= max}
          className={stepper}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>
      )}
      {hint && !error && <p className="mt-1.5 text-xs text-gray-600">{hint}</p>}
    </div>
  );
}