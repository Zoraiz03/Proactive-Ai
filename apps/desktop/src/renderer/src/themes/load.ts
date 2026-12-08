// Loads every theme stylesheet and makes sure one is active before anything reads a colour token
// (Monaco themes are generated at import time, and sign-in renders before settings are readable).
import { resolveTheme } from "./index";

import.meta.glob("./*.css", { eager: true });

const root = document.documentElement;
if (!root.dataset.theme) {
  root.dataset.theme = resolveTheme("system", window.matchMedia("(prefers-color-scheme: dark)").matches);
}
