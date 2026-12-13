<p align="center">
  <img src="web/public/icons/icon.svg" width="128" alt="Samino logo">
</p>

<h1 align="center">Samino – Safe Mind Notes</h1>

<p align="center">
  A private journal and mental-health companion.<br>
  <a href="https://cplagens.github.io/samino/"><strong>Open the web app →</strong></a>
</p>

- Free notes with timestamp and mood; read-aloud
- Morning check-in: what can I look forward to, what am I grateful for, are my basic needs met
- Evening check-in: what went well today, what can I be proud of
- Trainings for safety and resilience
- Search, encrypted backup, Markdown export
- Everything stays on the device: no account, no tracking, no ads

Samino is a journal, not a medical product. If you are in crisis, contact your local emergency
number or a crisis line (in Germany: TelefonSeelsorge 0800 111 0 111).

## Web app

**<https://cplagens.github.io/samino/>** – Samino as an installable web app (PWA). It runs in the
browser on iPhone, iPad, Android and desktop, with no App Store, no account and no server that
sees your entries: the page is only delivered by GitHub Pages, everything you write is stored in
the browser on your own device. After the first visit it also works offline.

**Install**

Samino shows the right steps for your browser. In short:

- **iPhone / iPad:** open the link in **Safari**, tap *Share* → *Add to Home Screen*, and from then
  on open Samino only from that icon. In a normal Safari tab, Safari may delete a website's data
  after 7 days without use; an app on the Home Screen keeps it.
- **Android:** open the link in Chrome, tap the menu → *Install app* (or *Add to Home screen*).
- **Windows, macOS, Linux:** open the link in Chrome or Edge and choose *Install* in the address
  bar. Safari on the Mac: *File* → *Add to Dock*. Firefox on the computer cannot install web
  apps – there, Samino runs in a normal tab and backups matter even more.

**Keep your entries safe**

- Your entries exist only on the device where you wrote them. Uninstalling Samino (e.g. removing
  the icon from the Home Screen) or clearing the website data deletes them.
- Save an encrypted backup now and then (*Settings → Backup*) and keep the file somewhere safe,
  e.g. in your cloud drive. A backup can be restored on any device; it merges, nothing is
  overwritten.

Not (yet) in the web app: app lock, reminders, attachments.

## Development

Svelte 5 + TypeScript + Vite, source in [`web/`](web):

```sh
cd web
npm install
npm run dev     # http://localhost:5173
npm test
```

Details, limits and publishing: [docs/WEB.md](docs/WEB.md) ·
Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Plan: [docs/ROADMAP.md](docs/ROADMAP.md)

## License

Apache 2.0, see [LICENSE](LICENSE).
