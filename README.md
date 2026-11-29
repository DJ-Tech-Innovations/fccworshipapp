# P&W Lineup

An installable web app (PWA) that keeps the Praise & Worship team in sync on song lineups for Sunday Services, Sambang Gabi (Dec 14–23) and special events.

The existing Google Spreadsheet **"P&W Song Lineup + Database"** stays the database. The Worship Director can keep working in the formatted **Song Lineup** tab. Every edit made in the app is written back to the same yellow cells.

**Offline-first.** Everything is stored on each phone, so the app works with no internet. Whenever the phone is online it syncs automatically: when the app opens, a second after each change, and the moment the connection comes back. There's also a **Sync** button. Once someone signs in, the device stays signed in.

---

## 1. Architecture

```
 Phone / desktop (PWA)                        Vercel (Next.js 16, App Router)                 Google Sheet + Apps Script
┌──────────────────────────┐   fetch /api/*  ┌─────────────────────────────────────┐  batchGet ┌──────────────────────┐
│ React client components  │ ──────────────▶ │ Route Handlers (reads, JSON)        │ ────────▶ │ Events  (formulas)   │
│ Data + outbox on phone;  │                 │ Server Actions (writes, Zod-checked)│           │ Lineup  (formulas)   │
│ talks only on "Sync" tap │ ◀────────────── │        │                            │ ◀──────── │ Song Lineup (yellow  │
│ Service worker (Serwist) │   JSON          │        ▼                            │ batchUpdate│  input cells)        │
│ + localStorage copy      │                 │ lib/auth  (iron-session, roles)     │           │ Users, Availability  │
│   → works offline        │                 │ lib/db    (repository, the ONLY     │           │ Songs*               │
└──────────────────────────┘                 │            module that touches the  │           │ LoginThrottle* (hid.)│
                                             │            sheet) + "use cache" 30s │           └──────────────────────┘
                                             └─────────────────────────────────────┘            * created on first run
```

**How data moves**

- **Connection to the sheet.** The server reaches the spreadsheet through a small **Apps Script web app inside the sheet** (`google-apps-script/Code.gs`), protected by a shared secret. No Google Cloud project is needed. A Google Cloud service account still works as an alternative (see the end of Setup).
- **Sync (offline-first).** Each phone keeps the last downloaded lineups, songs and availability, plus an outbox of changes made on that phone. Screens show "last download + outbox", so edits appear instantly, even offline. Sync runs automatically whenever the phone is online (on open, after each change, on reconnect) or from the **Sync** button. Each sync:
  1. sends the outbox oldest-first, through the same permission-checked server actions;
  2. downloads the latest data;
  3. pre-loads the main pages and upcoming services into the service worker, so they open with no signal.

  If a lineup changed in the sheet since the phone last synced, that change is flagged for the user to choose **Use the sheet's version** or **Keep mine**.
- **Reads** use one `batchGet` of `Events` + `Lineup` (rendered values). The result is cached on the server for about 30s with `"use cache"` + `cacheTag`. Every write invalidates the cache, and each Sync forces fresh data.
- **Writes never touch formulas.** At runtime the app reads `Events`/`Lineup` with `valueRenderOption=FORMULA` and parses each `=IF('Song Lineup'!B11="","",'Song Lineup'!B11)`. That gives it a map of `(event, slot, field) → 'Song Lineup'!B11`. Song details and the worship leader are written to those yellow cells, and the formulas carry them back into the database tabs. Only plain-value columns (`status`, `slides_ready`, `updated_at`) are written in place.
- **Safety checks before every write:**
  1. Re-read the target cells together with the slot label in column A, the block header's date, and the event/slot id.
  2. If a label or id doesn't match (someone inserted or moved rows), rebuild the cell map from the formulas and retry once.
  3. If the current values differ from what the editor loaded, reject the save with *"Someone else edited this — reload to see the latest."*
- **New services** are created in **one `batchUpdate`**. It inserts rows above the "Salamat po!" footer, adds a gold month banner if that month is new, and pastes the format of the last existing block (`PASTE_FORMAT`, which includes the Key dropdown) along with its row heights and merges. It then appends the `Events` row and six `Lineup` rows. Their formulas are copied from the existing rows and pointed at the new cells.
- **Swapping the database** later means reimplementing `src/lib/db/index.ts` (same function signatures) on Postgres/Supabase. The UI and actions don't change.

## 2. Folder structure

