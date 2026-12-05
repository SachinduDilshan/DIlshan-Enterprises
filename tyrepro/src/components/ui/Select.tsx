"use client";

import { Dropdown } from "@/components/ui/Dropdown";
import type { DropdownOption } from "@/components/ui/Dropdown";

interface SelectProps {
  label?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  options: DropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  id?: string;
  name?: string;
}

// Keeps the older onChange(e) style, so pages written for it keep working
export function Select({ onChange, name, required, ...rest }: SelectProps) {
  return (
    <Dropdown
      {...rest}
      onChange={value =>
        onChange({ target: { value, name } } as unknown as React.ChangeEvent<HTMLSelectElement>)
      }
    />
  );
}