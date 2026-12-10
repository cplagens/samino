# Samino – Architecture

Samino ("Safe Mind Notes") is a private journal and mental-health companion for iPhone.
Free notes, guided morning/evening check-ins, short trainings for safety and resilience –
everything stays on the device unless the user exports it.

## 1. Principles

1. **Privacy by design.** No account, no server, no analytics/ads/crash SDKs, no network access
   at all in v1. Speech recognition, read-aloud and (later) AI run on-device only.
2. **The diary must never be lost or leaked.** Versioned schema with migrations (never a reset),
   encrypted backups, app lock, file protection, privacy cover in the app switcher.
3. **Supportive, not clinical.** Samino is not a medical product. Prompts are kind; streaks
   encourage and never punish; crisis help is always one tap away (even on the lock screen).
4. **Apple frameworks only.** No third-party dependencies; fewer supply-chain and privacy risks.

## 2. Tech stack

| Concern | Choice |
|---|---|
| Platform | iOS 26+, iPhone first (iPad works, gets its own layout later) |
| Language | Swift 6, strict concurrency, default actor isolation `MainActor` |
| UI | SwiftUI (`TabView` with `Tab`, `NavigationStack`, `Form`) |
| Persistence | SwiftData, `VersionedSchema` + `SchemaMigrationPlan` |
| App lock | LocalAuthentication (`.deviceOwnerAuthentication`: Face ID/Touch ID → device passcode) |
| Encryption | Data Protection (`.complete`) for store + media; CryptoKit AES-GCM for backups |
| Dictation | Speech framework, `SpeechAnalyzer`/`SpeechTranscriber` (on-device) |
| Read-aloud | `AVSpeechSynthesizer` |
| Images | `PhotosPicker`, camera via `UIImagePickerController` wrapper, ImageIO thumbnails |
| Export | PDF (`ImageRenderer`/`UIGraphicsPDFRenderer`), Markdown, JSON; `ShareLink`/`fileExporter` |
| Reminders | UserNotifications (local only) |
| Charts | Swift Charts (mood over time) |
| Tests | Swift Testing (`SaminoTests`, hosted in the app) |
| Localisation | String Catalogs; development language English, German complete (informal "du") |

Project file: Xcode 27 format (`Samino.xcodeproj/project.xcproj`, JSON-like). The `Samino/` and
`SaminoTests/` folders are *synchronised folders*: every file in them belongs to the target, no
project edit needed when adding files.

## 3. Code layout

```
Samino/
  App/                 SaminoApp (container, environment), RootView (lock gate, privacy cover, tabs),
                       PreviewData (fictional sample data for previews)
  Core/
    Models/            @Model types + small value enums (EntryKind, Mood, AttachmentKind)
    Persistence/       Schema versions, migration plan, container factory, AppDirectories
    Security/          AppLock; later: Keychain, BackupCrypto
    Speech/            ReadAloud; later: Dictation
    Media/             (step 1.3) ImageStore: save/load/thumbnail/delete protected image files
    Export/            (step 2.3) Markdown/PDF/JSON renderers
    Backup/            (step 2.2) encrypted archive write/read
    Notifications/     (step 3.1) reminder scheduling
  Features/
    CheckIn/           CheckInTemplate (prompt content), CheckInHomeView ("Today"), CheckInFlowView
    Journal/           JournalListView, EntryDetailView, EntryEditorView
    Search/            SearchView + SearchResultsPredicate
    Trainings/         TrainingCatalog (content), TrainingsView, TrainingDetailView
    Insights/          (step 3.3) mood chart, calendar, streaks
    Settings/          SettingsView
    Help/              CrisisHelpView
  Resources/           Assets, Localizable.xcstrings, InfoPlist.xcstrings
SaminoTests/           Swift Testing tests
scripts/               check.sh (build + tests + missing translations), l10n_missing.py
```

Rules of thumb:
- **Features** are SwiftUI views; they read with `@Query` and write through `modelContext`.
  When a screen gets real logic (validation, multi-step flows, async work), it gets an
  `@Observable` model next to the view – not before.
- **Core** has no SwiftUI views. Services are small `@Observable` classes or enums with static
  functions, injected via `.environment(...)` where views need them.
- **Content** (prompts, trainings) is Swift data with `LocalizedStringResource`, so it is
  translated through the String Catalog and type-checked. Ids are stable strings and are
  stored with answers – never rename an existing id.

