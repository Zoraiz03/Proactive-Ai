# Proactive·AI

> Focused AI help, when you ask for it.

Proactive AI is an AI-powered **desktop IDE** (Electron, in `apps/desktop`). This Next.js project has two jobs: it is the product website (home, download, privacy, installation guide, account sign-up) and it is the backend the desktop app talks to (`/api/*`). There is no online editor; the former browser workspace was retired and `/workspace` redirects to the download page. See [docs/WEBSITE.md](docs/WEBSITE.md).

Final Year Project, COMSATS University Islamabad, Abbottabad Campus.

## Build phases

These phases are the project's history. Phase 1 describes the original browser workspace, which has since been retired in favour of the desktop app.

- [x] **Phase 1 — Workspace shell**: landing page, file tree, Monaco code editor, TipTap document editor, localStorage auto-save
- [x] **Auth + suggestion engine**: sign-in/sign-up, manual Ask Observer requests, selection-aware context, model dropdown (Gemini/DeepSeek/ChatGPT/Claude + offline demo), accept/dismiss, encrypted API-key storage
- [x] **Supabase migration**: Postgres + Supabase Auth + Row Level Security; the API now lives in Next.js Route Handlers (no separate server)
- [ ] **Phase 3b — Files in Postgres** (currently localStorage) + preferences UI
- [ ] **Phase 4 — Session history + usage limits**
- [ ] **Phase 5 — Chrome extension (live web context)**
- [ ] **Phase 6 — Admin dashboard + deploy**

## Getting started

Two processes: local Supabase (Docker) and the Next.js app.

```bash
# 1. Start Supabase locally (Docker). Applies migrations automatically.
npx supabase start

# 2. Put the printed keys into .env.local (see .env.local.example), then:
npm install && npm run dev        # http://localhost:3000
```

`npx supabase status` reprints the local URL / anon key / service-role key at any
time. `npx supabase stop` shuts the stack down; `npx supabase db reset` replays
migrations from scratch.

### Going to a hosted Supabase project

Create a project at supabase.com, run the SQL in `supabase/migrations/` against it
(or `supabase db push`), and replace the three `NEXT_PUBLIC_SUPABASE_URL` /
`_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` values in `.env.local` with your
project's. No code changes needed.

For an existing project, apply outstanding migrations with:

```bash
npx supabase db push
```

Suggestion and outcome history remain protected by ownership RLS. The latest
migration retires automatic-trigger preferences without deleting suggestion
history; no dashboard policy or key changes are required.

## Stack

**Website + backend:** Next.js 14 (App Router, Route Handlers) · React 18 · TypeScript · Tailwind CSS · lucide-react. The code editor (Monaco) lives only in the desktop app.
**Data + auth:** Supabase — Postgres, Supabase Auth, Row Level Security · Zod validation · AES-256-GCM for API keys at rest

### Security model

- **Auth:** Supabase Auth (website sessions in cookies, refreshed by `src/middleware.ts` for `/api/*`, `/login` and `/signup`; the desktop app signs in directly with Supabase and calls the API with a bearer token).
- **Row Level Security:** every table has RLS on; `profiles` and `files` use `auth.uid() = user_id` policies so users only ever see their own rows.
- **API keys:** the `api_keys` table has **no** client policy — the browser cannot read it at all. Only server Route Handlers, using the service-role key, decrypt keys to call AI providers. Keys are stored AES-256-GCM encrypted.

### API endpoints (Next.js Route Handlers)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/keys` | Which AI providers have a saved key (never the key itself) |
| PUT | `/api/keys/[provider]` | Save/replace an encrypted API key (gemini, openai, deepseek, anthropic) |
| DELETE | `/api/keys/[provider]` | Remove a key |
| POST | `/api/suggest` | Generate and persist an explicitly requested, context-aware suggestion |
| POST | `/api/suggestions/[id]/outcome` | Record accepted/dismissed outcomes |

Auth (signup/login/logout/session) is handled directly by the Supabase client in
`src/lib/auth.ts` — no custom endpoints needed. The server-wide fallback AI keys
live in `.env.local`; a user's own saved key always takes priority.

Run the focused manual-request checks with `npm test`. The harness does not
require a browser.

## Structure

```
src/
  middleware.ts          # Refreshes the Supabase auth session for /api, /login, /signup
  config/                # site.ts (navigation), downloads.ts (installer list)
  content/               # FAQ and feature copy
  app/
    layout.tsx           # Fonts (Inter, JetBrains Mono), metadata
    (site)/              # Marketing pages: /, /download, /privacy, /install
    (auth)/              # /login and /signup
    sitemap.ts, robots.ts, opengraph-image.tsx, icon.svg
    api/                 # Backend for the desktop app (unchanged)
      suggest/route.ts   # Suggestion endpoint
      suggestions/[id]/  # Outcome persistence
      keys/[provider]/   # Encrypted API-key save/delete
  components/
    home/, site/         # Website sections and shared UI
    Logo.tsx, AuthField.tsx
  lib/
    supabase/            # client.ts (browser), server.ts (SSR), service.ts (service-role)
    auth.ts              # Supabase Auth wrapper (website sign-up / sign-in)
    server/              # AI providers and encryption (SERVER-ONLY)
    manual-suggestion.ts # Request-context helpers shared with the server
    platform.ts, zip.ts, legacy-workspace.ts   # Website helpers
public/screenshots/      # Real screenshots of the desktop app
supabase/
  migrations/            # Schema, RLS policies, grants, signup trigger
apps/desktop/            # The Electron IDE
```
