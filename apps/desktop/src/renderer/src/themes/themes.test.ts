// Every registered theme must define the whole token set and keep its text readable.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { THEMES, isThemeId, monacoThemeName, resolveTheme } from "./index.ts";

const tokensOf = (id: string) => {
  const css = readFileSync(join(import.meta.dirname, `${id}.css`), "utf8");
  assert.match(css, new RegExp(`:root\\[data-theme="${id}"\\],\\s*\\[data-theme-scope="${id}"\\]`), `${id}.css must use the theme selectors`);
  return new Map([...css.matchAll(/(--desktop-[a-z0-9-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
};

type Rgb = [number, number, number];
function parse(value: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return { rgb: [0, 2, 4].map((i) => Number.parseInt(hex[1].slice(i, i + 2), 16)) as Rgb, alpha: 1 };
  const rgb = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)%\)$/.exec(value);
  assert.ok(rgb, `unsupported colour ${value}; use #rrggbb or rgb(r g b / a%)`);
  return { rgb: [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])], alpha: Number(rgb[4]) / 100 };
}
const over = (top: string, bottom: string): Rgb => {
  const a = parse(top), b = parse(bottom);
  return a.rgb.map((channel, i) => channel * a.alpha + b.rgb[i] * (1 - a.alpha)) as Rgb;
};
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((channel) => { const c = channel / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const SURFACES = ["background", "surface", "canvas", "card", "input"];

test("the registry and the stylesheets agree", () => {
  const files = readdirSync(import.meta.dirname).filter((name) => name.endsWith(".css")).map((name) => name.slice(0, -4));
  assert.deepEqual(files.sort(), THEMES.map((theme) => theme.id).sort());
  const reference = [...tokensOf("dark").keys()].sort();
  for (const theme of THEMES) assert.deepEqual([...tokensOf(theme.id).keys()].sort(), reference, `${theme.id} token set`);
});

test("text stays readable in every theme", () => {
  for (const theme of THEMES) {
    const token = (name: string) => tokensOf(theme.id).get(`--desktop-${name}`)!;
    const check = (fg: string, bg: Rgb, minimum: number, what: string) => {
      const ratio = contrast(parse(token(fg)).rgb, bg);
      assert.ok(ratio >= minimum, `${theme.id}: ${fg} on ${what} is ${ratio.toFixed(2)}:1, needs ${minimum}:1`);
    };
    for (const surface of SURFACES) {
      const bg = parse(token(surface)).rgb;
      for (const fg of ["text", "text-secondary", "text-muted", "text-subtle", "accent-ink", "success-text", "error-text", "info-text"]) check(fg, bg, 4.5, surface);
      check("focus", bg, 3, surface);
    }
    for (const fg of ["text", "text-secondary", "text-muted"]) {
      for (const surface of ["raised", "selected-row"]) check(fg, parse(token(surface)).rgb, 4.5, surface);
    }
    check("accent-text", parse(token("accent")).rgb, 4.5, "accent");
    for (const status of ["success", "error", "info"]) check(`${status}-text`, over(token(`${status}-soft`), token("surface")), 4.5, `${status} pill`);
    for (const name of ["keyword", "string", "function", "number", "property", "type"]) check(`syntax-${name}`, parse(token("canvas")).rgb, 4.5, "editor");
  }
});

test("preferences resolve to a registered theme", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("removed-theme", true), "dark");
  assert.ok(isThemeId("dark") && !isThemeId("system"));
  assert.equal(monacoThemeName("light"), "proactive-light");
});
