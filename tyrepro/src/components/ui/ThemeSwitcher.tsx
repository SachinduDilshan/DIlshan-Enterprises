"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";
import type { Theme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

const OPTIONS: { value: Theme; label: string; icon: React.ElementType }[] = [
  { value: "light",  label: "Light",  icon: Sun },
  { value: "dark",   label: "Dark",   icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

interface ThemeSwitcherProps {
  /** navy is for the dark sidebar, surface is for white or dark cards */
  variant?: "surface" | "navy";
  iconsOnly?: boolean;
  className?: string;
}

export function ThemeSwitcher({
  variant = "surface", iconsOnly = false, className,
}: ThemeSwitcherProps) {
  const { theme, setTheme, mounted } = useTheme();
  const navy = variant === "navy";

  return (
    <div
      role="group"
      aria-label="Colour theme"
      className={cn(
        "flex w-full rounded-lg p-0.5",
        navy ? "bg-white/10" : "bg-gray-100",
        className
      )}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = mounted && theme === value;
        return (
          <button
            key={value}
            type="button"
            title={label}
            aria-label={iconsOnly ? label : undefined}
            aria-pressed={active}
            onClick={() => setTheme(value)}
            className={cn(
              "flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors",
              active
                ? navy
                  ? "bg-white text-[#100c5f] shadow-sm"
                  : "bg-white text-gray-900 shadow-sm"
                : navy
                  ? "text-white/75 hover:text-white"
                  : "text-gray-600 hover:text-gray-900"
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {!iconsOnly && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}