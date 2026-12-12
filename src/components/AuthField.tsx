"use client";

import { useId } from "react";

interface Props {
  label: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  hint?: string;
}

export default function AuthField({ label, type, value, onChange, placeholder, autoComplete, hint }: Props) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-fg-2">
        {label}
      </label>
      <input
        id={id}
        type={type}
        required
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 min-h-11 w-full rounded-lg border border-line-strong bg-surface-2 px-3.5 text-sm text-fg outline-none transition-colors placeholder:text-subtle focus:border-accent focus:ring-2 focus:ring-[var(--accent-soft)]"
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-subtle">
          {hint}
        </p>
      )}
    </div>
  );
}
