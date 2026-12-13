# Samino – Web app

Samino is an installable web app (PWA) in [`web/`](../web). It runs on iPhone, iPad, Android and
desktop browsers, needs no app store and no server: the host
only delivers static files, every entry stays in the browser storage of the device.

## What it does

- Journal: free notes with title, mood and editable time; list grouped by day; edit, delete
- Morning and evening check-ins (prompt ids are stable)
- Search over text and answers, filter by kind
- Trainings "Feeling safe" and "Resilience": mark exercises as done, write a training note
- Read-aloud (system voices) and share an entry as text
- Install hint that detects the browser (Safari/Chrome/Firefox on iOS, in-app browsers, Android
  Chrome/Samsung/Firefox, Mac Safari, desktop Chrome/Edge/Firefox) and shows matching steps; an
  "Install" button where the browser offers its own install dialog (Chrome, Edge)
- Help tab: what Samino is, a voluntary "buy me a coffee" link (PayPal, opens outside the app),
  crisis lines (Germany) one tap away, and the "not a medical product" notice
- Encrypted backup (`.samino`: AES-GCM 256, key from the passphrase via PBKDF2-SHA-256 with 600,000
  rounds) and restore that merges by id – nothing is deleted, an entry is only replaced by a newer
  version of itself; attachments are included (format version 2) and added on restore when unknown;
  unencrypted Markdown export, a ZIP with an `attachments/` folder when entries have attachments
- Backup reminder after 7 days, request for persistent storage
- Works offline (service worker), German and English (device language), light and dark mode
- Privacy cover while the app is in the background; strict Content Security Policy: the built app
  cannot connect to any other server

Not (yet) in the web app: app lock (Face ID is not available to web apps – a PIN that encrypts the
entries is the planned replacement), reminders (web apps cannot schedule local notifications; an
iOS Shortcuts automation that opens Samino at a set time works instead), attachments (planned,
see ROADMAP "Web app – attachments"), iCloud sync.

## Where the data lives – read this before real use

- **IndexedDB of the app's address (origin).** Entries belong to the exact origin, e.g.
  `https://cplagens.github.io`. If the app later moves to another address (own domain, other host),
  it starts empty there: export a backup first and restore it at the new address. Decide on the final
  address before anyone writes real entries.
- **Install from Safari via Share → "Add to Home Screen" and always open it from that icon.** Safari
  deletes website data after 7 days without use; Home Screen web apps are exempt and count only the
  days they are actually used.
- **Removing the Home Screen icon deletes the entries.**
- **iPhone and iPad have separate data** (no sync). A backup moves entries from one to the other.
- **Back up regularly** (Settings → Backup), e.g. to iCloud Drive. The app reminds after 7 days.

## Run locally

```sh
cd web
npm install
npm run dev        # http://localhost:5173
npm run check      # svelte-check (TypeScript)
npm test           # unit tests (backup crypto, merge, database, model, translations)
npm run build      # production build into web/dist
npm run preview    # serve web/dist (service worker active)
```

`npm run icons` renders the PNG icons from the SVGs in `web/icons-src` and `web/public/icons`
(needs `rsvg-convert`).

## Publish on GitHub Pages (free)

1. Repository **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Merge into `main`. The workflow [`.github/workflows/web.yml`](../.github/workflows/web.yml) checks,
   tests, builds and deploys `web/dist`.
3. The app is then at `https://cplagens.github.io/samino/`.

Any other static host works the same way (Cloudflare Pages: build command `npm run build`, root
directory `web`, output `dist`). All paths are relative and routes are hash-based (`#/journal`), so no
server configuration is needed.

## Code layout

```
web/
  index.html, public/          Entry page, manifest, icons
  sw/sw.template.js            Service worker; the build writes dist/sw.js with the file list + version
  src/
    App.svelte                 Router outlet, tab bar, privacy cover, update banner
    lib/
      model.ts                 Data model, grouping, plain text
      content.ts               Check-in prompts, trainings, moods, crisis lines (stable ids)
      db.ts                    IndexedDB (versioned schema, upgrade steps instead of resets)
      app.svelte.ts            App state, write-through to IndexedDB
      backup.ts                Encrypted backup format, validation, merge
      sync/                    Optional sync: keys, envelope, merge, engine; http (shared request/error layer); onedrive (Graph app folder adapter); gdrive (Drive `appDataFolder` adapter); oauth (PKCE sign-in for Microsoft, token flow for Google, token refresh); provider (offered providers from build-time client ids, device name)
      i18n.ts                  English source strings → German
      export.ts                Markdown export (ZIP with attachments)
      zip.ts                   Minimal ZIP writer (stored, UTF-8 names)
      router.svelte.ts, platform.ts, speech.svelte.ts, confirm.svelte.ts, update.svelte.ts
    views/                     One component per screen
    components/                Header, tab bar, mood picker, entry row, sheets, attachment strip/viewer
  tests/                       Vitest
```

Stack: Svelte 5 + TypeScript, built with Vite. The only runtime dependency is Svelte, which compiles
away; no analytics, no third-party requests.
