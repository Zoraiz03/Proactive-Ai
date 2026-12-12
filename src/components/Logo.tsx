import Link from "next/link";

/** The same mark as the desktop app: an amber tile with a dark ring. */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill="#f2a65a" />
      <circle cx="16" cy="16" r="5.2" fill="none" stroke="#1a1206" strokeWidth="3.2" />
    </svg>
  );
}

export default function Logo({ href = "/", className = "" }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={`inline-flex min-h-11 items-center gap-2.5 rounded-md ${className}`} aria-label="Proactive AI, home">
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight text-fg">Proactive·AI</span>
    </Link>
  );
}
