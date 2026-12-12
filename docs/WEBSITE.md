# Website

The website presents Proactive AI as a **desktop** product: home page, download centre, privacy information, an installation guide, and account sign-up and sign-in. It does not contain an editor. The same Next.js project also serves the backend routes the desktop app uses (`/api/*`), which this redesign did not touch.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build && npm start   # production build (uses .next-build)
npm run lint
npm test             # includes scripts/website.test.ts
```

`.env.local` is required for the account pages and the API (Supabase URL and keys). The marketing pages themselves make no Supabase or AI requests.

Optional: set `NEXT_PUBLIC_SITE_URL` (for example `https://your-domain.example`) in the deployed environment. It is used for the sitemap, `robots.txt` and Open Graph URLs. Until it is set, the sitemap is empty rather than listing localhost links.

## Pages

| Route | Purpose |
| --- | --- |
| `/` | Product page |
| `/download` | Download centre with platform detection, driven by `src/config/downloads.ts` |
| `/install` | Installation guide |
| `/privacy` | What stays local, what is sent to AI providers, what the service stores |
| `/signup`, `/login` | Account creation and sign-in. Neither opens a workspace: sign-up shows an "account ready" or "check your email" page, and sign-in goes to `/download?signed_in=1` |
| `/workspace`, `/workspace/*` | Retired. Temporary (307) redirect to `/download?from=workspace` (see `next.config.mjs`) |

## Adding a real installer

No installer has been built or published yet, so every entry in `src/config/downloads.ts` is `coming-soon` and has no URL. When a release exists:

1. Upload the file somewhere that serves it over **https** (for example a GitHub Release).
2. In `DOWNLOADS`, change that entry to:

   ```ts
   {
     platform: "macos", architecture: "arm64", format: "dmg",
     availability: "available",
     url: "https://…/Proactive-AI-0.1.0-arm64.dmg",
     version: "0.1.0",
     sizeBytes: 123456789,          // optional
     releasedAt: "2027-01-31",      // optional
     sha256: "…64 hex characters…", // optional
   }
   ```
3. Add a new object for any other platform or architecture (`windows`/`linux`; `arm64`/`x64`/`universal`; formats `dmg`, `pkg`, `zip`, `exe`, `msi`, `appimage`, `deb`, `rpm`, `tar.gz`).
4. Update `PLATFORMS[...].verification` to say what has really been tested.
5. Run `npm run test:website`. It fails if an available entry has no https URL or version, if a coming-soon entry has a URL, if a hash is malformed, or if an entry is listed twice.

Everything else updates by itself: the download buttons, the "Your computer" highlight, the home-page button (it says "Download for macOS" only when exactly one macOS installer exists, otherwise "View downloads"), and the "No installer is published yet" notice. Architecture is never guessed from the browser; the visitor chooses.

Packaging, signing, notarization and release automation are not part of the website and are not set up.

## Hero walkthrough

The home-page hero shows `src/components/home/ProductLoop.tsx`: an illustrated, looping walkthrough of the desktop app (select, preview, explain, review). It is not a recording and makes no network requests.

- The schedule and the status labels live in `src/lib/product-loop.ts` and are covered by `npm run test:website`. Each entry sets the step counter `t`; everything on screen is derived from `t` and animated with CSS opacity and transform only, inside a fixed 620px window.
- It uses the site's theme tokens, so it follows the light/dark switch.
- It runs only while it is on screen and the tab is visible, and restarts from step 0 when it resumes. Under `prefers-reduced-motion` it shows the final state (step 13) and never loops.
- From 768px up the walkthrough is shown (the explorer column hides below 1024px). Below 768px the real screenshot is shown instead, and panned sideways.
- The rows in it are illustrative. In particular the real Context Preview lists skipped candidates under a collapsed "N omitted" note rather than as a lock row, and its definition row reads "Possible definition". Keep the caption that calls it an illustrated walkthrough.

## The retired browser workspace

The old online editor stored its files only in the visitor's browser (localStorage key `proactive-ai-workspace`). Nothing was ever uploaded. On `/download`, `TransitionNotices` reads that key and, if the person created or changed files, offers a `.zip` and a raw `.json` backup, built in the browser. It never deletes or uploads anything. Untouched sample files (`welcome.md`, `fibonacci.py`) are not offered.

## Design

Colours and type come from the desktop app's dark theme (`apps/desktop/src/renderer/src/themes/dark.css`): tokens are in `src/app/globals.css` and wired into `tailwind.config.ts`. Fonts (Inter, JetBrains Mono) are the same files the desktop app bundles, served locally by `next/font/local`; the site makes no third-party requests.

Screenshots in `public/screenshots/` are real captures of the desktop app on a sample project (`shop-cart`) with a local stand-in backend, so the AI responses in them are examples. They contain no real account, key, path or project.

## Keeping claims honest

Copy lives in `src/content/*` and the page files. Before adding a claim, check it against the desktop source. Things deliberately not claimed: Windows or Linux support, offline use, pricing, a debugger, Maven/Gradle/JUnit, or that AI runs locally.
