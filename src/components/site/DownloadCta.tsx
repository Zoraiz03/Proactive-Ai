"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowRight } from "lucide-react";
import { DOWNLOADS, PLATFORMS, anyDownloadAvailable, availableAssetsFor, type Platform } from "@/config/downloads";
import { detectVisitor, type Visitor } from "@/lib/platform";
import { buttonClass } from "./ui";

const NAME: Record<Platform, string> = { macos: "macOS", windows: "Windows", linux: "Linux" };

function readVisitor(): Visitor {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  let hint = nav.userAgentData?.platform ?? navigator.platform ?? "";
  if (/mac/i.test(hint) && navigator.maxTouchPoints > 1) hint = "iPadOS";
  return detectVisitor(navigator.userAgent, hint);
}

/**
 * The main call to action. It names the visitor's platform only when a real installer exists for it;
 * otherwise it honestly says "View downloads". It never starts a download by itself.
 */
export default function DownloadCta({ showSecondary = true, align = "center" }: { showSecondary?: boolean; align?: "left" | "center" }) {
  const center = align === "center";
  const [visitor, setVisitor] = useState<Visitor>("unknown");
  useEffect(() => setVisitor(readVisitor()), []);

  const platform = visitor === "macos" || visitor === "windows" || visitor === "linux" ? visitor : null;
  const matches = platform ? availableAssetsFor(platform) : [];
  const single = matches.length === 1 ? matches[0] : null;

  let label = "View downloads";
  let href = "/download";
  if (platform && single?.url) {
    label = `Download for ${NAME[platform]}`;
    href = single.url;
  } else if (platform && matches.length > 1) {
    label = `Download for ${NAME[platform]}`;
    href = `/download#${platform}`;
  }
  const external = href.startsWith("https://");

  const status = !anyDownloadAvailable()
    ? "Installers are not published yet. The download page lists what is planned."
    : visitor === "mobile"
      ? "Proactive AI is a desktop application. Open this page on your computer to download it."
      : platform && matches.length === 0
        ? `A ${NAME[platform]} installer is not available yet. Other platforms are listed on the download page.`
        : "Choose another platform on the download page.";

  const verified = PLATFORMS.find((p) => p.id === (platform ?? "macos"));

  return (
    <div className={center ? "text-center" : ""}>
      <div className={`flex flex-col gap-3 sm:flex-row sm:items-center ${center ? "justify-center" : ""}`}>
        {external ? (
          <a href={href} className={buttonClass("primary", "lg")}>
            {label}
            <ArrowDown size={18} aria-hidden="true" />
          </a>
        ) : (
          <Link href={href} className={buttonClass("primary", "lg")}>
            {label}
            <ArrowDown size={18} aria-hidden="true" />
          </Link>
        )}
        {showSecondary && (
          <Link href="/#how-it-works" className={buttonClass("secondary", "lg")}>
            See how it works
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        )}
      </div>
      <p className={`mt-4 max-w-md text-sm leading-relaxed text-muted ${center ? "mx-auto" : ""}`} aria-live="polite">
        {status}
      </p>
      {DOWNLOADS.length > 0 && anyDownloadAvailable() && (
        <p className="mt-2 text-sm">
          <Link href="/download" className="text-accent underline-offset-4 hover:underline">
            View all download options
          </Link>
        </p>
      )}
      {verified && !anyDownloadAvailable() && <p className="mt-2 text-xs text-subtle">{verified.verification}</p>}
    </div>
  );
}
