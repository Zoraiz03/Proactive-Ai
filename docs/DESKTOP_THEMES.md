# Desktop themes

## Add a theme

1. Copy `apps/desktop/src/renderer/src/themes/dark.css` (or `light.css`) to `themes/<id>.css`. Change the
   selector to your id and edit the values:

   ```css
   :root[data-theme="<id>"],
   [data-theme-scope="<id>"] {
     color-scheme: dark; /* or light */
     --desktop-background: …;
   }
   ```

2. Add one entry to `themes/index.ts`:

   ```ts
   { id: "<id>", label: "Midnight", kind: "dark", monacoBase: "vs-dark" },
   ```

Nothing else is needed. The Settings card, saved-setting validation, Monaco theme and terminal colours all
come from the registry and the tokens.

Then run `node --test src/renderer/src/themes/themes.test.ts` in `apps/desktop`. It fails if the theme misses
a token that `dark.css` has, or if text, status, accent or syntax colours are below 4.5:1 (3:1 for the focus
ring).

## Rules

- Write colours as `#rrggbb`, or `rgb(r g b / a%)` for transparency. Monaco cannot read `rgba(r, g, b, a)`.
- `--desktop-accent` is a fill and `--desktop-accent-text` goes on it. Use `--desktop-accent-ink` when the
  accent colours text: amber is unreadable on white.
- The window colour shown before the page loads is `DESKTOP_WINDOW_BACKGROUND` in
  `src/shared/desktop-theme.ts`. It is the dark window colour for every theme.
- Sign-in follows the operating system's light or dark preference, because saved settings are only readable
  after signing in.

## Where styles live

- `theme.css`: fonts (bundled Inter and JetBrains Mono), spacing and shape tokens.
- `themes/`: colour tokens only.
- `styles.css`: components. The current design is the section headed "Design system" near the end; older
  layout rules above it still apply underneath.
