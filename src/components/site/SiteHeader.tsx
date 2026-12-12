"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Download, Menu, X } from "lucide-react";
import ThemeToggle from "@/components/site/ThemeToggle";
import Logo from "@/components/Logo";
import { NAV_LINKS } from "@/config/site";
import { buttonClass } from "./ui";

const SECTION_IDS = ["features", "how-it-works"];

export default function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the mobile menu whenever the page changes.
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  // Highlight the home-page section that is on screen.
  useEffect(() => {
    if (pathname !== "/") {
      setSection(null);
      return;
    }
    const elements = SECTION_IDS.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => Boolean(el));
    if (!elements.length || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        setSection(SECTION_IDS.find((id) => visible.has(id)) ?? null);
      },
      { rootMargin: "-30% 0px -55% 0px" },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  const isActive = (href: string) => {
    if (href.startsWith("/#")) return pathname === "/" && section === href.slice(2);
    return pathname === href;
  };

  return (
    <>
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-200 ${
        scrolled || open ? "border-line bg-[color:color-mix(in_srgb,var(--bg)_90%,transparent)] backdrop-blur-md" : "border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 w-full max-w-page items-center justify-between gap-2 px-5 sm:px-8">
        <Logo />

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive(link.href) ? "page" : undefined}
              className={`rounded-md px-3 py-2 text-sm transition-colors ${
                isActive(link.href) ? "text-fg" : "text-muted hover:text-fg"
              }`}
            >
              {link.label}
              <span
                aria-hidden="true"
                className={`mx-auto mt-0.5 block h-px bg-accent transition-all ${isActive(link.href) ? "w-full opacity-100" : "w-0 opacity-0"}`}
              />
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/download" className={buttonClass("primary", "md", "hidden lg:inline-flex")}>
            Download App
            <Download size={16} aria-hidden="true" />
          </Link>
          <button
            ref={menuButton}
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-line-strong text-fg lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>

    </header>
      {open && (
        <div id="mobile-menu" className="fade fixed inset-x-0 bottom-0 top-16 z-30 overflow-y-auto border-t border-line bg-bg px-5 pb-10 pt-4 lg:hidden">
          <nav aria-label="Mobile">
            <ul className="divide-y divide-line">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-14 items-center text-lg font-medium text-fg"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <Link href="/download" onClick={() => setOpen(false)} className={buttonClass("primary", "lg", "mt-6 w-full")}>
            Download App
            <Download size={18} aria-hidden="true" />
          </Link>
          <p className="mt-4 text-sm text-muted">Proactive AI is a desktop application for your computer.</p>
        </div>
      )}
    </>
  );
}
