# Optional sync – design proposal (web app)

Status: **decided**; the engine without network is built (`web/src/lib/sync/`, ROADMAP W.1). Goal: continue the journal on another device through a cloud the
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
- **Journal key** is never exported in plain form: in the cloud only wrapped, on the device a
  `CryptoKey` (it must be extractable for WebCrypto's `wrapKey`, so a device can wrap it for a new one).
- **Device wrapping** uses static ECDH between the approving device and the new device, so the key
  that went into the check number is the one that wrapped the journal key. A device stores its own
  copy *self-wrapped* (ECDH with itself) – the cloud cannot forge such a copy.
- **Recovery code:** 128 random bits plus a check byte, shown once as 28 characters in 7 groups
  (`K7QF-3MXA-…`, Crockford Base32; O/I/L are read as 0/1/1). Because it is fully random (not a passphrase
  someone chose), the wrapped copy in the cloud cannot be brute-forced – unlike a passphrase. It is
  only needed when no old device is left.

## User flows

**1. Turn on sync (first device)**
Settings → Sync → choose provider → sign in → Samino creates the journal key, uploads the
encrypted entries and shows the **recovery code** with "Save as file / Print / I wrote it down".
The user must type back the last group once to confirm (else they will lose it).

**2. Add a second device (the normal case – no typing of long codes)**
1. New device: Settings → Sync → same provider → sign in. Samino finds an existing journal and
   writes a *pairing request* (its public key and a commitment to a random nonce) to the cloud.
2. Old device (next time it opens, or "Check for new devices") answers with its public key and a
   nonce; the new device then reveals its nonce. Both show the same **6-digit check number**:
   "A new device wants to read your journal. Does it show **482 913**?" → *Yes, allow* / *No*.
3. On *Yes* on both devices, the old device wraps the journal key for the new device's public key.
   The new device unwraps it and syncs. Done.

The check number covers both public keys and both nonces. Because the new device commits to its
nonce before it sees the old device's, a cloud that swaps in its own key cannot search for a key
with the same number (1 in a million per try) – the usual commit-then-reveal trick for short codes.
Without the comparison, the cloud could do exactly that – the confirm step is the security, not
just UX. The new device confirms too, and only accepts a journal key wrapped by the key it compared.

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
  pairing/<id>.request|.answer|.reveal   pairing messages (deleted after use)
  entries/<random id>   AES-GCM(JK, entry JSON incl. updatedAt / deleted flag)
  sessions/<random id>  AES-GCM(JK, training session)
  attachments/<id>      AES-GCM(JK, attachment bytes) – immutable
  attachments/<id>.deleted   AES-GCM(JK, tombstone) – the content file is then removed
```

- One file per entry → small uploads, simple merge, no lost updates when two devices write.
- File names are random ids, so the provider sees only the number of files, their sizes and when
  they change (we say so in the privacy note). Padding to fixed size blocks hides the length roughly.
- Each file carries the journal id and its own id as AES-GCM *additional data*, so files cannot be
  swapped or replayed into another place unnoticed.
- **Merge:** per file the newer version wins (entry `updatedAt`, tombstone `deletedAt`); on a tie
  an entry beats a tombstone. Uploads are plain replaces (Google Drive has no conditional write);
  if two devices write at once, the next round compares again, so all devices converge. Files that
  cannot be opened are left alone and retried.
- Sync runs when the app opens, comes to the foreground and after saving (debounced) – web apps
  cannot sync in the background on iOS.

## Providers

| | Google Drive | Microsoft OneDrive | iCloud |
|---|---|---|---|
| API | Drive v3, `appDataFolder` (hidden app folder) | Graph, `special/approot` (Apps/Samino) | CloudKit JS (private database) |
| Scope | `drive.appdata` – only Samino's own folder | `Files.ReadWrite.AppFolder` | private DB of the user |
| What we must set up | OAuth client id in Google Cloud (free; verification for the scope) | App registration in Entra ID (free) | **Apple Developer Program (99 €/year)**, CloudKit container, Apple's CloudKit JS script |
| Login in the app | about every hour again (Google gives web apps no refresh token) – usually silent | refresh token for SPAs, about 24 h | Apple ID sign-in |

**Recommendation:** start with **OneDrive and Google Drive**. **iCloud** (CloudKit JS) needs the paid
Apple Developer Program; for now, the backup file in iCloud Drive (manual) stays the iCloud path.

## Risks to check first (prototype before building)

- **OAuth in a Home Screen web app on iOS:** the sign-in redirect must come back into the installed
  app, not into a Safari tab (which has separate storage). Test with both providers on a real
  iPhone before anything else; fallback is a popup window.
- **Content Security Policy** must allow the provider hosts (`connect-src` for
  `www.googleapis.com`, `graph.microsoft.com`, the login hosts). The rule "the built app cannot
  connect to any other server" becomes "only to the sync provider you turned on".
- **Rule and text changes:** README ("everything stays on the device"), privacy note and the
  project rules must describe sync honestly before release.

## Post-quantum plan

Entries and backups use only symmetric crypto (AES-GCM-256, HKDF, AES-KW, PBKDF2) and stay safe
against quantum computers. Two parts of the key handling do not:

- **Device wrapping** uses ECDH P-256. A future quantum computer could break it, and wrapped keys
  stored in the cloud today could be unwrapped later ("harvest now, decrypt later").
- **Recovery secret** has 128 bits, about 64 bits of security against Grover search.

Plan:
1. **Hybrid device wrapping:** each device also gets an ML-KEM-768 key pair. The wrapping key is
   `HKDF(ECDH shared secret ‖ ML-KEM shared secret)`: safe as long as either one holds. Web Crypto
   does not offer ML-KEM in all browsers yet; until it does, a small audited implementation is
   vendored (needs approval, as the runtime dependency rule is Svelte only).
2. **Recovery secret 256 bits** (longer code, or code plus file/QR).
3. **Key format version** in each `keys/*` file: v1 = ECDH only, v2 = hybrid. v1 stays readable;
   an approving device re-wraps v1 entries as v2. Migration tests are required.

Alternative without a new dependency: approve devices only through a secret shared by QR code
(HKDF → AES-KW), with no public-key step.

## Phases

1. Sync engine without network: encryption format, merge, key wrapping, pairing math – with tests
   (fake cloud in memory).
2. OneDrive adapter + sign-in prototype on iPhone, Android, Windows.
3. Google Drive adapter.
4. Device list, remove device / key rotation, recovery code sheet.

## Decisions (2026-12-13)

1. Sync is allowed as an **opt-in exception** to "no network calls": off by default, only to the
   provider the user turned on, end-to-end encrypted. README, privacy note and rules get updated
   when it ships.
2. Start with **OneDrive and Google Drive**; iCloud (CloudKit JS) only if ever needed.
3. The **recovery code is mandatory** when turning sync on (confirmed by typing back a group).
