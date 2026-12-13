# Samino – Roadmap

Plan for the web app ([`web/`](../web)). Each step is sized for one working session and ends with
`npm run check`, `npm test` and `npm run build` green and a commit.

## Web app – foundation ✅

- [x] Journal (notes with mood and editable time), morning/evening check-ins, search, trainings
- [x] Read-aloud, share as text, crisis help (Germany), German translation
- [x] Encrypted backup and merging restore, Markdown export, backup reminder
- [x] Offline (service worker), install hint, GitHub Pages deployment

## Web app – optional sync (design: [SYNC.md](SYNC.md))

- [x] W.1 Sync engine without network: entry encryption format, merge with tombstones, journal
  key wrapping, pairing check number, recovery code – tests with an in-memory fake cloud
- [ ] W.2 OneDrive adapter (Graph app folder, OAuth PKCE) + sign-in prototype on iPhone (Home
  Screen app), Android, Windows
- [ ] W.3 Google Drive adapter (`appDataFolder`) – built (token flow, provider choice); open: Google
  Cloud OAuth client + test on the phone
- [ ] W.4 Device list, remove device with key rotation, recovery code sheet (save/print)
- [ ] W.5 Privacy note, README and CSP updated for opt-in sync
- [ ] W.6 Post-quantum key wrapping (design: [SYNC.md](SYNC.md#post-quantum-plan)): hybrid
  ML-KEM-768 + ECDH P-256 for device wrappings, 256-bit recovery secret, versioned key format
  (old wrappings stay readable, re-wrapped on next approval)

## Web app – attachments

Any file can be attached to a note; shown as a strip below the text (images as thumbnails, other
files as name + size). Encrypted in backup and sync like the entries.

- [x] W.A1 Data: `Attachment` model (id, entryId, name, type, size, created; blob + image
  thumbnail), IndexedDB v3 `attachments` store with upgrade test; photos shrunk to ~2000 px and
  re-encoded (removes location and other metadata); size limit per file; deleting an entry
  deletes its attachments (with tombstones)
- [x] W.A2 UI: add from files, camera, paste; strip in editor and detail view; image viewer;
  other files open via the share sheet ("open with") or download; delete behind a confirmation;
  storage use in Settings; Live Photo motion: a photo and a short video added together (the user
  saves the Live Photo as a video in Photos, since web pickers deliver only the still) are paired
  and the video plays on press-and-hold of the photo
- [x] W.A3 Backup format with attachments (old backups stay readable, restore merges) and export
- [ ] W.A4 Sync: attachments as immutable sealed files `attachments/<id>` + tombstones – built;
  Google Drive sends files over 4 MB as a chunked resumable upload; open: test on devices

## Later

- [ ] App lock: PIN that encrypts the entries
- [ ] Insights: mood chart, calendar with check-in days, gentle streaks
- [ ] Own prompts and check-in templates
- [ ] Crisis help for more countries, personal safety plan
- [ ] More languages
- [ ] Accessibility audit (screen readers, text size, contrast)
