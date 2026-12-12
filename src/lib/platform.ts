import type { Platform } from "../config/downloads";

/**
 * Best-effort operating-system detection for highlighting a download. It never decides what someone may
 * download: every platform stays visible. CPU architecture cannot be detected reliably in a browser, so it is
 * deliberately not guessed here.
 */
export type Visitor = Platform | "mobile" | "unknown";

export function detectVisitor(userAgent: string, platformHint = ""): Visitor {
  const ua = userAgent.toLowerCase();
  const hint = platformHint.toLowerCase();
  if (/android|iphone|ipad|ipod/.test(ua)) return "mobile";
  // iPadOS 13+ reports itself as a Mac with a touch screen; the caller passes maxTouchPoints through the hint.
  if (hint === "ipados") return "mobile";
  if (/windows/.test(hint) || /windows/.test(ua)) return "windows";
  if (/mac/.test(hint) || /macintosh|mac os x/.test(ua)) return "macos";
  if (/linux|cros|x11/.test(hint) || /linux|x11/.test(ua)) return "linux";
  return "unknown";
}
