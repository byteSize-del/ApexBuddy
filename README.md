# ApexBuddy

**Your YouTube chat controls your soundboard — right inside OBS Studio.**

ApexBuddy is a zero-server, zero-install soundboard for YouTube streamers. Sign in with Google, auto-link your YouTube channel, turn MP3s (or direct audio URLs) into chat-triggered pads like `!airhorn`, and drop **one transparent Browser Source** into OBS. Viewers type commands in your live chat, and the sounds play straight into your stream through Supabase Realtime.

Built with **Next.js 15 (App Router) + TypeScript + Tailwind CSS v4 + Supabase** — designed to run entirely on free tiers: Vercel Hobby + Supabase Free + a browser tab.

---

## Highlights

- **Google sign-in with `youtube.force-ssl`** — auto-links channel name, avatar and subscriber count, reads live chat, and posts optional plain-text bot replies/timers when enabled.
- **Auto-detect your livestream** — the open dashboard tab polls `liveBroadcasts.list(broadcastStatus=active, mine=true)` every 15s until it finds your live chat, then polls `liveChatMessages.list` respecting YouTube's `pollingIntervalMillis`.
- **Manual video override** — auto-detect can't see your stream? Paste any YouTube live URL or 11-character video ID; ApexBuddy resolves its `activeLiveChatId` through `videos.list`.
- **Tactile soundboard deck** — hardware-style pads with press animation, amber glow, category filters, quick volume faders, live cooldown rings and a scrolling trigger feed.
- **Command Manager** — trigger, label, category, volume, redeem point cost, per-viewer cooldown and per-pad sound cooldown, enable/pause; upload audio to your private Supabase Storage folder (5 MB max) or paste a direct URL. Preview before saving.
- **One transparent OBS Browser Source** — `/overlay?key=<overlay_key>`. No scrollbars, transparent from first paint, preloaded audio, Obsidian & Volt-Amber toasts with the trigger and viewer name, auto-reconnect.
- **Abuse controls** — four stacked chat cooldowns (per-pad sound cooldown, per-pad per-viewer cooldown, board-wide per-viewer cooldown and global chat cooldown), master mute, master volume, and a crimson **STOP ALL** kill switch.
- **Viewer loyalty points** — chatters earn points automatically per message (rate-limited per viewer, with a starting balance for new viewers). Give any pad a **point cost** (0 = free) and a **viewer cooldown**; points are deducted only when the sound actually plays, and short viewers get a clear "needs points" notice on the overlay + feed. Manage balances, top up/deduct manually and track a leaderboard on **Viewer Points**, with an optional top-N leaderboard widget on the OBS overlay.
- **Activity log** — every played, cooldown-blocked or insufficient-points trigger with viewer, source and timestamp; searchable, filterable, paginated, clearable.
- **Private by design** — Row Level Security on every table, per-user storage folder policy, sanitized overlay RPC, secret overlay key you can rotate instantly.

---

## How it works

```
┌──────────────────────────── Browser (dashboard tab, kept open) ─────────────┐
│  Next.js dashboard (Vercel)                                                  │
│                                                                              │
│  1. Google OAuth (via Supabase Auth) ─► HttpOnly YouTube token cookie        │
│  2. Polls YouTube via /api/youtube relay (allowlist + rate limit + breaker)  │
│     and reads live chat, parsing "!trigger"                                  │
│  3. Awards viewer points (rate-limited) · enforces 4 cooldown layers + cost  │
│  4. Logs to public.trigger_logs · charges points only when a sound plays     │
│  5. Realtime Broadcast  channel: apexbuddy:<overlay_key>                     │
│     events: play_sound · stop_all · test_sound · config_changed ·            │
│             points_denied · points_updated                                   │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │ WebSocket (Supabase Realtime, no server)
┌──────────────────────────────────────▼───────────────────────────────────────┐
│  OBS Studio — Browser Source: https://<your-app>/overlay?key=<overlay_key>   │
│  • Loads sanitized config via RPC get_overlay_config(key)                    │
│  • Top-N loyalty leaderboard via get_overlay_leaderboard(key) (optional)     │
│  • Preloads enabled sounds, plays on "play_sound" at pad vol × master vol    │
│  • Shows transparent Obsidian + amber toast with !trigger + viewer name      │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **No always-on backend.** Next.js on Vercel serves the pages and lightweight server routes (OAuth callback, sign-out, YouTube relay, health probes). YouTube polling and broadcast sending happen in the streamer's open dashboard tab; the relay attaches the HttpOnly YouTube token server-side. Supabase provides Auth, Postgres, Storage and Realtime Broadcast.
- **No OBS plugins or installs.** Just a Browser Source pointed at the overlay URL.
- **The overlay is public-keyed, not account-authenticated.** It never reads your tables. It calls `get_overlay_config(p_key)` which returns only `overlay_key`, `global_volume` and the enabled commands (no email, user id or tokens), and listens on a Realtime channel named after your secret `overlay_key` UUID. Rotate the key at any time to kill an old URL.

---

## Tech stack

| Layer      | Choice                                                                  |
| ---------- | ----------------------------------------------------------------------- |
| Framework  | Next.js 15 (App Router) + React 19 + TypeScript (strict)                |
| Styling    | Tailwind CSS v4, Space Grotesk + JetBrains Mono via `next/font`         |
| Icons      | `lucide-react`                                                          |
| Auth / DB  | Supabase Auth (Google OAuth, PKCE), Postgres with RLS, Storage, Realtime |
| Hosting    | Vercel (or any Next.js host) — free tier friendly                       |
| Design     | "Obsidian & Volt-Amber Studio": `#0B0C0E` bg, `#FFB000` volt, `#00E5A0` mint, `#FF4D5E` crimson |

---

## Project structure

```
Apex-Buddy/
├─ .env.local.example              # Public env vars (Supabase + optional contact email) — copy to .env.local
├─ .gitattributes                  # Line-ending rules for scripts and source files
├─ .gitignore                      # Excludes build caches, secrets, .vercel/, .amplify/, backups/
├─ .github/workflows/
│  ├─ ci.yml                       # Typecheck + unit tests + production build + Playwright E2E (Chromium)
│  ├─ backup.yml                   # Daily encrypted pg_dump artifact + optional throwaway restore test
│  └─ deploy.yml                   # Vercel production deploy → health/ready gate → auto-rollback
├─ LICENSE                         # Repository license
├─ amplify.jsonc                   # AWS Amplify Gen 3 hosting configuration
├─ next.config.ts
├─ package.json
├─ postcss.config.mjs
├─ tsconfig.json
├─ playwright.config.ts            # E2E + responsive/CLS checks (system Edge locally, Chromium in CI)
├─ vitest.config.mts               # Unit / integration tests
├─ public/
│  ├─ google819d7a32bfea1003.html  # Google Search Console verification file
│  └─ google883f88c376cb52d4.html  # Second Google Search Console verification file
├─ scripts/
│  ├─ load-check.mjs               # Dependency-free P95 latency + error budget check (health/ready/relay)
│  ├─ wait-for-health.mjs          # Polls /api/health + /api/ready after a deploy
│  ├─ backup-db.sh                 # Encrypted public-schema backup (Docker pg_dump or local pg_dump)
│  ├─ restore-db.sh                # Decrypts + restores into an empty public schema (same-project recovery)
│  ├─ test-backup-restore.sh       # Restores a backup into a throwaway Postgres (used by backup.yml)
│  ├─ pg-env.mjs                   # Connection URI → libpq env vars (keeps password out of argv)
│  └─ verify-sql-permissions.sql   # Read-only SQL Editor audit: RLS, grants, functions, policies
├─ tests/
│  ├─ unit/                        # Vitest: security headers, relay, cookies, points, cooldowns, health, logger, avatar, realtime-connection, 0004
│  └─ e2e/                         # Playwright: mock Supabase, dashboard flows, responsive/CLS, API guard rails
├─ supabase/
│  └─ migrations/
│     ├─ 0001_init.sql             # Tables, indexes, trigger, RLS, RPCs, Storage bucket (idempotent)
│     ├─ 0002_points.sql           # Viewer loyalty points: columns, viewer_points, RPCs, leaderboard (idempotent)
│     ├─ 0003_cooldowns.sql        # Per-viewer cooldowns: commands.user_cooldown_sec + profiles.viewer_cooldown_sec (idempotent)
│     ├─ 0004_production_hardening.sql  # Relay rate limits, points stats RPC, log indexes, private Realtime policies (idempotent)
│     ├─ 0005_chat_bot.sql         # Bot settings, reply_template, chat_commands, chat_timers, SECURITY INVOKER RPCs (idempotent)
│     ├─ 0006_public_commands.sql  # profiles.public_slug + trigger + sanitized get_public_commands() RPC (idempotent)
│     └─ 0007_sitemap_slugs.sql    # Sanitized get_public_channel_slugs() RPC for /sitemap.xml (idempotent)
└─ src/
   ├─ middleware.ts                # Refreshes session; guards /dashboard/*
   ├─ app/
   │  ├─ layout.tsx                # Fonts + metadata; html/body stay transparent for OBS
   │  ├─ globals.css               # Design tokens, faders, tactile pads, animations
   │  ├─ icon.svg, favicon.ico     # App icon (matches LogoMark); multi-size ICO served at /favicon.ico
   │  ├─ page.tsx                  # Landing page ("Continue with Google", legal footer, storage notice)
   │  ├─ terms/page.tsx            # Terms of Service
   │  ├─ privacy/page.tsx          # Privacy Policy (Google Limited Use + YouTube API disclosures)
   │  ├─ cookies/page.tsx          # Cookie Policy (exact cookies + browser-storage keys)
   │  ├─ acceptable-use/page.tsx   # Acceptable Use Policy
   │  ├─ commands/[channel]/page.tsx  # Public per-streamer command library (!commands link, ISR 30s)
   │  ├─ robots.ts                 # /robots.txt (allows public pages/libraries, disallows dashboard/overlay/api)
   │  ├─ sitemap.ts                # /sitemap.xml (static public pages + dynamic streamer command libraries)
   │  ├─ not-found.tsx
   │  ├─ auth/callback/route.ts    # PKCE exchange + HttpOnly YouTube token cookie
   │  ├─ auth/signout/route.ts     # POST: revokes Supabase session, clears auth + YouTube cookies
   │  ├─ api/health/route.ts       # Liveness probe (no dependencies)
   │  ├─ api/ready/route.ts        # Readiness probe (env + Supabase reachability)
   │  ├─ api/youtube/[...path]/route.ts  # Allowlisted YouTube Data API GET relay (auth + rate limit + breaker)
   │  ├─ api/youtube/chat/send/route.ts  # POST liveChatMessages.insert relay for plain-text bot replies (20 req/min)
   │  ├─ api/youtube/session/route.ts    # GET status / DELETE clears the YouTube token cookies
   │  ├─ overlay/page.tsx          # /overlay?key=… (transparent OBS Browser Source)
   │  └─ dashboard/
   │     ├─ layout.tsx             # DashboardProvider + shell (reads the sidebar preference cookie server-side)
   │     ├─ loading.tsx            # Lightweight route loading boundary (enables dynamic prefetching)
   │     ├─ template.tsx           # CSS-only opacity fade-in on route change (disabled with reduced motion)
   │     ├─ page.tsx               # Overview / Live Deck (listener + soundboard)
   │     ├─ commands/page.tsx      # Command Manager (CRUD + upload/URL modal, redeem cost, cooldown & viewer cooldown)
   │     ├─ bot/page.tsx           # Chat Bot: redemption templates, text commands, timed messages, starter presets
   │     ├─ points/page.tsx        # Viewer Points: stats, top viewers, balances, manual adjust (server-paginated)
   │     ├─ overlay/page.tsx       # OBS Overlay Setup (URL, key rotation, test, checklist)
   │     ├─ logs/page.tsx          # Searchable Activity Log
   │     └─ settings/page.tsx      # Account, channel, mixer defaults, global + viewer cooldowns, points, overlay key
   ├─ components/
   │  ├─ auth/                     # Google icon, LoginButton
   │  ├─ brand/Logo.tsx            # LogoMark / Wordmark / Logo
   │  ├─ legal/                    # LegalShell (header/TOC/footer), ConsentNotice, StorageNotice
   │  ├─ landing/DeckPreview.tsx   # Animated hero deck preview
   │  ├─ dashboard/
   │  │  ├─ DashboardProvider.tsx  # Auth load, token status, Realtime, playback engine, CRUD, logs
   │  │  ├─ DashboardShell.tsx     # Persistent chrome + boot skeleton, fatal state, sidebar hide/show + preference
   │  │  ├─ Sidebar.tsx, TopBar.tsx, MobileNav.tsx
   │  │  ├─ AutoListenBar.tsx      # Compact auto-listen toggle + inline manual URL override
   │  │  ├─ SoundboardDeck.tsx, PadButton.tsx
   │  │  ├─ CommandModal.tsx       # Create/edit command, upload or URL, preview (lazy-loaded)
   │  │  └─ AdjustPointsModal.tsx  # Manual viewer points add/deduct modal (lazy-loaded)
   │  ├─ overlay/OverlayExperience.tsx  # Overlay logic: config, preload, toasts, reconnect
   │  └─ ui/                       # ChannelAvatar, Fader, Modal, ConfirmDialog, CopyButton, Toggle
   ├─ hooks/
   │  ├─ useYouTubeListener.ts     # Auto-detect / manual resolve / chat polling state machine
   │  └─ useOverlayUrl.ts
   └─ lib/
      ├─ audio.ts                  # effectiveVolume(), SoundBoardPlayer, synthesized test chime
      ├─ auth.ts                   # signInWithGoogle() (scopes + PKCE), signOut() via /auth/signout
      ├─ avatar.ts                 # Avatar URL normalization, metadata fallback, initials helper
      ├─ chat-bot.ts               # Plain-text bot defaults, templates, timer rule engine & send endpoint wrapper
      ├─ constants.ts              # Bucket name, scope, cookie + limit constants
      ├─ cooldowns.ts              # Pure 4-layer cooldown ledger with reservation + rollback
      ├─ legal.ts                  # Policy registry, contact email, last-updated date, external links
      ├─ points.ts                 # Points defaults/limits, viewer key + formatting helpers
      ├─ public-commands.ts        # Public /commands/[channel] slug & URL helpers
      ├─ realtime.ts               # Channel name + event names
      ├─ realtime-connection.ts    # Resilient Realtime Broadcast channel supervisor
      ├─ search.ts                 # sanitizeSearch() shared by log + points search
      ├─ security-headers.ts       # CSP + security headers used by next.config.ts
      ├─ supabase/client.ts        # Browser client (anon key only, 10s fetch timeout)
      ├─ supabase/cookie-options.ts # Secure/Lax cookie flags per request protocol
      ├─ supabase/env.ts
      ├─ supabase/fetch-timeout.ts # 10s AbortController wrapper for Supabase fetches
      ├─ supabase/server.ts        # Request-scoped server client for route handlers/middleware
      ├─ server/circuit-breaker.ts # In-process YouTube relay circuit breaker
      ├─ server/health.ts          # Readiness checks + payload builders for /api/health + /api/ready
      ├─ server/logger.ts          # Structured JSON logger with redaction + x-request-id correlation
      ├─ server/youtube-relay.ts   # Relay core: auth, rate limit, breaker, upstream forwarding
      ├─ server/youtube-session.ts # HttpOnly YouTube token cookie helpers
      ├─ types.ts
      ├─ utils.ts                  # Trigger parsing, formatting, clipboard, etc.
      ├─ youtube.ts                # Data API v3 helpers via /api/youtube relay + typed errors
      └─ youtube-session.ts        # Client helpers for /api/youtube/session status
```

