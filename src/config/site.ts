export const SITE = {
  name: "Proactive AI",
  tagline: "AI-powered desktop IDE",
  title: "Proactive AI — AI-Powered Desktop IDE",
  description:
    "Write, run and debug your code with Proactive AI, a desktop IDE featuring project-aware AI assistance, intelligent code suggestions and developer tools.",
  /** Set NEXT_PUBLIC_SITE_URL to the deployed origin (for example https://example.com). Never hard-code a domain. */
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  hasConfiguredUrl: Boolean(process.env.NEXT_PUBLIC_SITE_URL),
} as const;

export interface NavLink {
  label: string;
  href: string;
}

/** Anchors on the home page, plus the download page. */
export const NAV_LINKS: readonly NavLink[] = [
  { label: "Features", href: "/#features" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Privacy", href: "/privacy" },
  { label: "Download", href: "/download" },
];

export const FOOTER_GROUPS: readonly { title: string; links: readonly NavLink[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/#features" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Download", href: "/download" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Installation guide", href: "/install" },
      { label: "Frequently asked questions", href: "/#faq" },
    ],
  },
  {
    title: "Privacy",
    links: [
      { label: "Privacy information", href: "/privacy" },
      { label: "AI data handling", href: "/privacy#ai-data" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Create account", href: "/signup" },
      { label: "Sign in", href: "/login" },
    ],
  },
];
