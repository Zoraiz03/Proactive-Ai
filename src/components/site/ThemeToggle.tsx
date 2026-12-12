"use client";

import { Moon, Sun } from "lucide-react";

function toggleTheme() {
  const root = document.documentElement;
  const theme = root.dataset.theme === "light" ? "dark" : "light";
  root.dataset.theme = theme;
  try {
    localStorage.setItem("proactive-site-theme", theme);
  } catch {
    // The switch still works for this page when storage is blocked.
  }
}

export default function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg"
    >
      <span className="dark-only" title="Switch to light mode">
        <Sun size={19} aria-hidden="true" />
        <span className="sr-only">Switch to light mode</span>
      </span>
      <span className="light-only" title="Switch to dark mode">
        <Moon size={19} aria-hidden="true" />
        <span className="sr-only">Switch to dark mode</span>
      </span>
    </button>
  );
}
