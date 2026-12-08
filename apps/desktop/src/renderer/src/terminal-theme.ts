// Terminal colours come from the active theme's tokens and are re-applied when the theme changes.
import type { ITheme, Terminal } from "@xterm/xterm";
import { themeColor } from "./theme";

const color = (token: string) => themeColor(`--desktop-${token}`);

export function terminalTheme(): ITheme {
  return {
    background: color("terminal"),
    foreground: color("terminal-text"),
    cursor: color("accent"),
    selectionBackground: color("selection"),
    black: color("ansi-black"),
    brightBlack: color("ansi-bright-black"),
    red: color("ansi-red"),
    green: color("ansi-green"),
    yellow: color("ansi-yellow"),
    blue: color("ansi-blue"),
    magenta: color("ansi-magenta"),
    cyan: color("ansi-cyan"),
    white: color("ansi-white"),
  };
}

export function followTerminalTheme(terminal: Terminal): () => void {
  // xterm measures its cell size from the font; assign it again once the bundled font has loaded.
  void document.fonts.load('12px "JetBrains Mono"').then(() => {
    const family = terminal.options.fontFamily;
    terminal.options.fontFamily = "monospace";
    terminal.options.fontFamily = family;
  }).catch(() => {});
  const observer = new MutationObserver(() => { terminal.options.theme = terminalTheme(); });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
