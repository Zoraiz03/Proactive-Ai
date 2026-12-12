import Link from "next/link";
import type { ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 disabled:cursor-not-allowed";
const sizes = { md: "min-h-11 px-4 text-sm", lg: "min-h-12 px-5 text-[15px]" } as const;
const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover",
  secondary: "border border-line-strong bg-surface-2 text-fg hover:border-subtle hover:bg-raised",
  ghost: "text-fg-2 hover:text-fg",
};

export function buttonClass(variant: Variant = "primary", size: keyof typeof sizes = "md", extra = "") {
  return `${base} ${sizes[size]} ${variants[variant]} ${extra}`.trim();
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className = "",
  children,
}: {
  href: string;
  variant?: Variant;
  size?: keyof typeof sizes;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

export function Container({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`mx-auto w-full max-w-page px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-accent">{children}</p>;
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  children,
  align = "left",
  as: Tag = "h2",
}: {
  id?: string;
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  align?: "left" | "center";
  as?: "h1" | "h2";
}) {
  return (
    <div className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <Tag id={id} className="mt-3 text-balance text-3xl font-semibold tracking-tight text-fg sm:text-4xl">{title}</Tag>
      {children && <p className="mt-4 text-pretty text-base leading-relaxed text-muted sm:text-lg">{children}</p>}
    </div>
  );
}

/** Small label for experimental or planned things, so the page never oversells. */
export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        tone === "accent" ? "border-accent-line bg-[var(--accent-soft)] text-accent" : "border-line-strong text-muted"
      }`}
    >
      {children}
    </span>
  );
}
