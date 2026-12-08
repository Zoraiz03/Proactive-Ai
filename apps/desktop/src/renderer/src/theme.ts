import { monacoThemeColor } from "./theme-color";

export function themeColor(token: string, element: Element = document.documentElement): string {
  const value = getComputedStyle(element).getPropertyValue(token).trim();
  if (!value) throw new Error(`Missing desktop theme token: ${token}`);
  return monacoThemeColor(value);
}