---

## Requirements

- Node.js 18.18+ (Node 20+ recommended) and npm
- A [Supabase](https://supabase.com) account (free tier is enough)
- A [Google Cloud](https://console.cloud.google.com) account (free)
- OBS Studio (28+ recommended; 30+ ideal) for the overlay
- A [Vercel](https://vercel.com) account (free Hobby tier) for deployment — optional for local testing

---

## Setup

### 1. Create the Supabase project and run the migration

1. Create a new project at [database.new](https://database.new). Wait for it to finish provisioning.
2. Open **SQL Editor → New query**, paste the entire contents of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql), and click **Run**.
   - It creates `profiles`, `commands`, `trigger_logs`, the new-user trigger, RLS policies, the `increment_command_play()` and `get_overlay_config()` RPCs, and the public `sounds` Storage bucket with per-user folder policies.
   - The script is idempotent — safe to re-run.
3. In the same **SQL Editor**, run [`supabase/migrations/0002_points.sql`](supabase/migrations/0002_points.sql) (after `0001_init.sql`). It adds the viewer points system: `viewer_points`, `commands.point_cost`, points/leaderboard columns on `profiles`, the `insufficient_points` log status, and the points RPCs. It is also idempotent.
4. In the same **SQL Editor**, run [`supabase/migrations/0003_cooldowns.sql`](supabase/migrations/0003_cooldowns.sql) (after `0002_points.sql`). It adds the per-viewer cooldown columns: `commands.user_cooldown_sec` (`0–3600s`, same viewer + same sound) and `profiles.viewer_cooldown_sec` (`0–300s`, same viewer across all sounds). It is idempotent and existing rows default to `0` (off).
5. In the same **SQL Editor**, run [`supabase/migrations/0004_production_hardening.sql`](supabase/migrations/0004_production_hardening.sql) (after `0003_cooldowns.sql`). It adds the relay rate-limit table + `check_rate_limit()` RPC, `viewer_points_stats()`, Activity Log indexes, and the **Realtime Authorization** policies for private overlay channels. It is idempotent.
   - **Deploy order matters:** run this migration **before** deploying the app version that subscribes with `private: true`. Private channel joins are rejected until the policies exist.
   - In **Realtime → Settings**, turn **OFF** “Allow public access” (Supabase recommends this when using Realtime Authorization).
6. In the same **SQL Editor**, run [`scripts/verify-sql-permissions.sql`](scripts/verify-sql-permissions.sql). It is read-only and should list **PASS** on every check (tables + RLS, table/function grants, pinned `search_path`, Storage policies, Realtime policies). Fix any `FAIL` by re-running the relevant migration before continuing.
7. In **Project Settings → Data API**, copy your **Project URL**.
8. In **Project Settings → API Keys**, copy the **anon / publishable** key. (Never use the `service_role` key in this app — it is not needed anywhere.)

### 2. Create Google OAuth credentials

1. In [Google Cloud Console](https://console.cloud.google.com), create (or pick) a project.
2. **APIs & Services → Library** → search for **YouTube Data API v3** → **Enable**.
3. **APIs & Services → OAuth consent screen**:
   - User type: **External** (for personal Gmail accounts) → Create.
   - Fill in app name (e.g. `ApexBuddy`), user support email and developer contact email. App logo/domains are optional.
   - **App domain** (needed before you publish / submit for verification): set these to your deployed site (deploy first — see [Deploying to Vercel](#deploying-to-vercel-free)):
     - Application home page: `https://<your-domain>`
     - Application privacy policy link: `https://<your-domain>/privacy`
     - Application Terms of Service link: `https://<your-domain>/terms`
     - Authorized domains: your production domain (e.g. `apexbuddy.vercel.app` or your custom domain). While developing in **Testing** mode you can leave the domain fields for later.
   - **Scopes:** add `https://www.googleapis.com/auth/youtube.force-ssl` (it is requested by the app at sign-in too). You can leave the app in **Testing** publishing status while developing.
   - **Test users:** add every Google account that will sign in (including your own). While the app is unverified and in Testing mode, only these accounts can authorize it (up to 100).
   - **Before publishing:** set a real `NEXT_PUBLIC_CONTACT_EMAIL` (see [Environment variables](#environment-variables)) and re-read the [Legal & consent pages](#legal--consent-pages) checklist — Google checks that your privacy policy link works and explains how you use Google user data.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application** (name it `ApexBuddy (Supabase)`).
   - **Authorized redirect URIs:** add exactly the Supabase callback URL shown in the next step, which has the form
     `https://<your-project-ref>.supabase.co/auth/v1/callback`
   - Save and copy the **Client ID** and **Client secret**.

> The Google client secret goes **only** into the Supabase dashboard. It never touches this codebase, the browser, or your Vercel env vars.

### 3. Configure Supabase Auth

1. **Authentication → Providers → Google**: enable it, paste the Google **Client ID** and **Client secret**, and copy the callback URL Supabase displays (add it to Google's Authorized redirect URIs if you haven't yet). Save.
2. **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:3000` for local development (change to your production URL after deploying).
   - **Redirect URLs:** add both
     - `http://localhost:3000/auth/callback`
     - `https://<your-production-domain>/auth/callback` (e.g. `https://apexbuddy.vercel.app/auth/callback`)
3. Optional check: **Authentication → Providers → Google** should keep the default nonce behaviour — ApexBuddy uses the standard OAuth redirect flow, not One Tap.
4. **Authentication → Rate Limits** (recommended for production): ApexBuddy only uses Google OAuth — it never sends magic links or OTP emails — so tighten the defaults for a single-streamer app. For example: **10–30 sign-ins per 5 minutes per IP**, **60–150 token refreshes per hour per IP**, **30 token verifications per hour per IP**, and keep email sending limits low. These limits live only in Supabase; the app does not call any admin endpoints. See [Security notes](#security-notes) for the per-user application limits (YouTube relay 240 req/min, chat points earn cooldown, four sound cooldowns).

### 4. Run locally

```bash
npm install
cp .env.local.example .env.local
```

Edit `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
# Optional — contact email shown on /terms, /privacy, /cookies, /acceptable-use
NEXT_PUBLIC_CONTACT_EMAIL=support@your-domain.com
```

Then:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Continue with Google**.

> The two Supabase variables are required; `NEXT_PUBLIC_CONTACT_EMAIL` is optional (defaults to a placeholder — change it before deploying). `GOOGLE_CLIENT_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` are intentionally absent from the app — see [`.env.local.example`](.env.local.example) for the explanation.

### 5. Build your deck

1. After signing in you land on **Overview / Live Deck**. Your Google channel (name, avatar, subscriber count) auto-links on first load; the header and sidebar show your channel avatar (falling back to your Google account picture, then initials, until it links or if the image can’t load), plus the channel badge and **Live / Offline** state.
2. Open **Commands → New Command**. Give it a trigger like `!airhorn`, a pad label, category, volume, a **point cost to redeem** (`0` = free), a **viewer cooldown** (same viewer, this sound) and a **sound cooldown** (everyone, this sound). Choose **Upload file** (stored at `<your-user-id>/<unique>-<filename>` in the `sounds` bucket, 5 MB max) or **Direct URL** (a public link to an `.mp3`/`.wav`/etc.), preview it, and save. The modal also shows your current board-wide cooldowns so you can see how each pad stacks with them.
3. Optionally open **Settings → Playback & chat rules** to set the **global chat cooldown** (everyone, any two sounds) and the **per-viewer board cooldown** (one viewer, any two sounds). Then open **Settings → Viewer points & loyalty** to tune how fast chat earns points (per message, earn cooldown, starting balance) and turn on the OBS overlay leaderboard. **Viewer Points** in the sidebar shows balances and lets you grant/deduct points by hand.
4. Open **OBS Overlay Setup** and copy your private overlay URL.
5. Add the OBS Browser Source (next section) and press **Test Sound**.
6. Go live on YouTube with **Auto-listen** turned on (checks every 60s while offline and attaches automatically — or click **Manual URL** for an instant override). Keep the dashboard tab open for the whole stream.
7. When you finish, press **Stop Listener**.

---

## Deploying to Vercel (free)

1. Push this folder to a GitHub/GitLab/Bitbucket repository.
2. In Vercel: **Add New → Project** → import the repo. Framework preset: **Next.js** (build command `next build`, output auto-detected).
3. Add the environment variables for **Production** (and Preview if you like):
   - `NEXT_PUBLIC_SUPABASE_URL` (required)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (required)
   - `NEXT_PUBLIC_CONTACT_EMAIL` (optional, recommended — public support/privacy email shown on the legal pages; set a real inbox you monitor before Google verification)
4. Deploy, then update:
   - **Supabase → Authentication → URL Configuration:** set Site URL to `https://<your-domain>` and add `https://<your-domain>/auth/callback` to Redirect URLs.
   - **Google Cloud → OAuth consent screen:** fill in the App domain fields — home page `https://<your-domain>`, privacy policy `https://<your-domain>/privacy`, Terms of Service `https://<your-domain>/terms`, and add your domain under Authorized domains.
   - Google OAuth redirect URI stays `https://<project-ref>.supabase.co/auth/v1/callback` — it does not need your Vercel domain.
5. Visit the deployed URL, sign in, and copy the new overlay URL from the dashboard (`https://<your-domain>/overlay?key=…`) into OBS.

No runtime server, cron job, or worker is required. Optional GitHub Actions workflows add CI, a daily database backup, and a gated production deploy with automatic rollback.

### Upgrading an existing deployment (breaking changes)

If you already deployed an earlier ApexBuddy build, apply these before or with the upgrade:

1. **Run `0004_production_hardening.sql` first.** This app version joins private Realtime channels (`private: true`), calls the viewer stats RPC and sends every YouTube request through the rate-limited relay. Without the migration, OBS overlay joins are rejected. Afterward turn **Realtime → Settings → Allow public access** OFF and refresh the OBS Browser Source.
2. **YouTube tokens are HttpOnly + relay-only.** The Google `provider_token` is no longer readable by browser JavaScript; all YouTube Data API reads go through `/api/youtube/*`. Custom forks that read the provider token client-side must switch to the relay or `/api/youtube/session`.
3. **The relay now requires a signed-in Supabase session.** Anonymous calls to `/api/youtube/*` return `401 authError`; a signed-in user without a fresh `ab_yt_token` cookie gets `401` and is prompted to reconnect.
4. **Reconnect YouTube once after upgrading** (or sign out and back in) so the new HttpOnly `ab_yt_token` / `ab_yt_at` cookies are set for existing sessions.

### Automated deploy with auto-rollback (GitHub Actions)

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) deploys on every push to `main`, and manually via **Actions → Deploy to Vercel (auto-rollback) → Run workflow**. Add these repository secrets in **GitHub → Settings → Secrets and variables → Actions**:

| Secret               | Where to get it                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `VERCEL_TOKEN`       | Vercel → Account Settings → Tokens → Create Token (access limited to the team/personal account that owns the project)       |
| `VERCEL_ORG_ID`      | Run `vercel link` locally (or `vercel project ls`); read `orgId` from the generated `.vercel/project.json`                    |
| `VERCEL_PROJECT_ID`  | Read `projectId` from the same `.vercel/project.json`                                                                         |

The workflow runs `vercel pull --yes --environment=production`, `vercel build --prod`, and `vercel deploy --prebuilt --prod`; captures the new deployment URL; then polls `/api/health` (`status: "ok"`) and `/api/ready` (`status: "ready"`, including Supabase reachability) for up to 180 seconds with [`scripts/wait-for-health.mjs`](scripts/wait-for-health.mjs). If either check fails, it runs `vercel rollback --yes` (rolling production back to the previous deployment) and fails the run. `VERCEL_TOKEN` is passed only through the environment (Vercel CLI's recommended method), never as a command-line argument.

- Runtime env vars stay in Vercel — `vercel pull` fetches them for the build, so do not duplicate them in GitHub.
- `ci.yml` runs independently on the same push. Merge through pull requests (or wait for CI) so a failing test suite doesn't reach production.
- Ensure Vercel Deployment Protection does not block the production URL the workflow probes (the default Standard Protection only covers preview deployments).
- **Disable Vercel's Git auto-deploy for Production** (Vercel → Project → Settings → Git → Production Deployments → Disabled) so this workflow is the only production deployer. Otherwise a push to `main` can race the workflow and roll back the wrong deployment. Preview deploys can stay enabled.
- The workflow does **not** apply SQL migrations. Run migrations manually in Supabase before merging/deploying code that depends on them.

---

## Production operations

### Health & readiness endpoints

| Endpoint      | Response                                                                                                                                                                                             | Dependencies                                                                                              | Used by                                                    |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `/api/health` | Always `200` `{ "status": "ok", "service": "apexbuddy", "commit": "<sha>" \| null, "uptimeSec": <n>, "timestamp": "<iso>" }`                                                                          | None — no env, DB or network access                                                                       | Liveness monitors, deploy warm-up, quick manual checks     |
| `/api/ready`  | `200` `{ "status": "ready", "checks": { "env": "ok", "database": "ok" }, "timestamp": "<iso>" }` or `503` `{ "status": "not_ready", "checks": { "env": "ok" \| "missing" \| "invalid", "database": "unreachable" \| "skipped" }, "timestamp": "<iso>" }` | Env vars valid + one Supabase PostgREST probe (`GET /rest/v1/profiles?select=id&limit=1`, 3 s timeout, redirects rejected) | Readiness monitors, deploy gate, alerting                 |

Both routes are `force-dynamic`, send `Cache-Control: no-store` and an `x-request-id` response header, and write exactly one structured request log line. They never return env values, keys, URLs, user data or upstream error bodies.

**External uptime monitor (manual):** create a free HTTP(s) check for `https://<your-domain>/api/ready` every 1–5 minutes from at least two regions, alerting to email/Discord/push, expecting HTTP `200` and keyword `"status":"ready"`. Optionally add `https://<your-domain>/api/health` as a separate liveness check (HTTP `200`, keyword `"status":"ok"`). Never monitor `/dashboard` or `/api/youtube/*` (auth redirects, rate limits, quota). A single 503 can be a transient Supabase blip — alert after 2–3 consecutive failures. The deploy workflow already gates releases on both probes.

### Structured logs & request IDs

Server routes log one JSON object per line to stdout (`console.info` / `warn` / `error`), which Vercel captures under **Project → Logs**:

```json
{"requestId":"6f0c2d1e-8d0a-4d6e-9f38-2b1c7a5e9d10","method":"GET","path":"/api/youtube/videos","status":401,"durationMs":12,"errorCode":"tokenMissing","ts":"2026-01-01T00:00:00.000Z","level":"warn","msg":"http_request"}
```

- **Request lines (`msg: "http_request"`):** emitted by `/api/youtube/*`, `/api/health` and `/api/ready`. Level is `error` for 5xx, `warn` for 4xx and `info` otherwise. Fields: `requestId`, `method`, `path` (unknown relay endpoints collapse to `/api/youtube/*`; query strings are never logged), `status`, `durationMs` and `errorCode`.
- **Relay error codes:** `invalidEndpoint` (404), `unauthenticated` (401), `rateLimitExceeded` (429), `tokenMissing` (401), `circuitOpen` (503), `upstreamServerError`, `upstreamUnauthorized`, `upstreamClientError`, `timeout` (504), `networkError` (502), and `notConfigured` (503 when Supabase env is missing).
- **Other events:** `auth.callback.exchange_failed` (`error`; only a reason / error code — never the OAuth code, tokens or email), `auth.signout.revoke_failed` (`warn`), `youtube.relay.rate_limit_unavailable` (`warn`; relay failed open because `check_rate_limit` errored — usually migration `0004` is missing).
- **Correlation:** every relay/probe/auth response carries `x-request-id`; an incoming `x-request-id` matching `^[A-Za-z0-9._-]{8,64}$` is reused, otherwise a UUID is generated. Copy it from the browser Network tab or a monitor's response headers and search Vercel logs for that id.
- **Redaction:** [`src/lib/server/logger.ts`](src/lib/server/logger.ts) recursively replaces values for sensitive keys (`auth`, `cookie`, `token`, `secret`, `password`, `apikey`, `email`, `session`, `credential`, `signature`, and exact keys `code`, `auth_code`, `authorization_code`, `code_verifier`, `otp`, `pin`) with `[redacted]`, and scrubs Bearer tokens, JWTs, `sb-…-auth-token=…` cookies, token-bearing query parameters and email addresses from every string. Objects are depth/size-limited to keep lines small.

**Log-derived checks after a test or stream (Vercel → Logs):**

| Query / filter                                   | Healthy signal                                                         | Investigate when                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `"level":"error"`                                | No lines                                                               | Any line — check `msg` and `requestId`                                            |
| `"msg":"http_request" "status":5`                | No lines                                                               | Upstream outages, timeouts or deploy problems                                     |
| `"errorCode":"circuitOpen"`                      | No lines                                                               | Relay breaker tripped (5 consecutive YouTube failures → 30 s pause)               |
| `"errorCode":"timeout"` / `"networkError"`       | Rare isolated lines                                                    | Repeated lines → YouTube/network trouble; listener retries with backoff          |
| `"errorCode":"rateLimitExceeded"`                | Rare                                                                   | 429s from the per-user relay limit (240 req/min) — tabs/retry storms              |
| `"errorCode":"upstreamUnauthorized"` / `"tokenMissing"` | Expected around token expiry (~1 h)                              | Constant lines → users not reconnecting YouTube                                   |
| `"msg":"youtube.relay.rate_limit_unavailable"`   | No lines                                                               | Migration `0004` missing or `check_rate_limit` failing (relay is failing open)    |
| `"msg":"auth.callback.exchange_failed"`          | Isolated lines                                                         | Repeated failures → OAuth redirect URLs / Google credentials misconfigured        |

Vercel Hobby has short log retention and no log drains; review logs soon after each stream, or forward them with a paid log drain if you need history. OpenTelemetry, external log services and Redis were deliberately not added.

### Latency budgets & load check

| Path              | Budget (P95, end-to-end) | Checked by                                |
| ----------------- | ------------------------ | ----------------------------------------- |
| `GET /api/health` | **≤ 300 ms**             | `npm run load-check`, deploy health gate  |
| `GET /api/ready`  | ≤ 2000 ms (includes Supabase round-trip) | `npm run load-check`, deploy health gate  |
| Relay (`/api/youtube/*` → YouTube) | **≤ 1500 ms** | `npm run load-check` (needs session cookie) |

[`scripts/load-check.mjs`](scripts/load-check.mjs) is dependency-free (Node `fetch`), performs one uncounted warm-up request per target, then measures the rest with bounded concurrency and exits `1` if any expected-200 target has a non-200 response or an exceeded P95 budget.

```bash
# Health + readiness only (no auth needed)
npm run load-check -- --base-url https://<your-domain>

# Include the relay check: LOAD_CHECK_COOKIE is a Cookie header from a signed-in
# browser whose YouTube token is fresh (sb-…-auth-token + ab_yt_token + ab_yt_at).
# It is sent only to the target origin and is never printed.
LOAD_CHECK_COOKIE="<cookie header>" npm run load-check -- --base-url https://<your-domain> --relay-samples 10 --concurrency 2

# Machine-readable output / stricter CI gate
npm run load-check -- --base-url https://<your-domain> --skip-relay --json
```

- Defaults: 40 health samples, 20 ready samples, 20 relay samples, concurrency 4, 10 s timeout. Useful flags: `--skip-ready`, `--skip-relay`, `--require-relay`, `--health-p95-ms`, `--ready-p95-ms`, `--relay-p95-ms`. Run `npm run load-check -- --help` for all options.
- The relay probe calls `/api/youtube/videos?part=snippet&id=dQw4w9WgXcQ` (override with `LOAD_CHECK_RELAY_PATH`); every sample consumes **1 unit of YouTube API quota** and counts toward the **240 req/min** per-user relay limit. Keep production relay samples small.
- Run from a network/region close to your Vercel deployment. Outliers on Hobby can come from cold starts or Supabase region distance; rerun before treating a single failed run as a regression.

### Backups & restore

[`.github/workflows/backup.yml`](.github/workflows/backup.yml) runs daily at **03:17 UTC** and on demand. It calls [`scripts/backup-db.sh`](scripts/backup-db.sh), which uses `pg_dump` (via the `postgres:17-alpine` Docker image on the runner, or a local `pg_dump`) to dump the **`public` schema** — tables, indexes, RLS policies, functions/RPCs and app rows — excluding only the short-lived `api_rate_limits` rows. The plain SQL dump is encrypted with **AES-256-CBC + PBKDF2 (200,000 iterations, SHA-256 PRF)** via OpenSSL and uploaded as a GitHub artifact (`apexbuddy-db-backup`, retained 30 days). Plaintext SQL exists only in a private temp file that is deleted by a trap.

Add these repository secrets for the workflow (and any local run):

| Secret                  | Value / notes                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_DB_URL`       | Direct connection (`postgresql://postgres:<password>@db.<ref>.supabase.co:5432/postgres`) or **Session pooler** URI (port **5432**). Do **not** use the transaction pooler on port 6543 — `pg_dump` cannot run there. Replace `<password>` with your database password (not the anon key). |
| `BACKUP_ENCRYPTION_KEY` | Long random passphrase, e.g. `openssl rand -base64 48`. Store it in a password manager as well — **without this key the backups are unrecoverable**.                                      |

Manual run: **Actions → Database backup → Run workflow** with `restore_test` checked (default) also downloads the fresh artifact and runs [`scripts/test-backup-restore.sh`](scripts/test-backup-restore.sh) against a throwaway `postgres:17-alpine` service container: it decrypts the artifact, stubs `anon`/`authenticated`/`service_role`, `auth.users` and `auth.uid()`, seeds the auth ids referenced by `public.profiles`, restores with `psql -v ON_ERROR_STOP=1`, and asserts the five tables and eleven functions exist. Leave `restore_test` unchecked for a scheduled-style backup only.

**What the backup does and does not cover**

- **Included:** schema + data for `profiles`, `commands`, `trigger_logs`, `viewer_points`, all public RPCs, indexes and RLS policies.
- **Not included:** `auth.users` (Supabase Auth), audio files in the `sounds` Storage bucket, Supabase-managed `auth`/`storage`/`realtime` schemas, owners/grants (`--no-owner --no-privileges`). Keep separate copies of uploaded audio if losing them would hurt; users are recreated by Google sign-in only with new UUIDs.
- **Restore target:** [`scripts/restore-db.sh`](scripts/restore-db.sh) emits plain `CREATE` statements, so it expects an **empty `public` schema** and will stop on the first existing object rather than overwrite. It also needs matching `auth.users` UUIDs for existing `profiles` rows. This makes the backup a best-effort app-data recovery / migration tool, not a full Supabase project backup. For a true full-project recovery, use Supabase's paid backups/PITR or a dedicated `pg_dump` of every required schema and auth users.
- **After any restore, re-run [`0001_init.sql`](supabase/migrations/0001_init.sql) → [`0004_production_hardening.sql`](supabase/migrations/0004_production_hardening.sql)** in the SQL Editor. They are idempotent and recreate what the dump deliberately leaves out: object grants/revokes, the `auth.users` new-user trigger, the `sounds` bucket and its Storage policies, and the Realtime Authorization policies. Then run [`scripts/verify-sql-permissions.sql`](scripts/verify-sql-permissions.sql) and confirm every row is `PASS`.

Local backup/restore (Git Bash/WSL on Windows; requires Node, OpenSSL, plus Docker or PostgreSQL 17 client tools; restore additionally needs `psql`):

```bash
# Backup → backups/apexbuddy-<UTC>.sql.enc (directory is gitignored)
SUPABASE_DB_URL="postgresql://…:5432/postgres" BACKUP_ENCRYPTION_KEY="…" bash scripts/backup-db.sh

# Restore into an EMPTY public schema; user ids in auth.users must match
BACKUP_FILE="backups/apexbuddy-<UTC>.sql.enc" \
RESTORE_DB_URL="postgresql://…:5432/postgres" \
BACKUP_ENCRYPTION_KEY="…" RESTORE_CONFIRM=yes bash scripts/restore-db.sh

# Optional local restore test against a throwaway Docker Postgres (port 5433)
docker run --rm -d --name apexbuddy-restore-test -e POSTGRES_PASSWORD=restore_test_only -e POSTGRES_DB=restore_test -p 5433:5432 postgres:17-alpine
BACKUP_FILE="backups/apexbuddy-<UTC>.sql.enc" BACKUP_ENCRYPTION_KEY="…" \
RESTORE_TEST_DB_URL="postgresql://postgres:restore_test_only@127.0.0.1:5433/restore_test" \
bash scripts/test-backup-restore.sh
docker rm -f apexbuddy-restore-test
```

Both scripts feed the connection URI to [`scripts/pg-env.mjs`](scripts/pg-env.mjs) and pass discrete `PG*` environment variables, so the database password never appears in process arguments or output.

### GitHub Actions setup

| Workflow                                                     | Trigger                                        | Repository secrets                                              | What it does                                                                                                                               |
| ------------------------------------------------------------ | ---------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [`ci.yml`](.github/workflows/ci.yml)                         | Push to `main`, pull requests                  | None                                                            | `npm ci` → `typecheck` → unit/integration tests (`vitest`) → production build → Playwright Chromium E2E/responsive/CLS suite (`PLAYWRIGHT_CHANNEL=chromium`). |
| [`backup.yml`](.github/workflows/backup.yml)                 | Daily 03:17 UTC, manual (`workflow_dispatch`)  | `SUPABASE_DB_URL`, `BACKUP_ENCRYPTION_KEY`                      | Encrypted `pg_dump` artifact (30 days); optional throwaway restore test job on manual runs.                                                 |
| [`deploy.yml`](.github/workflows/deploy.yml)                 | Push to `main`, manual (`workflow_dispatch`)   | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`            | Vercel production build/deploy → `wait-for-health.mjs` gates on `/api/health` + `/api/ready` → `vercel rollback` if unhealthy.              |

Without these secrets the workflows fail fast at their credential step; CI needs none. For a private repository GitHub includes a monthly Actions minutes quota — the backup and CI runs are small, but review usage under **Settings → Billing**.

---

## OBS Studio setup

In OBS Studio (or Streamlabs Desktop / OBS-compatible apps):

1. In your scene, click **+** under **Sources → Browser**, name it `ApexBuddy Overlay`, press OK.
2. **URL:** paste the full overlay URL from **Dashboard → OBS Overlay Setup** (it must include `?key=<overlay_key>`).
3. **Width:** `1920`  **Height:** `1080` (the page is transparent and scales to any canvas; you can also right-click the source → Transform → Fit to screen).
4. Settings checklist — match these exactly:

   | Setting                               | Value          | Why                                                                                             |
   | ------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------- |
   | **Control audio via OBS**             | ✅ Checked     | Routes browser audio into your stream mix; without it OBS plays no sound.                        |
   | **Shutdown source when not visible**  | ⬜ Unchecked   | Keeps the overlay loaded and connected through scene switches instead of reloading and muting.   |
   | **Refresh browser when scene becomes active** | ⬜ Unchecked (recommended) | Not needed; the overlay reconnects on its own.                                       |
   | **Custom CSS**                        | Leave empty    | Transparency is built in.                                                                        |

5. Click **OK**. The source will look completely empty — that's expected. The overlay is transparent and silent while idle; toasts appear only when a sound fires.
6. In the dashboard, click **Test Sound**. You should hear the chime through your stream audio (check the OBS **Audio Mixer**) and see a dark pill toast with a mint **"Overlay connected"** label over your scene.
7. Right-click the Browser Source → **Refresh cache of current page** whenever you rotate your overlay key or want a clean reconnect.

> Keep the dashboard tab open while streaming in a visible browser window (a second monitor, or a small unminimized window on the same PC). It is the component that detects your livestream, polls chat and broadcasts sounds. If you close it or the OS aggressively sleeps the tab, chat triggers and OBS playback stop until it's back — the overlay itself stays transparent and silently waiting.

---

## Using ApexBuddy

### Chat triggers & cooldowns

- A chat message triggers a command when its **first token** matches the pad's trigger exactly (case-insensitive, e.g. `!airhorn` or `!AirHorn now!`). Messages without a matching, enabled command are ignored.
- **Four cooldown layers stack** (configured by the streamer; all times in seconds, `0` = off):
  1. **Sound cooldown** (`commands.cooldown_sec`, `0–3600s`) — everyone must wait this long before **this sound** can be redeemed from chat again. Edited per pad in **Commands**.
  2. **Viewer cooldown** (`commands.user_cooldown_sec`, `0–3600s`) — the **same viewer** must wait this long before redeeming **this same sound** again. Edited per pad in **Commands**.
  3. **Per-viewer board cooldown** (`profiles.viewer_cooldown_sec`, `0–300s`) — the **same viewer** must wait this long between redeeming **any two sounds**. Edited in **Settings → Playback & chat rules**.
  4. **Global chat cooldown** (`profiles.global_cooldown_sec`, `0–300s`, default `2s` in the DB) — **everyone** must wait this long between **any two chat-triggered sounds**. Edited in **Settings → Playback & chat rules**.
- All four limits are checked and reserved synchronously in the browser engine just before broadcasting or charging points, and the reservation is rolled back if the point charge fails. Blocked triggers are **not** played, broadcast or charged; they appear in the trigger feed and Activity Log with status `cooldown`. When several limits are active at once, the feed's detail line names the longest wait (for example `sound cooldown 3s`, `viewer cooldown 12s`, `viewer board cooldown 20s` or `global cooldown 2s`).
- Blocked triggers do **not** start or reset cooldowns or consume another trigger's cooldown.
- **Manual pad clicks on the deck ignore every cooldown and point cost** so you can layer sounds yourself; they log with viewer `Manual` and source `dashboard`. Cooldown timestamps live in the open dashboard tab and reset when it reloads (point balances are stored in Postgres and persist).
- The first chat page fetched when a listener starts is **skipped**, so commands typed before you pressed Start never fire as a backlog. A short dedupe cache prevents double-firing from overlapping polls.
- Each trigger plays on the dashboard tab and in OBS (and increments the pad's play count via `increment_command_play`).

### Mixer

- **Master volume** (top bar or Settings) multiplies every pad's volume: final gain = `pad volume × master volume`. Changes save automatically (debounced) to `profiles.global_volume`.
- **Mute** (top bar Mute button or Settings) sets the effective master volume to `0` while keeping everything running: sounds are logged and toasted in OBS (silently) so you can verify routing. Mute state is stored per browser in `localStorage` (`apexbuddy:muted`).
- **STOP ALL** immediately stops all local playback and sends `stop_all` to OBS (stops every sound and chime, clears toasts).

### Sidebar

- On desktop (`lg` and wider), the **panel button at the left of the top bar** hides the 252 px sidebar (and expands the main area) or brings it back. The button shows `PanelLeftClose` while the sidebar is visible and switches to `PanelLeftOpen` with a volt highlight when hidden; its accessible name toggles between **Hide sidebar** and **Show sidebar**.
- The choice is stored in the first-party `ab_sidebar_hidden` cookie for one year and read by the server-rendered dashboard layout, so a hidden sidebar stays hidden from the first paint after a refresh (no expand/collapse flash). Clearing site data resets it.
- On phones/tablets the sidebar is replaced by the fixed bottom tab bar, so the toggle is hidden.

### YouTube listener states

- **Hunting for your livestream…** — auto mode checks `liveBroadcasts.list?part=snippet&broadcastStatus=active&mine=true` every 15 seconds. Go live on the linked channel and it attaches automatically.
- **Manual override** — paste `https://www.youtube.com/watch?v=…`, `https://youtu.be/…`, a `/live/…` URL or the raw 11-character video ID and click **Use Video**. The dashboard resolves it via `videos.list?part=snippet,liveStreamingDetails` → `activeLiveChatId`. Use **Switch back to auto-detect** to return to auto mode.
- **Polling** — once live, `liveChatMessages.list` is called with the previous `nextPageToken`, waiting the API's `pollingIntervalMillis` between calls (clamped to 1.5–15s).
- **YouTube access expired** — Google provider tokens last about an hour. When it expires (or the API returns 401), the listener stops with an **auth** status and a **Reconnect YouTube** button. Reconnecting re-runs Google consent and refreshes the token; commands, logs and the overlay URL are untouched. The header and Settings also show a Reconnect button whenever the token isn't fresh.
- **Stream ended / chat ended** — in auto mode the listener goes back to searching for your next broadcast; in manual mode it stops with a message.
- **Transient errors** (network blips, 5xx, quota spikes) — the listener shows an error status and retries with exponential backoff (3s → 30s) without dropping your session.

### Overlay key & privacy

- The overlay URL contains a secret UUID (`overlay_key`). Anyone with it can open the overlay and see sounds played, so treat it like a password.
- **Regenerate Key** (Overlay Setup or Settings) writes a new UUID to `profiles.overlay_key`. The old URL immediately stops resolving and the dashboard's Realtime channel moves to `apexbuddy:<new_key>`. Paste the new URL into OBS and refresh the source.
- The overlay's config fetch uses the `get_overlay_config(p_key)` `SECURITY DEFINER` RPC, which exposes only the sanitized volume/command list for enabled commands.
- The overlay page still shows a small error notice if the key is missing/invalid/stale — handy when debugging in OBS. A valid overlay renders nothing at all while idle.

### Viewer loyalty points

- **Every chat message earns points.** When the listener sees a message, the dashboard calls `award_chat_points(viewer_key, display_name)`. The first time a viewer is seen they get a row with your **starting balance** (default `100`), plus the first-message reward. After that each message earns `points_per_message` (default `10`) at most once per `points_chat_cooldown_sec` (default `30s`) per viewer — enforced in Postgres, so it holds across tabs/reloads. Set `points_per_message = 0` to pause chat earning.
- **Viewer identity:** viewers are tracked by `yt:<authorChannelId>` when YouTube provides a channel ID, falling back to `name:<lowercased display name>`. Manual adjustments from **Viewer Points** match an existing row by display name, or create a `name:` row for someone who hasn't chatted yet.
- **Paid commands:** each pad has a **point cost to redeem** (`0–1,000,000`, `0` = free), chosen by the streamer in **Commands**. Chat triggers check all four cooldown layers **first**, then atomically charge the viewer via `spend_viewer_points`. Points are deducted **only when the sound actually plays** — a cooldown block costs nothing, and **manual pad clicks from your deck are always free**. Pad tiles on the Live Deck show a small volt coin badge when a redeem cost is set.
- **Not enough points:** nothing plays or broadcasts to OBS. The attempt is logged with status `insufficient_points`, shows up in the Live Deck trigger feed as **Needs pts** and in the Activity Log, and the overlay shows a brief crimson notice: *viewer* needs N pts · balance M pts. The ledger updates live.
- **Viewer Points page** (`/dashboard/points`) — stats (tracked viewers, points in circulation, total earned/spent), the top-viewer leaderboard, a searchable balance table (first seen, last active, earned, spent) and **Add / Deduct points** for any viewer (whole numbers 1–1,000,000; deductions clamp at 0; new rows start at 0). Adjustments call `adjust_viewer_points` and refresh the overlay leaderboard.
- **Settings → Viewer points & loyalty** — tune per-message points, per-viewer earn cooldown, starting balance, and toggle/size the overlay leaderboard (Top 3 / 5 / 10 / 20).
- **Overlay leaderboard widget** — when enabled, the overlay shows a compact **Loyalty Leaderboard** (top N viewers with points > 0, ranked by current balance) in the top-right corner. It loads through the sanitized `get_overlay_leaderboard(p_key)` RPC and refreshes on `points_updated` / `config_changed` (debounced) and on reconnect. It never receives emails, user IDs, viewer keys or tokens.

### Activity Log

- Every trigger attempt is inserted into `trigger_logs` with `command_trigger`, `triggered_by` (viewer name, `Manual`, or whatever triggered it), `source` (`youtube_chat` / `dashboard`), `status` (`played` / `cooldown` / `insufficient_points`) and `created_at`.
- The log page queries your rows newest-first (25 per page), supports search across trigger and viewer (`ilike`), result/source filters, **Load more**, **Refresh**, and **Clear log** (deletes all your log rows; commands and play counts are kept). It refreshes automatically when new entries are written while the page is open.

### Legal & consent pages

Public, server-rendered policy pages live at `/terms`, `/privacy`, `/cookies` and `/acceptable-use` (no sign-in required, indexable, each with its own metadata, shared shell, table of contents and mutual footer links).

| Route | Document | Covers |
| ----- | -------- | ------ |
| `/terms` | Terms of Service | Acceptance, eligibility, the free service, Google/YouTube terms, your content & license, acceptable use, streamer duties, loyalty points (no monetary value), third parties, availability, termination, disclaimers, liability limit, indemnity, governing law, changes, contact |
| `/privacy` | Privacy Policy | What is collected (Google account, read-only channel / livestream / chat data, commands, uploads, settings, logs, viewer point balances), how it is used, the **Google API Services User Data Policy Limited Use disclosure**, sharing (Supabase/Vercel/Google, no sale, no ads/AI training), retention & deletion, overlay visibility, security, rights & choices, children, international transfers, contact |
| `/cookies` | Cookie Policy | Exact cookies (`sb-<ref>-auth-token`, `sb-<ref>-auth-token-code-verifier`, `ab_yt_token`, `ab_yt_at` — HttpOnly, 55 min, plus the `ab_sidebar_hidden` sidebar preference), browser-storage keys (`apexbuddy:muted` and `apexbuddy:storage-notice:v1` in `localStorage`), plus what is never used (ads, analytics, pixels, cross-site tracking) |
| `/acceptable-use` | Acceptable Use Policy | Sound/content standards, streaming & chat conduct, points abuse, technical security (no probing, key brute-forcing, RLS bypass), reporting & enforcement |

**Consent UX wired into the app:**

- The landing page shows **"By continuing with Google, you agree to ApexBuddy's Terms of Service and acknowledge the Privacy Policy"** under both Google sign-in buttons (hero and final CTA).
- Landing header links to `/privacy` and `/terms`; the footer lists all four policies plus contact. Policy pages link to each other, to `/`, and carry the YouTube API Services / non-affiliation notice with links to the YouTube Terms of Service and Google Privacy Policy.
- A first-visit **"Essential storage only"** notice appears bottom-right on the landing page and inside the dashboard (mounted by `DashboardShell`), explaining cookies/storage with **Got it**, Cookie Policy and Privacy links. Dismissing writes `apexbuddy:storage-notice:v1`. It is **never mounted on `/overlay`**, so the OBS Browser Source stays transparent and clean.
- The dashboard sidebar has compact legal links, and **Settings → Legal & privacy** lists all four documents with descriptions plus the contact email.
- The overlay never sets cookies and the policy copy matches the actual token/cookie handling in `/auth/callback`, `src/lib/server/youtube-session.ts` and `constants.ts`.

**Customize before publishing:**

1. Set `NEXT_PUBLIC_CONTACT_EMAIL` in `.env.local` and Vercel to a monitored inbox, then redeploy. The built-in fallback (`support@apexbuddy.app`) is only a placeholder and should not be used for Google OAuth verification.
2. Edit `LEGAL_UPDATED` in `src/lib/legal.ts` whenever you change policy text so the "Last updated" date stays accurate. Policy copy lives in `src/app/terms/page.tsx`, `src/app/privacy/page.tsx`, `src/app/cookies/page.tsx` and `src/app/acceptable-use/page.tsx`; shared pieces live in `src/components/legal/`.
3. Review the governing-law section and add your legal entity name/address where your jurisdiction requires it. **These pages are practical starter templates, not legal advice** — have a qualified lawyer review them for your situation, especially before publishing the app publicly or completing Google OAuth verification.
4. Map these fields in **Google Cloud → APIs & Services → OAuth consent screen**:

   | Consent screen field | Value |
   | -------------------- | ----- |
   | Application home page | `https://<your-domain>` |
   | Application privacy policy link | `https://<your-domain>/privacy` |
   | Application Terms of Service link | `https://<your-domain>/terms` |
   | Authorized domains | your deployed domain |
   | Scopes | `https://www.googleapis.com/auth/youtube.force-ssl` |

---

## Database reference (`supabase/migrations/0001_init.sql` + `0002_points.sql` + `0003_cooldowns.sql` + `0004_production_hardening.sql`)

### Tables

| Table             | Key columns                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `profiles`        | `id` (= `auth.users.id`, PK), `email`, `full_name`, `yt_channel_id`, `yt_channel_title`, `yt_channel_avatar`, `yt_subscriber_count`, `overlay_key` (uuid unique, default `gen_random_uuid()`), `global_volume` (0–100, default 80), `global_cooldown_sec` (0–300, default 2), `viewer_cooldown_sec` (0–300, default 0 — per-viewer board cooldown, migration 0003), `points_per_message` (0–1000, default 10), `points_chat_cooldown_sec` (0–3600, default 30), `points_starting_balance` (0–1,000,000, default 100), `overlay_leaderboard_enabled` (default false), `overlay_leaderboard_size` (1–20, default 5), `created_at` |
| `commands`        | `id` (uuid PK), `user_id` → `profiles.id`, `trigger` (`^![a-z0-9_]{1,23}$`), `label`, `audio_url`, `volume` (0–100), `cooldown_sec` (0–3600, sound cooldown for everyone), `user_cooldown_sec` (0–3600, default 0 — same viewer + same sound, migration 0003), `point_cost` (0–1,000,000, default 0), `enabled`, `play_count`, `category`, `created_at`; unique `(user_id, trigger)` |
| `trigger_logs`    | `id` (uuid PK), `user_id` → `profiles.id`, `command_trigger`, `triggered_by`, `source` (`youtube_chat` / `dashboard`), `status` (`played` / `cooldown` / `insufficient_points`), `created_at`; indexed by `(user_id, status, created_at desc)` and `(user_id, source, created_at desc)` (migration 0004) |
| `viewer_points`   | composite PK `(user_id, viewer_key)`, `display_name`, `points` (≥ 0, max 1,000,000,000), `total_earned`, `total_spent`, `last_earned_at`, `first_seen_at`, `last_seen_at` — one loyalty balance per streamer + viewer (`yt:<channelId>` or `name:<lowercased name>`) |
| `api_rate_limits` | composite PK `(user_id, bucket)`, `window_start timestamptz`, `count integer ≥ 0` (migration 0004) — fixed-window counters used only by `check_rate_limit()`; RLS enabled with no policies and no direct grants |

A `SECURITY DEFINER` trigger (`handle_new_user`) creates a `profiles` row automatically on Google sign-up; the migration also backfills existing auth users, and the app has a fallback insert.

`0003_cooldowns.sql` only adds columns and check constraints, so the existing row-ownership RLS policies and RPC signatures are unchanged. Until it is applied, viewer cooldowns stay off and other command/settings edits continue to work (the app degrades gracefully and surfaces a hint if you try to save a non-zero viewer cooldown).

`0004_production_hardening.sql` is additive: it adds the rate-limit table, the stats RPC, the two log indexes and Realtime policies. Until it is applied, the dashboard still works — the relay fails open (with a server warning) and Viewer Points falls back to computing stats from the loaded page — but private Realtime channels require it, so run it first.

### RPCs

| Function                                        | Who can call            | Purpose                                                                                       |
| ----------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------- |
| `increment_command_play(p_command_id uuid) → integer` | `authenticated` only    | Atomically increments `play_count` on a command owned by `auth.uid()`; returns the new count. |
| `get_overlay_config(p_key uuid) → jsonb`        | `anon`, `authenticated` | Returns `{ overlay_key, global_volume, commands: [{ id, trigger, label, audio_url, volume, enabled, category }] }` for enabled commands only. Returns `null`/no row when the key is unknown. |
| `award_chat_points(p_viewer_key text, p_display_name text) → jsonb` | `authenticated` only | Creates the viewer row with `points_starting_balance` on first sight and adds `points_per_message` at most once per `points_chat_cooldown_sec` per viewer. Returns `{ viewer_key, display_name, points, awarded, chat_points, starting_bonus, created }`. |
| `spend_viewer_points(p_viewer_key text, p_cost integer) → jsonb` | `authenticated` only | Atomically checks + deducts a command's cost (0–1,000,000). Returns `{ ok, points, spent, cost }` or `{ ok: false, reason: "insufficient" | "not_found", points, cost, missing? }`; never goes negative. |
| `adjust_viewer_points(p_viewer_key text, p_display_name text, p_delta integer) → jsonb` | `authenticated` only | Manual grant/deduct from **Viewer Points** (whole number, ±1..1,000,000). Creates a 0-balance row if needed, clamps at 0 and 1,000,000,000, and updates `total_earned`/`total_spent`/`display_name`. |
| `get_overlay_leaderboard(p_key uuid) → jsonb`   | `anon`, `authenticated` | Sanitized leaderboard for the overlay: `{ enabled, size, entries: [{ rank, display_name, points }] }` (top N viewers with points > 0). Returns `null` when the key is unknown; empty `entries` when disabled. |
| `check_rate_limit(p_bucket text, p_limit integer, p_window_sec integer) → jsonb` | `authenticated` only | Atomic fixed-window per-user counter for the YouTube relay. Returns `{ allowed, count, limit, retry_after_sec }`; rejects > `p_limit` requests per window without raising. |
| `viewer_points_stats() → jsonb`                 | `authenticated` only    | Whole-table totals for Viewer Points: `{ viewer_count, with_points_count, total_points, total_earned, total_spent }` scoped to `auth.uid()`, independent of page size. |
| `realtime_overlay_topic_exists(p_topic text) → boolean` / `realtime_owner_owns_topic(p_topic text) → boolean` | `anon` / `authenticated` | Narrow yes/no helpers used by the Realtime Authorization RLS policies on `realtime.messages`; they never reveal user ids, emails or overlay keys. |

The overlay calls `get_overlay_config` / `get_overlay_leaderboard` from the browser with `supabase.rpc(..., { p_key: key })`; the dashboard calls the `increment_*`, `award_*`, `spend_*` and `adjust_*` RPCs under the signed-in user's JWT, so `auth.uid()` always scopes the write.

### Row Level Security

RLS is enabled on all five tables. Every policy is scoped to `auth.uid()`:

- `profiles`: select / insert / update own row (`id = auth.uid()`); no delete policy.
- `commands`: select / insert / update / delete own rows (`user_id = auth.uid()`).
- `trigger_logs`: select / insert / delete own rows.
- `viewer_points`: select own rows only (`user_id = auth.uid()`); no client insert/update/delete policies — all balance writes go through the `SECURITY DEFINER` points RPCs so caps, rate limits and totals stay atomic.
- `api_rate_limits`: RLS enabled with **no policies** and no direct grants; only the `SECURITY DEFINER` `check_rate_limit()` function touches it.
- `realtime.messages` (managed by Supabase Realtime): migration 0004 adds `apexbuddy_*` policies that allow the signed-in owner to read/publish on `apexbuddy:<their overlay_key>` and anonymous overlays to read (subscribe only) on any existing overlay key.

### Storage

- Bucket **`sounds`** — public read, 5 MB limit, audio MIME types only (`mp3`, `wav`, `ogg`, `m4a`, `aac`, `flac`, `webm`).
- Object keys are `<auth.uid()>/<unique>-<filename>`; insert/update/delete policies require the first folder to equal `auth.uid()` so users can't overwrite each other's files.
- Deleting a command or replacing its uploaded audio removes the old object (best-effort, owner-only). If a DB write fails after a fresh upload, the modal deletes the orphaned object.

### Realtime Broadcast protocol

- Channel: `apexbuddy:<overlay_key>` — a **private** channel (`config: { private: true }`), keyed by the secret UUID. Joining requires the Realtime Authorization policies from `0004_production_hardening.sql`. The owner (signed-in dashboard) may read and publish; the anonymous OBS overlay may only subscribe/read to an existing key's topic.
- Keep **Realtime → Settings → “Allow public access” OFF** so unauthorized clients can't join public channels.
- Policies are cached per Realtime connection: after running `0004` or rotating keys, refresh the OBS Browser Source (and reload the dashboard).
- Events and payloads:

| Event            | Payload                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------- |
| `play_sound`     | `{ eventId, commandId, trigger, label, audioUrl, volume (0–100), globalVolume (0–100), viewer, source, ts }` |
| `stop_all`       | `{ ts }`                                                                                         |
| `test_sound`     | `{ ts, volume (0–100; 0 when muted) }`                                                           |
| `config_changed` | `{ ts }` — overlay refetches `get_overlay_config` + the leaderboard and re-preloads sounds       |
| `points_denied`  | `{ eventId, trigger, label, viewer, cost, balance, ts }` — viewer couldn't afford the pad; overlay shows a "needs N pts" toast, nothing plays |
| `points_updated` | `{ ts }` — dashboard debounces this after balances change so the overlay refetches its leaderboard |

`globalVolume` is already `0` when the dashboard is muted, so the overlay computes effective gain as `(volume / 100) × (globalVolume / 100)`.

---

## Environment variables

**App runtime variables** (the only variables Next.js reads; all safe to expose to the browser):

| Variable                        | Where                  | Notes                                                                 |
| ------------------------------- | ---------------------- | --------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | `.env.local` + Vercel  | Supabase Project URL                                                  |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `.env.local` + Vercel  | Supabase anon/publishable key — safe in browser code; RLS enforces access |
| `NEXT_PUBLIC_CONTACT_EMAIL`     | `.env.local` + Vercel  | Optional. Support/privacy/abuse contact shown on the legal pages and `mailto:` links. Falls back to a placeholder until set |

Not required and deliberately never added to the app: `GOOGLE_CLIENT_SECRET` (lives in Supabase → Auth → Providers → Google) and `SUPABASE_SERVICE_ROLE_KEY` (never used).

**Operations-only secrets** — never add these to `.env.local.example`, Vercel app env vars, or any `NEXT_PUBLIC_*` variable. The app runtime never reads them:

| Variable                | Where it lives                                      | Used by                                                                 |
| ----------------------- | --------------------------------------------------- | ----------------------------------------------------------------------- |
| `SUPABASE_DB_URL`       | GitHub Actions secret (`backup.yml`) / local shell  | `scripts/backup-db.sh` — direct or Session pooler URI on port **5432**  |
| `BACKUP_ENCRYPTION_KEY` | GitHub Actions secret (`backup.yml`) + password manager | `scripts/backup-db.sh`, `restore-db.sh`, `test-backup-restore.sh`  |
| `RESTORE_DB_URL`        | Local shell only (never CI)                         | `scripts/restore-db.sh` target (empty `public` schema)                  |
| `BACKUP_FILE`           | Local shell / workflow step                         | `restore-db.sh`, `test-backup-restore.sh`                               |
| `RESTORE_CONFIRM`       | Local shell (`yes`)                                 | Safety gate for `restore-db.sh`                                         |
| `RESTORE_TEST_DB_URL`   | Local shell / `backup.yml` restore-test job         | `scripts/test-backup-restore.sh` (throwaway Postgres only)              |
| `VERCEL_TOKEN`          | GitHub Actions secret (`deploy.yml`)                | Vercel CLI authentication for build, deploy and `vercel rollback`       |
| `VERCEL_ORG_ID`         | GitHub Actions secret (`deploy.yml`)                | Vercel CLI project scope                                                |
| `VERCEL_PROJECT_ID`     | GitHub Actions secret (`deploy.yml`)                | Vercel CLI project scope                                                |
| `LOAD_CHECK_COOKIE`     | Local shell only (never commit)                     | Optional relay probe cookie for `scripts/load-check.mjs`; never printed |
| `PLAYWRIGHT_CHANNEL`    | CI env (`chromium`) / local shell                   | Selects bundled Chromium instead of the local Edge channel              |

For local backups you can also set `BACKUP_DIR`, `BACKUP_OUTPUT`, `PG_DUMP_MODE=auto|docker|local` and `BACKUP_PG_IMAGE`; see the header comments in [`scripts/backup-db.sh`](scripts/backup-db.sh).

---

## Scripts

### App, tests and checks

```bash
npm run dev                 # Next.js dev server (http://localhost:3000)
npm run build               # Production build
npm run start               # Serve the production build
npm run typecheck           # tsc --noEmit
npm test                    # Vitest unit/integration suite (tests/unit)
npm run test:watch          # Vitest in watch mode
npm run test:e2e            # Playwright E2E + responsive/CLS/API suite (tests/e2e)
npm run load-check -- --base-url https://<your-domain>   # P95 latency + error budget check
npm run wait-for-health -- --base-url https://<your-domain>  # Poll /api/health + /api/ready
```

- Builds succeed without environment variables (pages render a helpful "not configured" state), but sign-in and the dashboard need the two Supabase variables.
- **Unit/integration tests (`npm test`):** Vitest covers cookie options, security headers/CSP, YouTube relay + circuit breaker, points helpers, cooldown ledger, fetch timeout, health/readiness, logger redaction and the `0004` migration contract. No network or Supabase project needed.
- **E2E tests (`npm run test:e2e`):** Playwright starts an in-memory mock Supabase server (`tests/e2e/mock-supabase.ts`, port 54321) and Next dev on port 3100 with its own `.next-e2e` cache. It checks dashboard boot/search/pagination/mutations, sidebar hide/show + remembered preference, responsive layouts at 390/768/1440 px, CLS < 0.1, reduced-motion behavior, security headers, health/readiness, auth redirects, relay 404/401/rate-limit-fail-open paths, YouTube session status and sign-out cookie clearing. Locally it uses the installed **Microsoft Edge** (`channel: "msedge"`); in CI set `PLAYWRIGHT_CHANNEL=chromium` after `npx playwright install --with-deps chromium`. It needs no `.env.local` and never touches a real Supabase project or YouTube.
- **Load check (`scripts/load-check.mjs`):** see [Latency budgets & load check](#latency-budgets--load-check). **Health wait (`scripts/wait-for-health.mjs`):** see [Automated deploy with auto-rollback](#automated-deploy-with-auto-rollback-github-actions).

### Operations scripts (Bash / SQL Editor)

| Command                                                     | Purpose                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `node scripts/load-check.mjs --help`                        | Dependency-free P95 load check (also `npm run load-check -- …`)                             |
| `node scripts/wait-for-health.mjs --help`                   | Poll `/api/health` + `/api/ready` until healthy or timeout                                  |
| `bash scripts/backup-db.sh`                                 | Encrypted `pg_dump` of the `public` schema → `backups/apexbuddy-<UTC>.sql.enc`              |
| `bash scripts/restore-db.sh`                                | Decrypt + restore into an empty `public` schema (see [Backups & restore](#backups--restore)) |
| `bash scripts/test-backup-restore.sh`                       | Restore test against a throwaway Postgres                                                   |
| `scripts/verify-sql-permissions.sql`                        | Run in Supabase SQL Editor; read-only PASS/FAIL audit of RLS, grants, functions and policies |
| `node scripts/pg-env.mjs`                                   | Internal helper (`DB_URI` → libpq env lines) used by the backup/restore scripts             |

All scripts require Node 18+; backup/restore also require `openssl` (and Docker or `pg_dump` for backup, `psql` for restore). Shell scripts target Git Bash, WSL or Unix; the backup workflow runs them on Ubuntu. SQL scripts are pasted into the Supabase SQL Editor.

---

## Security notes

- **OAuth:** Google sign-in is handled by Supabase Auth (PKCE). ApexBuddy requests the `youtube.force-ssl` scope (covering channel reads, live chat polling, and optional Chat Bot replies/timers sent via your own channel account), with `access_type=offline`, `prompt=consent` and `include_granted_scopes=true` so you can reconnect cleanly when the hourly token expires.
- **Provider token handling:** the server callback (`/auth/callback`) exchanges the code, then stores the Google `provider_token` in the **`ab_yt_token`** cookie with `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` on HTTPS and `Max-Age=3300` (55 minutes), plus an `ab_yt_at` timestamp cookie. Browser JavaScript never sees the token. `/api/youtube/*` reads it server-side, attaches it to upstream YouTube requests and never logs, echoes or stores it (or chat message contents). `GET /api/youtube/session` reports only `{ connected, savedAt }`; `DELETE /api/youtube/session` and `POST /auth/signout` clear both cookies. A `401` from Google also clears them so the dashboard prompts you to reconnect.
- **YouTube relay (`/api/youtube/[...path]` + `/api/youtube/chat/send`):** the **only** transport for YouTube Data API calls. The GET relay allowlists five endpoints (`channels`, `liveBroadcasts`, `playlistItems`, `videos`, `liveChat/messages`), and `POST /api/youtube/chat/send` forwards `liveChatMessages.insert` (1–200 chars, 20 req/min rate limit). Both require a signed-in Supabase user, apply per-user fixed-window rate limits (`check_rate_limit`; fails open with a warning if migration 0004 is missing), share an in-process circuit breaker (5 consecutive upstream failures → 503 + `Retry-After` for 30 s, then a single half-open probe) and a 20 s upstream timeout. Neither accepts a destination URL or token from the client.
- **Security headers:** `next.config.ts` sends a CSP (self + the configured Supabase origin + Google avatars from `googleusercontent.com` and `ggpht.com`; no `unsafe-eval` in production, `frame-ancestors 'none'`), HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` (so the overlay key never leaks in `Referer`), `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy` and a restrictive `Permissions-Policy`.
- **No SQL from the client:** every query goes through the Supabase client under the signed-in user's JWT with RLS. The RPCs are narrowly scoped; `handle_new_user`, `increment_command_play`, `award_chat_points`, `spend_viewer_points`, `adjust_viewer_points`, `check_rate_limit` and `viewer_points_stats` are revoked from `public`/`anon`, and every function sets `search_path = ''` with schema-qualified names. Run `scripts/verify-sql-permissions.sql` in the SQL Editor after migrating to confirm.
- **Overlay RPCs:** `get_overlay_config` and `get_overlay_leaderboard` only accept the secret UUID and never return emails, user ids, viewer keys or tokens. The leaderboard exposes only display names, balances and ranks.
- **Search input:** the Activity Log and Viewer Points search boxes share `src/lib/search.ts` (`sanitizeSearch`), which strips PostgREST `or=` filter delimiters and SQL wildcards before building an `ilike` filter; all writes use parameterized Supabase calls.
- **Uploads:** the storage bucket enforces size/MIME limits server-side in addition to client checks, and folder policies isolate users.
- **Cookies:** Supabase auth cookies use `Path=/`, `SameSite=Lax`, `Secure` on HTTPS and remain readable by the Supabase browser client (the intended @supabase/ssr design). The Google provider token is different: it lives only in the `HttpOnly` `ab_yt_token` cookie and is never exposed to JavaScript. Sign-out runs through `POST /auth/signout`, which revokes the Supabase session when possible and clears all auth + YouTube cookies.
- **Auth & abuse rate limits:** Supabase Auth limits (Google OAuth sign-ins, token refreshes/verifications) are configured in **Supabase → Authentication → Rate Limits** (see [Setup step 3](#3-configure-supabase-auth); recommended: 10–30 sign-ins/5 min per IP, 60–150 token refreshes/hour per IP, 30 token verifications/hour per IP, low email limits). In the app, the YouTube relay is limited to 240 requests/min per user via `check_rate_limit`, viewer point earning is rate-limited per viewer in Postgres, points spending/refund safety is enforced in the browser engine + RPCs, and four stacked cooldowns throttle chat-triggered sounds. Manual dashboard clicks ignore cooldowns/costs by design and require the signed-in owner session.
- **Logging & observability:** every relay/probe response carries `x-request-id` and emits one redacted JSON log line (no tokens, cookies, OAuth codes, query strings or emails). Health/readiness responses contain only status categories, timestamps and uptime/commit metadata — never env values or upstream bodies. See [Structured logs & request IDs](#structured-logs--request-ids) and [Health & readiness endpoints](#health--readiness-endpoints).
- **Backups & secrets:** the backup artifact is encrypted before upload (AES-256-CBC + PBKDF2) and the plaintext dump is deleted from the runner. `BACKUP_ENCRYPTION_KEY` and `SUPABASE_DB_URL` live only in GitHub Actions secrets / your password manager; `SUPABASE_DB_URL` is supplied to `pg_dump` via environment variables, never command-line arguments or logs. None of the operations secrets are available to the Next.js runtime.

---

## Free-tier reality check

- **Supabase Free:** 500 MB database, 1 GB file storage, 50,000 monthly active users for Auth, 200 concurrent Realtime connections, 5 GB egress. A soundboard uses tiny rows and short MP3s; this is plenty for a personal stream. Free Supabase projects pause after a week of inactivity — open the dashboard before going live or resume the project. The Free plan does **not** include managed daily backups or point-in-time recovery; rely on the encrypted `backup.yml` artifact (public schema + app rows) and treat Storage audio + Supabase Auth users as separate assets (see [Backups & restore](#backups--restore)).
- **YouTube Data API v3:** default quota is 10,000 units per day. Finding your live broadcast and polling live chat consume quota, so a single long stream or lots of testing/reconnecting can use a meaningful chunk of it. The listener respects YouTube's suggested `pollingIntervalMillis`, and you can run listener-free periods when not live. If you see `quotaExceeded`, wait for the quota reset (midnight Pacific) or request a quota increase in Google Cloud.
- **Google OAuth verification:** the YouTube Data API scope (`youtube.force-ssl`) is restricted. While the consent screen is in **Testing**, only added test users can sign in (max 100). For public use you'll need to publish the app and complete Google's verification for the scope (or use it privately with test users). Verification requires a public privacy policy link (`https://<your-domain>/privacy`), Terms of Service link (`https://<your-domain>/terms`), home page and authorized domain on the consent screen — ApexBuddy ships those pages; see [Legal & consent pages](#legal--consent-pages).
- **Vercel Hobby:** free; the app is static/SSR pages plus lightweight server routes (YouTube relay, session status, sign-out, health/ready) and middleware. Hobby log retention is short and log drains are not included, so check Vercel → Logs after each stream (or add a paid log drain if you need history). Cold starts can add latency to the first request after idle; the load check warms each target once before measuring P95.
- **GitHub Actions:** the workflows in `.github/workflows/` run on GitHub-hosted Ubuntu runners. Public repositories use free Actions minutes; private repositories draw from the included monthly minutes/storage quota. `backup.yml` runs for under a minute daily and keeps encrypted artifacts for 30 days (`retention-days`); `ci.yml` runs on pushes/PRs; `deploy.yml` uses Vercel CLI directly, so no Vercel paid add-on is required.
- **External uptime monitor:** a free single-check monitor (1–5 minute interval) for `/api/ready` is enough for a personal stream; no paid APM/OTel service is wired in.
- **OBS Browser Source:** runs on the streamer's PC, so there is no server rendering the overlay.

---

## Troubleshooting

| Symptom | Fix |
| ------- | --- |
| Landing page says "Supabase env vars missing" | Create `.env.local` from `.env.local.example` with your Supabase URL and anon key, then restart `npm run dev` (or rebuild). On Vercel, add both variables and redeploy. |
| Dev overlay shows `__webpack_modules__[moduleId] is not a function`, or chunks return 404 | `npm run build` overwrote `.next` while `npm run dev` was running (both share `.next`). Stop the dev server, delete the `.next` folder, and restart `npm run dev`. Don't run `npm run build` while the dev server is up. |
| Google error `redirect_uri_mismatch` | In Google Cloud → Credentials → your OAuth client, add the exact redirect URI `https://<project-ref>.supabase.co/auth/v1/callback` (copy it from Supabase → Auth → Providers → Google). |
| Google error `access_denied` / "app has not completed verification" | Add your Google account under OAuth consent screen → **Test users** (or publish the app). |
| Google rejects the privacy policy / Terms of Service links on the consent screen | Deploy first, then use `https://<your-domain>/privacy` and `https://<your-domain>/terms` (must load publicly with no sign-in). Make sure Vercel Deployment Protection isn't blocking public visitors and that the pages aren't redirecting. |
| Legal pages show the placeholder `support@apexbuddy.app` email | Set `NEXT_PUBLIC_CONTACT_EMAIL` to a real monitored inbox in `.env.local` (and in Vercel for production), then restart `npm run dev` / redeploy. |
| After Google sign-in you land on `/?auth=failed` | The PKCE exchange failed — usually the redirect URL isn't allowlisted. Add `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback` to Supabase → Authentication → URL Configuration → Redirect URLs, and make sure the Google Client ID/secret in Supabase are correct. |
| Dashboard says "The deck didn't boot" / tables missing | Run `supabase/migrations/0001_init.sql` in the Supabase SQL Editor for the same project your env vars point to, then reload. |
| Viewer Points / Settings error mentioning `0002_points.sql`, points missing or `insufficient_points` check violation | Run `supabase/migrations/0002_points.sql` in the Supabase SQL Editor (after `0001_init.sql`), then reload. Until it's applied, paid pads can't charge points (they stop with a points error instead of playing for free) and balances aren't tracked. |
| Commands / Settings error mentioning `0003_cooldowns.sql`, `user_cooldown_sec` or `viewer_cooldown_sec` | Run `supabase/migrations/0003_cooldowns.sql` in the Supabase SQL Editor (after `0002_points.sql`), then reload. Until it's applied, viewer cooldowns stay off and saving a non-zero viewer cooldown shows this hint; other edits keep working. |
| Paid command does nothing and feed says "Needs pts" | The viewer's balance is below the pad's point cost (or their balance row doesn't exist yet). Points are earned from chat messages (rate-limited per viewer) or granted in **Viewer Points → Adjust points**; free pads cost 0. |
| Channel badge says "YouTube channel not linked" | Make sure the Google account has a YouTube channel and YouTube Data API v3 is enabled in the Google Cloud project. Open **Settings → Refresh channel** or **Reconnect YouTube**. |
| Channel avatar shows initials instead of your image | Neither the profile’s channel avatar nor your Google account picture could be loaded. Open **Settings → Refresh channel** (or **Reconnect YouTube**) to re-fetch the channel avatar. Both `yt3.googleusercontent.com` and legacy `yt3.ggpht.com` URLs are normalized to HTTPS and allowed by the CSP; when no image loads, the same-size initials fallback avoids an empty circle. |
| No sounds or log entries from chat | Confirm **Auto-listen** is ON on the Live Deck (or paste your URL under **Manual URL**); check the trigger is enabled and spelled exactly (lowercase `!trigger`); check cooldowns and **Activity Log**; remember the first chat page is skipped on start and manual pad clicks don't depend on chat. |
| Listener stuck on "Hunting for your livestream…" | Go live on the linked channel (public or unlisted live broadcasts are listed with `mine=true`), or paste the livestream URL / video ID under **Manual livestream override → Use Video**. For unlisted or other channels' streams, use manual mode. |
| Listener errors with `quotaExceeded` / 403 rate limit | Daily YouTube API quota hit. Wait until midnight Pacific or request more quota in Google Cloud. Transient errors retry automatically; auth errors need **Reconnect YouTube**. |
| Listener says "YouTube relay is temporarily paused" (503 + Retry-After) | The relay's circuit breaker tripped after 5 consecutive YouTube 5xx/timeout failures. It re-tests with a single half-open probe after 30 s automatically; the listener backs off and retries. Usually a Google-side hiccup. |
| Listener says "Too many YouTube requests" (429) | The per-user relay rate limit (240 requests/min) was hit — usually many open tabs or aggressive retries. Wait a few seconds; the listener retries automatically. |
| Listener says "Couldn't reach ApexBuddy's YouTube relay" / "didn't respond within 20 seconds" | The browser couldn't reach `/api/youtube/*` or the relay timed out waiting for Google. The listener stays alive, backs off 3s → 30s and retries the moment the browser fires `online`. Check your connection; if `/api/ready` reports `not_ready`, check the Vercel deployment's access to Google/Supabase. (A 401 shows as "YouTube access expired".) |
| `/api/ready` returns 503 `{"status":"not_ready"}` (or the deploy workflow rolls back) | `/api/health` still returns 200, so the process is up. Read `checks.env`: `missing` or `invalid` → fix `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel and redeploy. `checks.env: "ok"` with `checks.database: "unreachable"` → Supabase project paused/restoring, wrong URL/anon key, or network blocked; confirm the project is active, then rerun `npm run wait-for-health -- --base-url https://<your-domain>`. |
| Relay returns 503 `notConfigured` (log `"errorCode":"notConfigured"`) | Supabase env vars are missing on the deployment. Add them in Vercel and redeploy; `/api/ready` will also show `not_ready` with `env: "missing"`. |
| Log line `youtube.relay.rate_limit_unavailable` | The relay could not call `check_rate_limit()` and failed open. Run `supabase/migrations/0004_production_hardening.sql`, then `scripts/verify-sql-permissions.sql` in the SQL Editor and confirm every check is `PASS`. |
| `backup.yml` fails: `SUPABASE_DB_URL is required` / `BACKUP_ENCRYPTION_KEY is required` | Add both repository secrets under GitHub → Settings → Secrets and variables → Actions. Keep using the same `BACKUP_ENCRYPTION_KEY` — older backups can only be decrypted with the key that created them. |
| `backup.yml` fails: port 6543 / transaction pooler | `SUPABASE_DB_URL` must be the direct connection or Session pooler URI on port **5432**; `pg_dump` cannot run through the transaction pooler (6543). |
| Deploy workflow fails after logging "rolling back production" | The new build failed `/api/health` or `/api/ready` within 180 s and was rolled back to the previous deployment. Open the Actions log and the new deployment's Vercel logs, fix the readiness issue (usually env vars, paused Supabase or a bad build), then push again. If the rollback command itself failed, roll back manually in Vercel → Deployments. |
| Restore fails: `relation "profiles" already exists` | `scripts/restore-db.sh` uses plain `CREATE` statements and only restores into an **empty `public` schema**. Do not run it against a live project; use a verified drill database or intentionally clear/rebuild app tables for a same-project recovery. |
| Restore fails on `profiles_id_fkey` | `auth.users` is not part of the backup. Restore where the same auth user UUIDs already exist (normally the same Supabase project). For a new project, users must be recreated with identical UUIDs first; the automated restore test seeds stub auth rows from the dump. |
| `npm run test:e2e` fails: browser channel `msedge` not found | Install Microsoft Edge, or run `npx playwright install chromium` and then `PLAYWRIGHT_CHANNEL=chromium npm run test:e2e` (PowerShell: `$env:PLAYWRIGHT_CHANNEL="chromium"; npm run test:e2e`). Ports 3100 and 54321 must be free. |
| `npm run load-check` fails the health/ready P95 budget | Run from a network near your Vercel region; cold starts or small sample sizes can still skew results. Check Vercel → Logs for those requests' `http_request` lines (durationMs, status) and confirm `/api/ready` is 200. |
| `load-check` relay result is 401 or 429 | 401: `LOAD_CHECK_COOKIE` is stale — `sb-…-auth-token` or the HttpOnly `ab_yt_token` / `ab_yt_at` cookies expired; reconnect YouTube, copy a fresh Cookie header. 429: the 240 req/min per-user relay limit was hit — lower `--relay-samples` / `--concurrency`, wait for the window to reset. |
| Need to trace one request in Vercel logs | Copy `x-request-id` from the response (browser Network tab or monitor headers) and search Vercel → Logs for it. Relay lines also carry `path`, `status`, `durationMs` and `errorCode`. |
| OBS overlay stays "connecting" / never receives sounds after deploying private channels | Run `supabase/migrations/0004_production_hardening.sql`, make sure Realtime → Settings → **Allow public access** is OFF, then refresh the OBS Browser Source (policies are cached per connection). |
| "YouTube access expired" after ~1 hour | Expected — Google provider tokens last about an hour. Click **Reconnect YouTube** (in the banner, header or Settings). No commands or settings are lost. |
| OBS overlay shows nothing | Expected while idle — it is transparent. Click **Test Sound** in OBS Overlay Setup: you should see an "Overlay connected" toast. If you see a red "ApexBuddy overlay · …" notice, your key is invalid/rotated or the URL is incomplete — re-copy the URL. Use OBS's right-click → **Refresh cache of current page** after rotating keys. |
| Test Sound toast appears, but you hear nothing in your stream | Enable **Control audio via OBS** on the Browser Source; unmute the top bar / Settings; raise master or pad volume; check the source isn't muted in OBS **Audio Mixer**; make sure your desktop/stream mix includes the Browser Source. |
| Overlay stops working after switching scenes | Untick **Shutdown source when not visible** on the Browser Source (a reloaded source has to re-fetch config and re-subscribe). |
| Test feedback says the relay is offline | The dashboard lost its Realtime WebSocket. It reconnects automatically with backoff (and on `online`); check your internet connection and that the Supabase project is active (free projects pause when idle). |
| Local sounds don't play on the dashboard tab, but OBS works | Browser autoplay policy can block chat-triggered audio until the tab has received a click/tap. Click anywhere in the dashboard once (e.g. press a pad) and the last blocked sound retries. OBS's Browser Source is unaffected. |
| Chat command didn't fire even though it's in chat | Last-page backlog is skipped, so commands sent before the listener was live (or while it was reconnecting) are intentionally ignored. Also check the pad's sound + viewer cooldown, your board-wide viewer cooldown and global cooldown (the trigger feed's detail line names the active wait), and that the command is enabled. |
| Upload fails | Max 5 MB per file; allowed types are MP3, WAV, OGG, M4A, AAC, FLAC (and WebM audio). Check the `sounds` bucket exists (re-run the migration) and that you're signed in. |
| Direct URL command fails to play | The URL must be public HTTPS to the raw audio file and the host must allow hotlinking; some hosts (e.g. share pages) return HTML or block hotlinking. Upload the file instead. |
| Rotated overlay key — OBS silent | Copy the new URL from Overlay Setup into the Browser Source and refresh it. The old key is dead by design. |

---

## Credits

Design and build: ApexBuddy — Obsidian & Volt-Amber Studio. Fonts by Google Fonts (Space Grotesk, JetBrains Mono) via `next/font`; icons by Lucide.
