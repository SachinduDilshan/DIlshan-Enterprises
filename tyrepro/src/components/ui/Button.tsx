import { forwardRef } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "outline" | "danger" | "success" | "ghost";
type Size = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const VARIANTS: Record<Variant, string> = {
  primary:   "bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-brand-500",
  secondary: "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 focus-visible:ring-brand-500",
  outline:   "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 focus-visible:ring-brand-500",
  danger:    "bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-500",
  success:   "bg-emerald-700 text-white hover:bg-emerald-800 focus-visible:ring-emerald-500",
  ghost:     "text-gray-700 hover:bg-gray-100 focus-visible:ring-brand-500",
};

const SIZES: Record<Size, string> = {
  sm:   "h-9 gap-1.5 px-3 text-sm",
  md:   "h-11 gap-2 px-4 text-sm sm:h-10",
  lg:   "h-12 gap-2 px-5 text-base sm:h-11",
  icon: "h-10 w-10",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, disabled, className, children, ...rest },
  ref
) {
  // A page can still set its own colour with a bg- class (for example a green button)
  const customColour = /(^|\s)bg-/.test(className ?? "");

  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex items-center justify-center rounded-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
        SIZES[size],
        !customColour && VARIANTS[variant],
        className
      )}
      {...rest}
    >
      {loading && (
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
});