"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface ModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  size?: string; // sm, md, lg or xl. Anything else falls back to md.
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const WIDTH: Record<string, string> = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-lg",
  xl: "sm:max-w-2xl",
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const STYLES = `
  @keyframes modalFade { from { opacity: 0 } to { opacity: 1 } }
  @keyframes modalFadeOut { from { opacity: 1 } to { opacity: 0 } }
  @keyframes modalUp { from { transform: translateY(24px); opacity: 0 } to { transform: none; opacity: 1 } }
  @keyframes modalDown { from { transform: none; opacity: 1 } to { transform: translateY(24px); opacity: 0 } }
  .modal-backdrop { animation: modalFade 0.15s ease-out both; }
  .modal-backdrop.modal-closing { animation: modalFadeOut 0.15s ease-in both; }
  .modal-panel { animation: modalUp 0.2s ease-out both; }
  .modal-panel.modal-closing { animation: modalDown 0.15s ease-in both; }
  @media (prefers-reduced-motion: reduce) {
    .modal-backdrop, .modal-panel { animation: none !important; }
  }
`;

export function Modal({
  title, subtitle, onClose, size = "md", footer, children, className,
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [closing, setClosing] = useState(false);

  // Move focus into the dialog, lock the page behind it, and give focus back on close
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      if (timer.current) window.clearTimeout(timer.current);
      previous?.focus?.();
    };
  }, []);

  function requestClose() {
    if (closing) return;
    setClosing(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    timer.current = window.setTimeout(onClose, reduce ? 0 : 150);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      requestClose();
      return;
    }
    if (e.key !== "Tab") return;

    // Keep Tab inside the dialog
    const root = panelRef.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      el => el.offsetParent !== null || el === document.activeElement
    );
    if (items.length === 0) {
      e.preventDefault();
      root.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;
    if (e.shiftKey && (current === first || current === root)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && current === last) {
      e.preventDefault();
      first.focus();
    }
  }

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-end justify-center sm:items-center sm:p-4"
      onKeyDown={onKeyDown}
    >
      <div
        aria-hidden="true"
        onClick={requestClose}
        className={cn("modal-backdrop absolute inset-0 bg-[#16152F]/60", closing && "modal-closing")}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "modal-panel relative flex max-h-[calc(100dvh-24px)] w-full flex-col overflow-hidden rounded-t-xl border border-gray-200 bg-white shadow-xl outline-none sm:max-h-[calc(100dvh-64px)] sm:rounded-xl",
          WIDTH[size] ?? WIDTH.md,
          closing && "modal-closing",
          className
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold tracking-tight text-gray-900">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-sm text-gray-600">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="-mr-2 -mt-1 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-5">
          {children}
        </div>

        {/* Footer (stays visible while the body scrolls) */}
        {footer && (
          <div
            className="border-t border-gray-200 bg-gray-50 px-5 py-4"
            style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
          >
            {footer}
          </div>
        )}
      </div>

      <style>{STYLES}</style>
    </div>,
    document.body
  );
}