```
src/
├─ proxy.ts                     Optimistic auth redirect (Next 16 "proxy" = middleware)
├─ app/
│  ├─ layout.tsx, globals.css   Fonts, theme tokens (navy/gold/cream), providers
│  ├─ manifest.ts, icon.png     PWA manifest + favicon
│  ├─ login/                    Role → name → PIN screens
│  ├─ offline/                  Precached offline fallback page
│  ├─ (app)/                    Signed-in area (session checked in layout)
│  │  ├─ page.tsx               Home: next service hero + upcoming
│  │  ├─ lineups/               Browser with year/month/type/date/song filters
│  │  ├─ events/[id]/           Detail: Lineup | Keys & chords | Lyrics tabs
│  │  ├─ events/[id]/edit/      Worship Leader editor (6 slots, publish, copy)
│  │  ├─ events/new/            Create single / special / bulk services
│  │  ├─ availability/          Per-event availability + team summary
│  │  ├─ songs/                 Song history (count, dates) + library
│  │  ├─ profile/               Theme, sign out
│  │  └─ admin/                 Users (add, deactivate, reset PIN) + song library (+ bulk import)
│  ├─ actions/                  Server Actions: auth, lineup, team, admin
│  └─ api/                      Route Handlers: events, songs, keys, availability,
│                               refresh (Sync), admin/users
├─ components/
│  ├─ ui/                       shadcn/ui (Base UI) primitives
│  ├─ app/                      Shell (sidebar + bottom tabs), sync pill, offline banner…
│  ├─ lineup/ editor/ availability/ auth/ views/
│  ├─ providers.tsx             Theme, TanStack Query (no auto-refetch), toasts, SW registration
│  └─ sync/                     Sync button, outbox panel, first-run download
├─ hooks/queries.ts             On-device data hooks (no auto-fetch), Sync + outbox hooks
├─ lib/offline/                 ops.ts (outbox: merge + apply), store.ts (on-device data), sync.ts (Sync button)
├─ lib/
│  ├─ db/                       ── Repository layer (Phase 1) ──
│  │  ├─ index.ts               Public API: getEvents, getEvent, getLineup, saveSlots,
│  │  │                         updateSlot, setWorshipLeader, publishEvent, setSlidesReady,
│  │  │                         createEvents, duplicateLineup, getSongs, upsertSong, …
│  │  ├─ formula.ts, a1.ts      Formula reference parser / retargeting, A1 helpers
│  │  ├─ cellmap.ts             FORMULA read → (event, field) → Song Lineup cell
│  │  ├─ lineup-writes.ts       Writes to yellow cells with conflict detection
│  │  ├─ append.ts              Pure planner for new blocks (banner, format, formulas)
│  │  ├─ events-create.ts       Loads layout + runs the one-batch append
│  │  ├─ cache.ts               "use cache" readers + tags + invalidate()
│  │  ├─ bootstrap.ts           Creates the Songs tab and seeds it from Lineup
│  │  └─ sheets.ts, parse.ts, table.ts, songs.ts, people.ts, schema.ts, types.ts
│  ├─ auth/                     iron-session cookie, DAL, permissions, rate limiting
│  ├─ music.ts, chordpro.ts     Transpose, capo hints, ChordPro parse/transpose
│  ├─ lyrics.ts                 Split lyrics into slides
│  ├─ validation.ts             Zod schemas for every server input
│  └─ time.ts                   Asia/Manila date helpers
└─ sw/sw.ts                     Serwist service worker (built to public/sw.js)
google-apps-script/  Code.gs + appsscript.json — paste into the sheet (Extensions → Apps Script)
scripts/  build-sw.mjs · generate-icons.mjs · seed-users.ts · users.example.json
tests/    formula, cell map, block append, offline outbox, music/ChordPro, time (Vitest)
```

### Bulk song import

**Admin → Songs → Import** adds many songs at once, from either:

- **An Excel (.xlsx) or CSV file.** The first sheet is used, and the first row must be the headings. **Template** downloads a CSV with the right headings.
- **The "Song Import" tab** in the spreadsheet (the app creates it automatically). Paste rows under the headings. They are imported **automatically on the next Sync** by an admin (or worship leader/media), or right away with **Import from tab**. Rows stay in the tab: `import_status` shows `imported <date>`, `updated <date>`, `already in library` or `skipped: <reason>`. Rows marked imported/updated/already in library are skipped next time; set a row's status to `pending` (or blank) to import it again.

