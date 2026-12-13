# Samino – Architecture

Samino ("Safe Mind Notes") is a private journal and mental-health companion, built as an
installable web app (PWA) in [`web/`](../web). Free notes, guided morning/evening check-ins, short
trainings for safety and resilience – everything stays on the device unless the user exports it
or turns on the optional, end-to-end encrypted sync ([SYNC.md](SYNC.md)).

Setup, code layout, limits and publishing: [WEB.md](WEB.md).

## 1. Principles

1. **Privacy by design.** No account, no own server, no analytics/ads/crash reporting, no
   third-party requests. A strict Content Security Policy keeps the built app from connecting to
   any other server; the only exception is the sync provider the user turned on.
2. **The diary must never be lost or leaked.** Versioned IndexedDB schema with upgrade steps
   (never a reset), encrypted backups that merge on restore, privacy cover in the background.
3. **Supportive, not clinical.** Samino is not a medical product. Prompts are kind; crisis help
   is always one tap away.
4. **Minimal dependencies.** The only runtime dependency is Svelte, which compiles away.

## 2. Tech stack

| Concern | Choice |
|---|---|
| Platform | Browser (PWA): iPhone/iPad Home Screen, Android, desktop |
| Language / UI | TypeScript, Svelte 5, built with Vite |
| Persistence | IndexedDB (`src/lib/db.ts`), `DB_VERSION` + upgrade steps |
| Offline | Service worker (`sw/sw.template.js`, file list + version written at build) |
| Encryption | Web Crypto: AES-GCM 256 for backups and sync, PBKDF2-SHA-256 from a passphrase |
| Read-aloud | Web Speech API (system voices) |
| Localisation | English source strings, German complete (informal "du"), `src/lib/i18n.ts` |
| Tests | Vitest (`web/tests`) |

## 3. Data model

```
JournalEntry                      PromptAnswer                 TrainingSession
  id: UUID string                   promptId: string (stable)    id, trainingId, exerciseId
  createdAt: ISO date (editable)    promptText: string           completedAt: ISO date
  updatedAt: ISO date               order: number                note: string
  kind: free|morning|evening|       text: string
        training                    checked: boolean | null
  title, body: string
  mood: 1…5 | null                Tombstone (deleted entry, for sync)
  isFavorite: boolean               id, deletedAt
  answers: PromptAnswer[]

Attachment (src/lib/attachments.ts; store `attachments`, index entryId; DB v3)
  id, entryId, name, type (MIME), size, created
  data: ArrayBuffer   thumbnail?: ArrayBuffer (JPEG, images)   width?, height?
  motionOf?: id of the photo whose Live Photo motion this video is
  Deleted attachments leave a Tombstone in `attachmentTombstones`.
```

- A check-in is a `JournalEntry` with `kind = morning/evening` and one `PromptAnswer` per prompt.
  The prompt text is copied into the answer so old entries stay readable when templates change.
- Prompt and training ids (`src/lib/content.ts`) are stored with answers – never rename one.
- Unknown values in a backup fall back to defaults (forward compatibility).
- Backup format version 2 (binary, `src/lib/backup.ts`): a JSON header line (format, version, KDF
  salt and rounds), then records `[u32 length][IV][AES-GCM ciphertext]`, each sealed with its index
  as additional data. Record 0 holds entries, training sessions and the attachment count; each
  further record holds one attachment (metadata, file, thumbnail), read one at a time. Version 1
  files (one JSON object, base64, no attachments) are no longer read. Restore adds an attachment when its id is unknown
  and its entry exists.
- Photos (JPEG/PNG/WebP/HEIC/HEIF/AVIF) are shrunk to 2000 px and re-encoded on the device (PNG stays
  PNG, the rest becomes JPEG), which drops EXIF metadata such as location; a photo the browser
  cannot decode is kept unchanged. Limit 25 MB per stored file. Deleting an entry (locally or via a
  synced tombstone) deletes its attachments in the same transaction, with tombstones.
- Live Photo motion: web pickers deliver only the still, so the user adds the photo together with
  the Live Photo saved as a video. A batch of exactly one image and one video is paired
  (`motionOf`); the strip hides the video, the viewer plays it on press-and-hold, and deleting the
  photo deletes its video.
- In the editor, added and removed attachments stay pending until Save (Cancel discards them).
- Sync (`syncAttachments`, after the entry round): each attachment is one immutable cloud file
  `attachments/<id>` (the backup's binary record, sealed with `sealBytes`); a delete writes a
  sealed tombstone `attachments/<id>.deleted` and removes the content file. A delete always wins.
  The listing alone decides what to transfer, so only missing attachments are downloaded, one at
  a time. An attachment arriving for an entry deleted here is turned into a tombstone.

## 4. Security model

| Threat | Measure |
|---|---|
| Someone looks at the screen / app switcher | Privacy cover while the app is in the background |
| Data sent somewhere | Strict CSP, no third-party code or requests |
| Backup file intercepted | AES-GCM 256, key via PBKDF2-SHA-256 (600,000 rounds, random salt); wrong passphrase → clean error |
| Browser deletes site data | Install to the Home Screen, persistent storage request, backup reminder after 7 days |
| Sync provider reads the journal | Entries sealed end-to-end before upload, random file names ([SYNC.md](SYNC.md)) |

Not yet: an app lock (planned as a PIN that encrypts the entries; Face ID is not available to web
apps).

## 5. Testing

- Vitest in `web/tests`: backup crypto and merge, database upgrades, model, translations, sync
  engine (in-memory fake cloud), OneDrive and Google Drive adapters and OAuth (fake endpoints).
- `npm run check` (svelte-check), `npm test`, `npm run build`; the GitHub workflow runs all three.