## 4. Data model (schema v1)

```
JournalEntry                      PromptAnswer                 Attachment
  id: UUID                          promptID: String             id: UUID
  createdAt: Date  (editable)       promptText: String           kindRaw: "image" | "audio"
  updatedAt: Date                   order: Int                   fileName: String
  kindRaw: free|morning|evening|    text: String                 createdAt: Date
           training                 checked: Bool?  (yes/no)     entry → JournalEntry
  title, body: String               entry → JournalEntry
  mood: Int? (1…5)
  isFavorite: Bool                TrainingSession
  searchText: String (lower-cased   trainingID, exerciseID: String
     title+body+answers)            completedAt: Date, note: String
  answers  ⇢ [PromptAnswer]  cascade
  attachments ⇢ [Attachment] cascade
```

- Enums are stored as raw strings (`kindRaw`) so predicates can filter on them; unknown values
  fall back to a default (forward compatibility with newer backups).
- A check-in is a `JournalEntry` with `kind = .morning/.evening` and one `PromptAnswer` per
  prompt. The prompt text is copied into the answer so old entries stay readable when templates
  change.
- All properties have defaults and relationships are optional → CloudKit-compatible if sync is
  ever added (step 5.1).
- **Search**: `searchText` is a denormalised lower-cased copy; `refreshSearchText()` must be
  called after every edit. Search runs as a store predicate (`localizedStandardContains`).
- **Migrations**: model change → `SaminoSchemaV2` (nested copies of the changed models) +
  `MigrationStage.lightweight/custom` in `SaminoMigrationPlan`. Never delete the store on error.

## 5. Security model

| Threat | Measure |
|---|---|
| Someone picks up the unlocked phone | App lock on every return from background (Face ID/Touch ID, passcode fallback) |
| App switcher / screenshots of content | Privacy cover whenever `scenePhase != .active` |
| Device stolen while locked | Store + media in directories with `FileProtectionType.complete` (encrypted with the device key, unreadable while locked) |
| Backup file intercepted | Backup = archive encrypted with AES-GCM; key derived from a user passphrase (PBKDF2-SHA256, ≥ 600 000 rounds, random salt); header with format version; wrong passphrase → clean error |
| Data in iCloud device backup | Included by default (iOS encrypts it; end-to-end with Advanced Data Protection). Setting to exclude the store (`isExcludedFromBackup`) – then the Samino backup is the only copy, the UI says so |
| Leaks via system features | No entry text in notifications, widgets, Spotlight, logs, Siri donations |
| No device passcode | Lock cannot work; Settings shows a hint |

Later (step 2.1): optional app-specific PIN in addition to device authentication, grace period
setting, "Data Protection" capability (`NSFileProtectionComplete` as app default).

## 6. Feature map

| Brainstorm feature | Where | Step |
|---|---|---|
| Text | `EntryEditorView`, `JournalEntry.body` | done (0) |
| Timestamp | `createdAt`, editable in editor | done (0) |
| Password / Face ID | `AppLock`, `RootView` | done (0), options 2.1 |
| Search | `SearchView`, `searchText` | done (0), filters 3.4 |
| Read-aloud | `ReadAloud` | done (0) |
| Morning check-in (look forward, grateful, safety needs) | `CheckInTemplate.morning` | done (0) |
| Evening check-in (went well, proud, did well, great job) | `CheckInTemplate.evening` | done (0) |
| Trainings (safety, resilience) | `TrainingCatalog` | basic (0), guided 3.2 |
| Dictation | `Core/Speech/Dictation` | 1.2 |
| Images | `Core/Media/ImageStore`, `Attachment` | 1.3 |
| Encrypted backup | `Core/Backup` | 2.2 |
| Export | `Core/Export` | 2.3 |
| Additional: reminders, mood insights, streaks, crisis help, privacy cover, widgets, Shortcuts, State of Mind, on-device AI reflection | see `docs/ROADMAP.md` | 3–5 |

## 7. Testing

- Swift Testing in `SaminoTests` (hosted in the app, so SwiftData and `@testable import` work).
- Store tests use `Persistence.makeContainer(inMemory: true)`.
- Test what can break silently: template/training ids unique, search predicate, `searchText`,
  migrations (once v2 exists: open a v1 fixture store), backup round-trip and wrong passphrase,
  export formatting.
- `scripts/check.sh` runs build + tests + missing-translation check with a short summary.