The columns are the same as the song library: `title`, `artist`, `default_key`, `chords_url`, `lyrics`, `chordpro`. Friendly headings like "Song Title", "Key" or "Link" also work. Only the title is required. Defaults:

- A new song with no artist or key gets the most recent artist and the most used key from past lineups.
- Keys are matched to the sheet's Key list (`bb` → `Bb`).
- For songs already in the library (same title, any case), filled-in cells replace the library's values and blank cells keep them. Turn off **Update songs already in the library** to skip them instead.
- Repeated titles in one file are combined into one song.

### Phone reminders

Members get a phone notification **the evening before (7:00 PM)** and **the morning of (6:00 AM)** each service. It shows the service, the worship leader and the first songs, and tapping it opens the lineup. Nobody gets a reminder for a service they marked **Can't make it**.

- Each person turns reminders on in **Profile → Service reminders** (the phone asks for permission once). Signing out turns them off on that phone.
- **iPhone:** works only after **Share → Add to Home Screen** and opening the app from there (iOS 16.4+). Android and computers work in the browser.
- Phones are stored in the hidden **PushSubscriptions** tab; sent reminders in **ReminderLog** (so a retried run never sends twice).

**Setup (once):**

1. `npx web-push generate-vapid-keys`, then set in Vercel → Settings → Environment Variables:
   `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (your app URL, e.g. `https://your-app.vercel.app`) and `CRON_SECRET` (`openssl rand -hex 24`).
2. Redeploy. The two schedules in `vercel.json` (`0 11 * * *` and `0 22 * * *` UTC = 7 PM and 6 AM Manila) run `/api/cron/reminders`. On the Hobby plan a job may run up to an hour late.
3. On your phone: Profile → turn on **Service reminders** → **Send a test notification**.

Reminders only work in the deployed (production) app, because the service worker isn't registered by `npm run dev`.

## 3. Roles and permissions

Roles are managed by admins in **Admin → Roles** and stored in the hidden **Roles** tab. A role is a name, a colour, a choice of whether it shows on the "What is your role?" sign-in screen, and a set of permissions. The app starts with these four roles (all editable; only custom roles can be deleted, and only when nobody has them):

| | Worship Leader | Musician | Media | Admin |
|---|:-:|:-:|:-:|:-:|
| View lineups, history | ✅ | ✅ | ✅ | ✅ |
| Edit lineups, set worship leader, publish, create services | ✅ | – | – | ✅ |
| Own availability | ✅ | ✅ | ✅ | ✅ |
| Team availability summary | ✅ | – | – | ✅ |
| Mark slides ready | ✅ | – | ✅ | ✅ |
| Edit the song library (lyrics, chord charts, default keys) | ✅ | – | ✅ | ✅ |
| Delete songs, manage team & roles | – | – | – | ✅ |

Everyone can view lineups, songs and history. The **Admin** role always has every permission, so nobody can be locked out by editing roles. Permissions are enforced on the server (`src/lib/auth/permissions.ts`); the UI uses the same list only to hide controls.

Sessions are encrypted httpOnly cookies (iron-session). **Once signed in, a device stays signed in:** the cookie lasts a year and every Sync renews it. It only ends when the person signs out or an admin deactivates them; every request re-checks the user against the `Users` tab, so deactivation takes effect within about a minute.

PINs are hashed with bcrypt. Five wrong PINs within 15 minutes lock that account for 15 minutes; the counter is kept in the hidden `LoginThrottle` tab so it holds across serverless instances. There is also a per-IP limit.

---

## 4. Setup

### Prerequisites

- Node.js 22+
- A Google account that can edit the spreadsheet (the Apps Script runs as this account)
- A Vercel account (free Hobby works)

### Step 1 — Generate the secrets

```bash
cp .env.example .env.local
openssl rand -base64 36              # paste as GOOGLE_SCRIPT_SECRET
openssl rand -base64 48              # paste as SESSION_PASSWORD
```

### Step 2 — Connect the Google Sheet (Apps Script)

1. Open the spreadsheet → **Extensions → Apps Script**.
2. Delete what's in the editor. Paste all of **`google-apps-script/Code.gs`** from this project.
3. Replace the placeholder near the top with your `GOOGLE_SCRIPT_SECRET`:

   ```js
   const SECRET = "the-same-value-as-GOOGLE_SCRIPT_SECRET";
   ```

