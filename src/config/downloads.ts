/**
 * Desktop installers offered on /download. This file is the single place to edit when a release exists.
 *
 * No installers have been built or published yet, so every entry below is "coming-soon" and has no URL.
 * To publish one, change its `availability` to "available" and fill in `url`, `version`, and (when known)
 * `sizeBytes`, `releasedAt` and `sha256`. The download page, hero button and platform detection update
 * automatically. See docs/WEBSITE.md.
 *
 * Imports in this file must stay relative and dependency-free: scripts/website.test.ts runs it under Node.
 */

export type Platform = "macos" | "windows" | "linux";
export type Architecture = "arm64" | "x64" | "universal";
export type InstallerFormat = "dmg" | "pkg" | "zip" | "exe" | "msi" | "appimage" | "deb" | "rpm" | "tar.gz";

export interface DownloadAsset {
  platform: Platform;
  architecture: Architecture;
  format: InstallerFormat;
  /** Only "available" entries with an https `url` are shown as downloads. */
  availability: "available" | "coming-soon";
  /** Absolute https URL of the real installer. Never point this at source code or a placeholder. */
  url?: string;
  /** Application version, for example "0.1.0". Required when available. */
  version?: string;
  sizeBytes?: number;
  /** ISO date, for example "2027-01-31". */
  releasedAt?: string;
  /** Lower-case hex SHA-256 of the file, shown so people can verify it. */
  sha256?: string;
  /** Short note shown under the asset, for example "Requires macOS 13 or newer" once verified. */
  note?: string;
}

export interface PlatformInfo {
  id: Platform;
  name: string;
  /** What has actually been verified for this platform. Do not claim more than testing supports. */
  verification: string;
  installSteps: readonly string[];
}

export const PLATFORMS: readonly PlatformInfo[] = [
  {
    id: "macos",
    name: "macOS",
    verification: "Developed and tested on macOS with Apple silicon (development builds).",
    installSteps: [
      "Download the .dmg file and open it.",
      "Drag Proactive AI into your Applications folder.",
      "Open Proactive AI from Applications and sign in with your account.",
    ],
  },
  {
    id: "windows",
    name: "Windows",
    verification: "Not tested yet. A Windows build is planned.",
    installSteps: [
      "Download the installer (.exe) and run it.",
      "Follow the installer, then open Proactive AI from the Start menu.",
      "Sign in with your account.",
    ],
  },
  {
    id: "linux",
    name: "Linux",
    verification: "Not tested yet. A Linux build is planned.",
    installSteps: [
      "Download the package for your distribution.",
      "Install it with your package manager, or make an AppImage executable and run it.",
      "Sign in with your account.",
    ],
  },
];

export const DOWNLOADS: readonly DownloadAsset[] = [
  { platform: "macos", architecture: "arm64", format: "dmg", availability: "coming-soon" },
  { platform: "macos", architecture: "x64", format: "dmg", availability: "coming-soon" },
  { platform: "windows", architecture: "x64", format: "exe", availability: "coming-soon" },
  { platform: "linux", architecture: "x64", format: "appimage", availability: "coming-soon" },
];

export const ARCHITECTURE_LABEL: Record<Architecture, string> = {
  arm64: "Apple silicon / ARM64",
  x64: "Intel / x64",
  universal: "Universal",
};
export const MACOS_ARCHITECTURE_LABEL: Record<Architecture, string> = {
  arm64: "Apple silicon",
  x64: "Intel",
  universal: "Universal",
};
export const FORMAT_LABEL: Record<InstallerFormat, string> = {
  dmg: ".dmg disk image",
  pkg: ".pkg installer",
  zip: ".zip archive",
  exe: ".exe installer",
  msi: ".msi installer",
  appimage: "AppImage",
  deb: ".deb package",
  rpm: ".rpm package",
  "tar.gz": ".tar.gz archive",
};

/** True only for a complete entry that points at a real https file. */
export function isDownloadable(asset: DownloadAsset): boolean {
  if (asset.availability !== "available") return false;
  if (!asset.url || !asset.version) return false;
  try {
    return new URL(asset.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function assetsFor(platform: Platform, assets: readonly DownloadAsset[] = DOWNLOADS): DownloadAsset[] {
  return assets.filter((asset) => asset.platform === platform);
}

export function availableAssetsFor(platform: Platform, assets: readonly DownloadAsset[] = DOWNLOADS): DownloadAsset[] {
  return assetsFor(platform, assets).filter(isDownloadable);
}

export function anyDownloadAvailable(assets: readonly DownloadAsset[] = DOWNLOADS): boolean {
  return assets.some(isDownloadable);
}

/** Problems in the configuration, or an empty list. Checked by the test suite and by `npm run build` consumers. */
export function configurationProblems(assets: readonly DownloadAsset[] = DOWNLOADS): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const asset of assets) {
    const key = `${asset.platform}/${asset.architecture}/${asset.format}`;
    if (seen.has(key)) problems.push(`${key}: listed twice`);
    seen.add(key);
    if (asset.availability === "available") {
      if (!asset.url) problems.push(`${key}: available but has no url`);
      else if (!isDownloadable(asset)) problems.push(`${key}: url must be https and a version is required`);
      if (asset.sha256 !== undefined && !/^[a-f0-9]{64}$/.test(asset.sha256)) problems.push(`${key}: sha256 must be 64 lower-case hex characters`);
      if (asset.releasedAt !== undefined && Number.isNaN(Date.parse(asset.releasedAt))) problems.push(`${key}: releasedAt is not a date`);
    } else if (asset.url) {
      problems.push(`${key}: has a url but is marked coming-soon`);
    }
  }
  return problems;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 100 * 1024 * 1024 ? 1 : 0)} MB`;
}
