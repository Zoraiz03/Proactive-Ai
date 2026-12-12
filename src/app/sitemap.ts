import type { MetadataRoute } from "next";
import { SITE } from "@/config/site";

// Absolute URLs need a real origin. Until NEXT_PUBLIC_SITE_URL is set, publish an empty sitemap rather than localhost links.
const PATHS = ["/", "/download", "/install", "/privacy"];

export default function sitemap(): MetadataRoute.Sitemap {
  if (!SITE.hasConfiguredUrl) return [];
  return PATHS.map((path) => ({ url: new URL(path, SITE.url).toString(), changeFrequency: "monthly", priority: path === "/" ? 1 : 0.6 }));
}
