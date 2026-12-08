// The theme registry. To add a theme: write themes/<id>.css and add one entry here.
// This file is plain data so the main process can validate saved settings against it.

export interface DesktopTheme {
  id: string;
  label: string;
  kind: "dark" | "light";
  monacoBase: "vs" | "vs-dark";
}

export const THEMES = [
  { id: "dark", label: "Dark", kind: "dark", monacoBase: "vs-dark" },
  { id: "light", label: "Light", kind: "light", monacoBase: "vs" },
] as const satisfies readonly DesktopTheme[];

export type ThemeId = (typeof THEMES)[number]["id"];

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

export const monacoThemeName = (id: string) => `proactive-${id}`;

/** "system" (and anything unknown) follows the operating system. */
export function resolveTheme(preference: string, prefersDark: boolean): ThemeId {
  return isThemeId(preference) ? preference : prefersDark ? "dark" : "light";
}
