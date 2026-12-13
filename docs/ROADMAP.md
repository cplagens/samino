# Samino – Roadmap

Each step is sized for one working session and ends with `scripts/check.sh` green and a commit.
Order: first the writing basics, then everything that protects the data (before anyone writes
real entries in a TestFlight build), then the mental-health routines, then system integration.

## Phase 0 – Foundation ✅

- [x] 0.1 Xcode project (iOS 26, Swift 6, SwiftData, synchronised folders, test target, scheme)
- [x] 0.2 Data model v1 with versioned schema; protected store directory
- [x] 0.3 App lock (Face ID/Touch ID/passcode), lock on background, privacy cover
- [x] 0.4 Journal: list grouped by day, editor (text, mood, editable timestamp), detail, delete
- [x] 0.5 Morning/evening check-ins incl. safety needs (yes/no) and mood
- [x] 0.6 Search over text and answers, filter by kind
- [x] 0.7 Read-aloud, share as text
- [x] 0.8 Trainings "Feeling safe" and "Resilience" (catalogue, mark exercise as done)
- [x] 0.9 Crisis help (Germany), disclaimer, German translation

## Phase 1 – Writing comfort

- [ ] 1.1 App icon + accent colour, launch look, empty states polished; run on a real device
- [ ] 1.2 Dictation: mic button in editor and check-in fields; `SpeechAnalyzer` on-device only,
      live transcript inserted at the cursor; permissions (mic, speech) with localised texts;
      graceful fallback when the language model is not installed
- [ ] 1.3 Images: `ImageStore` (protected files, JPEG/HEIC, thumbnails), `PhotosPicker` + camera,
      gallery in detail view, full-screen viewer, files deleted with the entry
- [ ] 1.4 Editor: autosave draft (no loss when the app is locked mid-edit), favourites, tags
      (schema v2 → first real migration + migration test)
- [ ] 1.5 Edit existing check-ins (answers editable after saving)

## Phase 2 – Protect the data

- [ ] 2.1 Lock options: grace period (immediately / 1 / 5 min), optional app PIN, Data Protection
      capability; setting "exclude from iCloud device backup" with clear warning
- [ ] 2.2 Encrypted backup & restore: `.samino` file (JSON + images, AES-GCM, PBKDF2 key from a
      passphrase), save via `fileExporter` (Files/iCloud Drive), restore = merge by id, never
      overwrite silently; reminder "last backup N days ago"; round-trip + wrong-passphrase tests
- [ ] 2.3 Export: PDF (nicely laid out, with images), Markdown, JSON; whole journal or date range;
      temp files removed after sharing
- [ ] 2.4 Privacy review (`/samino-review full`), `docs/privacy.md`

## Phase 3 – Mental-health routines

- [ ] 3.1 Reminders: morning/evening check-in times (local notifications, generic texts),
      notification action opens the check-in (after unlock)
- [ ] 3.2 Guided trainings: step-by-step player, breathing animation with timer, notes stored as
      `.training` entries, multi-day programmes with progress
- [ ] 3.3 Insights: mood chart (week/month), calendar with check-in days, gentle streaks,
      "your safety needs this month", list "what helped me" (from evening answers)
- [ ] 3.4 Own prompts: edit/hide prompts, custom check-in templates, random prompt of the day
- [ ] 3.5 Crisis help for more countries (by region), "my emergency contacts" and personal
      safety plan (warning signs, what helps, people to call)

## Phase 4 – System integration

- [ ] 4.1 App Intents / Shortcuts: "Start evening check-in", "New note" (open the app, no content
      in Siri)
- [ ] 4.2 Widgets / Control: start check-in, streak – never entry content
- [ ] 4.3 HealthKit State of Mind (opt-in): write mood from check-ins
- [ ] 4.4 Journaling Suggestions (opt-in) as inspiration for notes
- [ ] 4.5 iPad layout (`NavigationSplitView`)

## Phase 5 – Optional / later

- [ ] 5.1 iCloud sync across own devices (CloudKit private DB; evaluate encrypted fields) – opt-in
- [ ] 5.2 On-device reflection with Foundation Models (weekly summary, follow-up questions) –
      opt-in, clearly marked, never diagnostic
- [ ] 5.3 More languages (fr, es, it, nl, …)
- [ ] 5.4 Audio notes (voice memos as attachments)

## Web app – optional sync (design: [SYNC.md](SYNC.md))

- [x] W.1 Sync engine without network: entry encryption format, merge with tombstones, journal
  key wrapping, pairing check number, recovery code – tests with an in-memory fake cloud
- [ ] W.2 OneDrive adapter (Graph app folder, OAuth PKCE) + sign-in prototype on iPhone (Home
  Screen app), Android, Windows
- [ ] W.3 Google Drive adapter (`appDataFolder`)
- [ ] W.4 Device list, remove device with key rotation, recovery code sheet (save/print)
- [ ] W.5 Privacy note, README and CSP updated for opt-in sync

## Web app – attachments

Any file can be attached to a note; shown as a strip below the text (images as thumbnails, other
files as name + size). Encrypted in backup and sync like the entries.

- [ ] W.A1 Data: `Attachment` model (id, entryId, name, type, size, created; blob + image
  thumbnail), IndexedDB v3 `attachments` store with upgrade test; photos shrunk to ~2000 px and
  re-encoded (removes location and other metadata); size limit per file; deleting an entry
  deletes its attachments (with tombstones)
- [ ] W.A2 UI: add from files, camera, paste; strip in editor and detail view; image viewer;
  other files open via the share sheet ("open with") or download; delete behind a confirmation;
  storage use in Settings
- [ ] W.A3 Backup format with attachments (old backups stay readable, restore merges) and export
- [ ] W.A4 Sync: attachments as immutable sealed files `attachments/<id>` + tombstones (after W.2)

## Phase 6 – Release

- [ ] 6.1 Accessibility audit (VoiceOver, Dynamic Type, contrast)
- [ ] 6.2 App Store: privacy label "Data Not Collected", privacy policy URL, screenshots (de/en),
      description without medical claims (guideline 1.4.1), age rating
- [ ] 6.3 TestFlight beta, feedback round, 1.0
