# Samino – Safe Mind Notes

A private journal and mental-health companion for iPhone.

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

The same journal as an installable web app (PWA) in [`web/`](web): runs on iPhone and iPad from the
Home Screen without the App Store, works offline, keeps every entry on the device, encrypted backups.
Published for free on GitHub Pages. Details, limits and setup: [docs/WEB.md](docs/WEB.md).

Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Plan: [docs/ROADMAP.md](docs/ROADMAP.md)

## License

Apache 2.0, see [LICENSE](LICENSE).
