import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ThemeToggle from "@/components/site/ThemeToggle";
import Logo from "@/components/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-page items-center justify-between px-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg">
            <ArrowLeft size={15} aria-hidden="true" />
            Back<span className="hidden sm:inline">to website</span>
          </Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="flex flex-1 items-start justify-center px-5 pb-16 pt-10 outline-none sm:pt-16">
        <div className="w-full max-w-[380px]">{children}</div>
      </main>
    </div>
  );
}