4. Click **Save**. In the toolbar's function dropdown pick **`authorize`**, then click **Run**.
   - Allow access when Google asks. If it says the app isn't verified, click **Advanced → Go to (project name)**.
   - The log should say *All good*. The script only uses the spreadsheet's built-in functions: no Google Cloud project, no APIs to enable, no extra **Services**.
5. Click **Deploy → New deployment**. Click the gear → **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then click **Deploy**.
6. Copy the **Web app URL** (it ends with `/exec`) into `GOOGLE_SCRIPT_URL` in `.env.local`.
   - Opening that URL in a browser should show `"version":3` and `"sheet":"ok"`.

If you change the script later, publish it with **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. That keeps the same URL.

Anyone with both the URL and the secret can read and change the sheet, so keep `.env.local` private and never commit it.

On first use the app creates the **Songs** tab (the song library, seeded with every song title already in `Lineup`) and the hidden app tabs (**LoginThrottle**, **Roles**, …). It never renames, hides or reformats existing tabs. If an older setup created **Songs** hidden, show it with **View → Hidden sheets → Songs**.

> The sheet's README tab says the Lineup formulas will be converted to plain values when the app goes live. **This app does not do that.** It keeps the formulas and writes to the yellow cells, so the Song Lineup tab stays the source of truth. You may want to update that README line.

### Step 3 — Seed the first users

```bash
cp scripts/users.example.json scripts/users.json   # edit names, roles, PINs
npm run seed:users -- scripts/users.json
rm scripts/users.json                              # it contains plain-text PINs
```

Include at least one `admin`. After that, the admin can add people, deactivate them and reset PINs from **Profile → Admin**. PINs are 4–6 digits; anything else must be a password of 8+ characters.

### Step 4 — Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests (formula parser, cell map, block append, music, time)
npm run typecheck && npm run lint
npm run build && npm start   # production build (also builds public/sw.js)
```

The service worker (offline pages) only runs in production builds (`npm run build && npm start`).

### Step 5 — Deploy to Vercel

1. Push the repo to GitHub, then in Vercel choose **Add New → Project** and import it. Vercel detects Next.js automatically.
2. In **Settings → Environment Variables**, add every variable from `.env.example` (Production + Preview).
3. Click **Deploy**.
4. Open the site on your phone:
   - **Android (Chrome):** menu → **Install app**.
   - **iPhone (Safari):** Share → **Add to Home Screen**, then open the app from the Home Screen.

### Alternative: a Google Cloud service account

Instead of the Apps Script you can use a service account:

1. Create a Google Cloud project and enable the **Google Sheets API**.
2. Create a service account and download a JSON key.
3. Share the spreadsheet with the service account's email as **Editor**.
4. Set `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (the key with its `\n` sequences), and leave the two `GOOGLE_SCRIPT_*` variables empty.

If both are set, the Apps Script is used.

### Offline and syncing

- **First sign-in:** the app downloads the lineups automatically if there's internet (or tap **Download now**). After that, everything is on the phone.
- **Automatic sync when online:** the app syncs when it opens, about a second after each change (quick edits are grouped), and as soon as a lost connection returns. Each sync sends this phone's changes to the sheet and downloads everyone else's, including edits made directly in Google Sheets.
- **Offline:** saving a lineup, publishing, availability, slides ready and song lyrics still work; changes wait on the phone and go up automatically when the connection returns. A badge next to **Sync** shows how many are waiting.
- **No notifications:** nobody is pinged; the latest data arrives with the next sync.
- **Conflicts:** if someone changed the same lineup in the meantime, tap the badge to choose **Use the sheet's version** or **Keep mine**.
- **Done services:** services whose date has passed show as **Done** and can't be edited.
- **Online-only tasks:** creating services and managing users change the sheet's layout or accounts directly, so they need internet.
- **Sign out** clears everything stored on the phone, including unsynced changes, so make sure the badge is gone first.

---

## 5. Configuration reference

| Variable | Required | Purpose |
|---|:-:|---|
| `GOOGLE_SCRIPT_URL` | ✅ | Web app URL of the Apps Script in the sheet (ends with `/exec`) |
| `GOOGLE_SCRIPT_SECRET` | ✅ | Shared secret; same value as `SECRET` in `Code.gs` (24+ chars) |
| `GOOGLE_SHEETS_SPREADSHEET_ID` / `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | alternative | Service-account connection instead of the Apps Script |
| `SESSION_PASSWORD` | ✅ | 32+ char secret that encrypts session cookies |
| `APP_URL` | optional | Public URL |

No secrets are hardcoded. PINs are never stored or logged in plain text.
