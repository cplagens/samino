# Optional sync – design proposal (web app)

Status: **decided, not built yet** (see Decisions). Goal: continue the journal on another device through a cloud the
user already has (Google Drive, Microsoft OneDrive, iCloud), without anyone but the user being able
to read the entries – not the cloud provider, not us.

## Principles

- **Off by default, opt-in per device.** Without sync, Samino stays exactly as it is: no network.
- **End-to-end encrypted.** The cloud only stores ciphertext and random file names. Keys never
  leave a device unencrypted, and never in a form the provider could brute-force.
- **No server of our own.** The app talks directly to the provider's API with the user's own login
  (OAuth with PKCE, written with `fetch` – no Google/Microsoft SDK).
- **Never lose a diary.** Sync only merges (same rules as restore: newest version of an entry wins,
  deletes are tombstones, nothing is overwritten silently). Backups keep working on their own.

## Keys

```
Journal key (JK)  random AES-GCM 256, one per journal, encrypts every entry
  ├─ wrapped per device:   ECDH P-256 (device key pair) → HKDF → AES-KW   → cloud: keys/<deviceId>
  └─ wrapped for recovery: recovery code (128 bit random) → HKDF → AES-KW  → cloud: keys/recovery
```

- **Device key pair:** created on the device with WebCrypto, private key stored in IndexedDB as a
  *non-extractable* `CryptoKey` – script on the page can use it, but nobody can export it.
- **Journal key** is held only in memory or as a non-extractable key on the device; in the cloud
  only in wrapped form.
- **Recovery code:** 128 random bits shown once as 26 characters in groups
  (`K7QF-3MXA-…`, Crockford Base32 with checksum). Because it is fully random (not a passphrase
  someone chose), the wrapped copy in the cloud cannot be brute-forced – unlike a passphrase. It is
  only needed when no old device is left.

## User flows

**1. Turn on sync (first device)**
Settings → Sync → choose provider → sign in → Samino creates the journal key, uploads the
encrypted entries and shows the **recovery code** with "Save as file / Print / I wrote it down".
The user must type back the last group once to confirm (else they will lose it).

**2. Add a second device (the normal case – no typing of long codes)**
1. New device: Settings → Sync → same provider → sign in. Samino finds an existing journal and
   writes a *pairing request* (its public key) to the cloud. It shows a **6-digit check number**.
2. Old device (next time it opens, or "Check for new devices"): "A new device wants to read your
   journal. Does it show **482 913**?" → *Yes, allow* / *No*.
3. On *Yes*, the old device wraps the journal key for the new device's public key. The new device
   unwraps it and syncs. Done.

The check number is derived from both public keys (like Signal's safety number), so a cloud that
swaps in its own key is detected. Without the comparison, the cloud could do exactly that – the
confirm step is the security, not just UX.

**3. No old device at hand** → "Use recovery code instead" → type the code (or scan its QR from the
printed sheet) → the new device unwraps the journal key from `keys/recovery`.

**4. Remove a device (lost phone)**
Settings → Sync → Devices → Remove. Samino creates a **new journal key**, re-encrypts the entries,
wraps it for the remaining devices and the recovery code, deletes the old wrappings. The removed
device can no longer read anything new. (Entries it already had stay on it – say so honestly.)

**5. Turn off sync on a device** – entries stay on the device; optional "also delete the journal
from the cloud" behind a confirmation.

## Data in the cloud

One app folder per provider, invisible in the normal file view where possible:

```
samino/
  journal.json          version, journal id, created – no content
  keys/<deviceId>       wrapped JK + device name (encrypted) + public key
  keys/recovery         wrapped JK
  pairing/<requestId>   public key of a device waiting for approval (deleted after use)
  entries/<random id>   AES-GCM(JK, entry JSON incl. updatedAt / deleted flag)
  sessions/<random id>  AES-GCM(JK, training session)
```

- One file per entry → small uploads, simple merge, no lost updates when two devices write.
- File names are random ids, so the provider sees only the number of files, their sizes and when
  they change (we say so in the privacy note). Padding to fixed size blocks hides the length roughly.
- Each file carries the journal id and its own id as AES-GCM *additional data*, so files cannot be
  swapped or replayed into another place unnoticed.
- Sync runs when the app opens, comes to the foreground and after saving (debounced) – web apps
  cannot sync in the background on iOS.

## Providers

| | Google Drive | Microsoft OneDrive | iCloud |
|---|---|---|---|
| API | Drive v3, `appDataFolder` (hidden app folder) | Graph, `special/approot` (Apps/Samino) | CloudKit JS (private database) |
| Scope | `drive.appdata` – only Samino's own folder | `Files.ReadWrite.AppFolder` | private DB of the user |
| What we must set up | OAuth client id in Google Cloud (free; verification for the scope) | App registration in Entra ID (free) | **Apple Developer Program (99 €/year)**, CloudKit container, Apple's CloudKit JS script |
| Login in the app | about every hour again (Google gives web apps no refresh token) – usually silent | refresh token for SPAs, about 24 h | Apple ID sign-in |

**Recommendation:** start with **OneDrive and Google Drive**. **iCloud** only with the native iOS app
(CloudKit there is free with the developer account and needs no sign-in); for the web app on
iPhone, the existing backup file in iCloud Drive (manual) stays the iCloud path.

## Risks to check first (prototype before building)

- **OAuth in a Home Screen web app on iOS:** the sign-in redirect must come back into the installed
  app, not into a Safari tab (which has separate storage). Test with both providers on a real
  iPhone before anything else; fallback is a popup window.
- **Content Security Policy** must allow the provider hosts (`connect-src` for
  `www.googleapis.com`, `graph.microsoft.com`, the login hosts). The rule "the built app cannot
  connect to any other server" becomes "only to the sync provider you turned on".
- **Rule and text changes:** README ("everything stays on the device"), privacy note and the
  project rules must describe sync honestly before release.

## Phases

1. Sync engine without network: encryption format, merge, key wrapping, pairing math – with tests
   (fake cloud in memory).
2. OneDrive adapter + sign-in prototype on iPhone, Android, Windows.
3. Google Drive adapter.
4. Device list, remove device / key rotation, recovery code sheet.
5. Native iOS app: CloudKit with the same format.

## Decisions (2026-12-13)

1. Sync is allowed as an **opt-in exception** to "no network calls": off by default, only to the
   provider the user turned on, end-to-end encrypted. README, privacy note and rules get updated
   when it ships.
2. Start with **OneDrive and Google Drive**; iCloud later in the native iOS app (CloudKit).
3. The **recovery code is mandatory** when turning sync on (confirmed by typing back a group).
