"use client";

import { useEffect, useState } from "react";
import { ArrowDown, Check, Clock } from "lucide-react";
import {
  ARCHITECTURE_LABEL,
  FORMAT_LABEL,
  MACOS_ARCHITECTURE_LABEL,
  PLATFORMS,
  assetsFor,
  formatBytes,
  isDownloadable,
  type DownloadAsset,
  type Platform,
} from "@/config/downloads";
import { detectVisitor, type Visitor } from "@/lib/platform";
import { buttonClass, Pill } from "./ui";

function archLabel(asset: DownloadAsset) {
  return asset.platform === "macos" ? MACOS_ARCHITECTURE_LABEL[asset.architecture] : ARCHITECTURE_LABEL[asset.architecture];
}

function AssetRow({ asset }: { asset: DownloadAsset }) {
  const ready = isDownloadable(asset);
  const name = `${archLabel(asset)}, ${FORMAT_LABEL[asset.format]}`;
  return (
    <li className="rounded-lg border border-line bg-bg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-fg">{archLabel(asset)}</p>
          <p className="mt-0.5 text-xs text-muted">{FORMAT_LABEL[asset.format]}</p>
        </div>
        {ready && asset.url ? (
          <a href={asset.url} className={buttonClass("primary", "md")} aria-label={`Download ${name}`}>
            Download
            <ArrowDown size={16} aria-hidden="true" />
          </a>
        ) : (
          <button type="button" disabled aria-disabled="true" className={buttonClass("secondary", "md", "opacity-60")} aria-label={`${name}: not yet available`}>
            <Clock size={16} aria-hidden="true" />
            Coming soon
          </button>
        )}
      </div>
      {ready && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-4">
          {asset.version && (
            <div>
              <dt className="text-subtle">Version</dt>
              <dd className="text-fg-2">{asset.version}</dd>
            </div>
          )}
          {asset.sizeBytes !== undefined && (
            <div>
              <dt className="text-subtle">Size</dt>
              <dd className="text-fg-2">{formatBytes(asset.sizeBytes)}</dd>
            </div>
          )}
          {asset.releasedAt && (
            <div>
              <dt className="text-subtle">Released</dt>
              <dd className="text-fg-2">{new Date(asset.releasedAt).toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" })}</dd>
            </div>
          )}
          {asset.sha256 && (
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-subtle">SHA-256</dt>
              <dd className="break-all font-mono text-fg-2">{asset.sha256}</dd>
            </div>
          )}
        </dl>
      )}
      {asset.note && <p className="mt-3 text-xs text-muted">{asset.note}</p>}
    </li>
  );
}

export default function DownloadCenter() {
  const [visitor, setVisitor] = useState<Visitor>("unknown");
  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    let hint = nav.userAgentData?.platform ?? navigator.platform ?? "";
    if (/mac/i.test(hint) && navigator.maxTouchPoints > 1) hint = "iPadOS";
    setVisitor(detectVisitor(navigator.userAgent, hint));
  }, []);

  const detected: Platform | null = visitor === "macos" || visitor === "windows" || visitor === "linux" ? visitor : null;
  // Keep the visitor's platform first, but never hide the others.
  const ordered = [...PLATFORMS].sort((a, b) => Number(b.id === detected) - Number(a.id === detected));

  return (
    <div className="space-y-6">
      {visitor === "mobile" && (
        <p role="status" className="rounded-xl border border-line-strong bg-surface p-5 text-sm leading-relaxed text-fg-2">
          Proactive AI is a desktop application. Open this page on your Mac, Windows or Linux computer to download it.
        </p>
      )}
      {ordered.map((platform) => {
        const assets = assetsFor(platform.id);
        const isDetected = platform.id === detected;
        return (
          <section
            key={platform.id}
            id={platform.id}
            aria-labelledby={`${platform.id}-title`}
            className={`rounded-xl border bg-surface p-6 sm:p-8 ${isDetected ? "border-accent-line" : "border-line"}`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <h2 id={`${platform.id}-title`} className="text-xl font-semibold tracking-tight text-fg">
                {platform.name}
              </h2>
              {isDetected && (
                <Pill tone="accent">
                  <Check size={12} className="mr-1" aria-hidden="true" />
                  Your computer
                </Pill>
              )}
            </div>
            <p className="mt-2 text-sm text-muted">{platform.verification}</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {assets.length > 0 ? assets.map((asset) => <AssetRow key={`${asset.architecture}-${asset.format}`} asset={asset} />) : <li className="text-sm text-muted">No installer is planned for this platform yet.</li>}
            </ul>
            <details className="mt-5 group">
              <summary className="cursor-pointer text-sm font-medium text-accent underline-offset-4 hover:underline">How to install on {platform.name}</summary>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
                {platform.installSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </details>
          </section>
        );
      })}
    </div>
  );
}
