<p align="center">
  <img src="web/public/icons/icon.svg" width="128" alt="Samino logo">
</p>

<h1 align="center">Samino – Safe Mind Notes</h1>

<p align="center">
  A private journal and mental-health companion.<br>
  <a href="https://cplagens.github.io/samino/"><strong>Open the web app →</strong></a>
</p>

- Free notes with timestamp, mood, (soon) dictation and images; read-aloud
- Morning check-in: what can I look forward to, what am I grateful for, are my basic needs met
- Evening check-in: what went well today, what can I be proud of
- Trainings for safety and resilience
- App lock with Face ID, search, encrypted backup and export (planned)
- Everything stays on the device: no account, no tracking, no ads

Samino is a journal, not a medical product. If you are in crisis, contact your local emergency
number or a crisis line (in Germany: TelefonSeelsorge 0800 111 0 111).

## Build

Xcode 27, iOS 26 SDK. Open `Samino.xcodeproj`, choose your team under *Signing & Capabilities*,
run. `scripts/check.sh` builds and runs the tests on the simulator.

## Web app

**<https://cplagens.github.io/samino/>** – Samino as an installable web app (PWA). It runs in the
browser on iPhone, iPad, Android and desktop, with no App Store, no account and no server that
sees your entries: the page is only delivered by GitHub Pages, everything you write is stored in
the browser on your own device. After the first visit it also works offline.

**Install on iPhone or iPad**

1. Open the link above in **Safari**.
2. Tap *Share* and then *Add to Home Screen*.
3. From now on, open Samino only from that icon. In a normal Safari tab, Safari may delete the
   data of a website after 7 days without use; an app on the Home Screen keeps it.

**Keep your entries safe**

- Your entries exist only on this one device. Removing the icon from the Home Screen or clearing
  the website data deletes them.
- Save an encrypted backup now and then (*Settings → Backup*) and keep the file somewhere safe,
  e.g. in iCloud Drive. A backup can be restored on any device; it merges, nothing is overwritten.

**Android and Windows** work too: open the link in Chrome or Edge and choose *Install* (Samino
shows the right steps for your browser). Firefox on the computer cannot install web apps – there,
Samino runs in a normal tab and backups matter even more.

Not (yet) in the web app: app lock with Face ID, reminders, images. The source is in
[`web/`](web); details, limits and setup: [docs/WEB.md](docs/WEB.md).

Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Plan: [docs/ROADMAP.md](docs/ROADMAP.md)

## License

Apache 2.0, see [LICENSE](LICENSE).
