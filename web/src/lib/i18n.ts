// Development language English, German complete (informal "du").
// Keys are the English source strings. tests/i18n.test.ts fails when a string passed to t() has no German text.

export type Lang = 'de' | 'en';

export function detectLang(languages: readonly string[] = navigator.languages ?? [navigator.language]): Lang {
  const first = (languages[0] ?? 'en').toLowerCase();
  return first.startsWith('de') ? 'de' : 'en';
}

export const de: Record<string, string> = {
  // Tabs and navigation
  Today: 'Heute',
  Journal: 'Tagebuch',
  Trainings: 'Trainings',
  Search: 'Suche',
  Settings: 'Einstellungen',
  Help: 'Hilfe',
  Back: 'Zurück',
  Cancel: 'Abbrechen',
  Save: 'Sichern',
  Delete: 'Löschen',
  Edit: 'Bearbeiten',
  Done: 'Erledigt',
  Yes: 'Ja',
  No: 'Nein',
  Now: 'Jetzt',

  // Entry kinds and moods
  Note: 'Notiz',
  'Morning check-in': 'Morgen-Check-in',
  'Evening check-in': 'Abend-Check-in',
  Training: 'Training',
  'Very low': 'Sehr schlecht',
  Low: 'Schlecht',
  Okay: 'Okay',
  Good: 'Gut',
  'Very good': 'Sehr gut',
  'How do I feel?': 'Wie fühle ich mich?',

  // Check-ins
  'Start the day with a moment for yourself.': 'Beginne den Tag mit einem Moment für dich.',
  'Look back on what went well today.': 'Schau zurück auf das, was heute gut gelaufen ist.',
  'I am safe': 'Ich bin sicher',
  'What went well': 'Was gut gelungen ist',
  'What can I look forward to today?': 'Worauf kann ich mich heute freuen?',
  'What can I be grateful for?': 'Wofür kann ich dankbar sein?',
  'Do I have enough to eat?': 'Habe ich genug zu essen?',
  'Am I safe where I am?': 'Bin ich sicher, wo ich bin?',
  'Do I have a place to sleep?': 'Habe ich einen Schlafplatz?',
  'Am I free of pain?': 'Bin ich frei von Schmerzen?',
  'What went well for me today?': 'Was ist mir heute gut gelungen?',
  'I can be proud of myself because…': 'Ich kann stolz auf mich sein, aus folgendem Grund …',
  'This is something I did really well:': 'Das habe ich richtig gut gemacht:',
  'I did a great job at…': 'Das habe ich klasse gemacht:',
  'Your answer': 'Deine Antwort',
  'Anything else?': 'Sonst noch etwas?',

  // Journal
  'No entries yet': 'Noch keine Einträge',
  'Write your first note or start a check-in.': 'Schreib deine erste Notiz oder starte einen Check-in.',
  'New entry': 'Neuer Eintrag',
  'Edit entry': 'Eintrag bearbeiten',
  'Title (optional)': 'Titel (optional)',
  'What is on your mind?': 'Was beschäftigt dich?',
  Time: 'Zeitpunkt',
  'Read aloud': 'Vorlesen',
  'Stop reading': 'Vorlesen stoppen',
  'Share as text': 'Als Text teilen',
  'Delete this entry?': 'Diesen Eintrag löschen?',
  'Entry not found': 'Eintrag nicht gefunden',
  'Discard your changes?': 'Änderungen verwerfen?',
  Discard: 'Verwerfen',

  // Search
  'Search entries': 'Einträge durchsuchen',
  'How to search': 'So kannst du suchen',
  'Words: finds notes and check-in answers that contain all words, e.g. “walk sun”.':
    'Wörter: findet Notizen und Check-in-Antworten, die alle Wörter enthalten, z. B. „Spaziergang Sonne“.',
  'Date: a day like 13.12.2026 or 13.12., a month like 2026-12 or a year like 2026.':
    'Datum: ein Tag wie 13.12.2026 oder 13.12., ein Monat wie 2026-12 oder ein Jahr wie 2026.',
  'Month or weekday: e.g. “December” or “Sunday”.': 'Monat oder Wochentag: z. B. „Dezember“ oder „Sonntag“.',
  'Combine them, e.g. “December sun”, and tap a type to show only notes or check-ins.':
    'Kombinieren geht auch, z. B. „Dezember Sonne“. Tippe auf eine Art, um nur Notizen oder Check-ins zu zeigen.',
  All: 'Alle',
  'No results': 'Keine Treffer',

  // Trainings
  Exercises: 'Übungen',
  'Feeling safe': 'Sicherheit',
  'Exercises that help your body and mind notice: right now I am safe.':
    'Übungen, die Körper und Geist spüren lassen: Gerade jetzt bin ich sicher.',
  Resilience: 'Resilienz',
  'Strengthen what helps you cope with difficult times.': 'Stärke, was dir durch schwierige Zeiten hilft.',
  '5-4-3-2-1 grounding': '5-4-3-2-1-Erdung',
  'Name 5 things you see, 4 you can touch, 3 you hear, 2 you smell and 1 you taste.':
    'Nenne 5 Dinge, die du siehst, 4, die du berühren kannst, 3, die du hörst, 2, die du riechst, und 1, das du schmeckst.',
  'My safe place': 'Mein sicherer Ort',
  'Imagine a place where you feel completely safe. Describe it in as much detail as you can.':
    'Stell dir einen Ort vor, an dem du dich vollkommen sicher fühlst. Beschreib ihn so genau wie möglich.',
  'Basic needs check': 'Check der Grundbedürfnisse',
  'Go through food, shelter, sleep and pain. Write down what is already taken care of today.':
    'Geh Essen, Wohnen, Schlaf und Schmerzen durch. Schreib auf, was heute schon gesichert ist.',
  'Three good things': 'Drei gute Dinge',
  'Write down three things that went well today and why they happened.':
    'Schreib drei Dinge auf, die heute gut gelaufen sind, und warum.',
  'My strengths': 'Meine Stärken',
  'Remember a difficult situation you got through. Which of your strengths helped you?':
    'Erinnere dich an eine schwierige Situation, die du gemeistert hast. Welche deiner Stärken hat dir geholfen?',
  'Box breathing': 'Box-Atmung',
  'Breathe in for 4 seconds, hold for 4, breathe out for 4, hold for 4. Repeat for a few minutes.':
    'Atme 4 Sekunden ein, halte 4 Sekunden, atme 4 Sekunden aus, halte 4 Sekunden. Wiederhole das ein paar Minuten lang.',
  '{n} min': '{n} Min.',
  'Done {n}×': '{n}× gemacht',
  'Mark as done': 'Als erledigt markieren',
  'Write a note': 'Notiz schreiben',

  // Crisis help
  'Help in a crisis': 'Hilfe in der Krise',
  'Phone numbers for quick help in Germany.': 'Telefonnummern für schnelle Hilfe in Deutschland.',
  'If you are in danger or thinking about hurting yourself, please reach out now. You are not alone.':
    'Wenn du in Gefahr bist oder daran denkst, dir etwas anzutun, hol dir bitte jetzt Hilfe. Du bist nicht allein.',
  Emergency: 'Notruf',
  'Acute danger to life': 'Akute Lebensgefahr',
  TelefonSeelsorge: 'TelefonSeelsorge',
  'Free, anonymous, 24/7': 'Kostenlos, anonym, rund um die Uhr',
  'Nummer gegen Kummer': 'Nummer gegen Kummer',
  'For children and young people': 'Für Kinder und Jugendliche',
  'Samino is a journal, not a medical product. It does not replace therapy or medical advice.':
    'Samino ist ein Tagebuch, kein Medizinprodukt. Es ersetzt keine Therapie und keinen ärztlichen Rat.',

  // Settings, storage, install
  About: 'Über Samino',
  Version: 'Version',
  'Check for updates': 'Nach Updates suchen',
  'Checking …': 'Wird geprüft …',
  'Up to date': 'Aktuell',
  'New version is loading …': 'Neue Version wird geladen …',
  'Not possible right now': 'Gerade nicht möglich',
  'Samino is a private journal for your mind: free notes, a morning and an evening check-in, and short trainings for safety and resilience.':
    'Samino ist ein privates Tagebuch für deinen Kopf: freie Notizen, ein Morgen- und ein Abend-Check-in und kurze Trainings für Sicherheit und Widerstandskraft.',
  'Your entries stay on this device. No account, no tracking, no ads. Save a backup now and then in Settings, so nothing gets lost.':
    'Deine Einträge bleiben auf diesem Gerät. Kein Konto, kein Tracking, keine Werbung. Sichere ab und zu ein Backup in den Einstellungen, damit nichts verloren geht.',
  'Support Samino': 'Samino unterstützen',
  'Buy me a coffee': 'Spendier mir einen Kaffee',
  'Voluntary, via PayPal. Samino stays free and unlocks nothing.':
    'Freiwillig, über PayPal. Samino bleibt kostenlos, es wird nichts freigeschaltet.',
  Storage: 'Speicher',
  'Stored permanently': 'Dauerhaft gespeichert',
  'Not marked as permanent yet': 'Noch nicht als dauerhaft markiert',
  'Entries: {n}': 'Einträge: {n}',
  'Add Samino to your Home Screen': 'Samino zum Home-Bildschirm hinzufügen',
  'Open Samino in your browser':
    'Öffne Samino in deinem Browser',
  'Add Samino to the Dock':
    'Samino zum Dock hinzufügen',
  'Keep your entries safe':
    'Schütze deine Einträge',
  'Install Samino':
    'Samino installieren',
  'Install':
    'Installieren',
  'In Safari, tap Share (on newer iPhones first “•••”) and then “Add to Home Screen”. Open Samino only from that icon: in a normal browser tab, Safari may delete your entries after 7 days without use.':
    'Tippe in Safari auf „Teilen“ (auf neueren iPhones zuerst auf „•••“) und dann auf „Zum Home-Bildschirm“. Öffne Samino danach nur noch über dieses Symbol: In einem normalen Browser-Tab kann Safari deine Einträge nach 7 Tagen ohne Nutzung löschen.',
  'Tap Share (in Chrome in the address bar, in Firefox and Edge in the menu) and then “Add to Home Screen”. If it is missing, open this page in Safari. Afterwards open Samino only from that icon.':
    'Tippe auf „Teilen“ (in Chrome in der Adressleiste, in Firefox und Edge im Menü) und dann auf „Zum Home-Bildschirm“. Fehlt der Eintrag, öffne diese Seite in Safari. Öffne Samino danach nur noch über dieses Symbol.',
  'You opened Samino inside another app, where your entries can get lost. Open the menu (“•••”) and choose “Open in Safari” or “Open in browser”, then add Samino to your Home Screen there.':
    'Du hast Samino in einer anderen App geöffnet, dort können deine Einträge verloren gehen. Öffne das Menü („•••“), wähle „In Safari öffnen“ oder „Im Browser öffnen“ und füge Samino dort zum Home-Bildschirm hinzu.',
  'Tap the menu ⋮ and then “Install app” or “Add to Home screen”. Samino then opens like an app, works offline and the browser keeps its data more reliably.':
    'Tippe auf das Menü ⋮ und dann auf „App installieren“ oder „Zum Startbildschirm hinzufügen“. Samino öffnet sich dann wie eine App, funktioniert offline und der Browser bewahrt die Daten zuverlässiger auf.',
  'Tap the menu ☰, then “Add page to” and “Home screen”. Samino then opens like an app, works offline and the browser keeps its data more reliably.':
    'Tippe auf das Menü ☰, dann auf „Seite hinzufügen zu“ und „Startbildschirm“. Samino öffnet sich dann wie eine App, funktioniert offline und der Browser bewahrt die Daten zuverlässiger auf.',
  'Tap the menu ⋮ and then “Add to Home screen” or “Install”. Samino then opens like an app, works offline and the browser keeps its data more reliably.':
    'Tippe auf das Menü ⋮ und dann auf „Zum Startbildschirm hinzufügen“ oder „Installieren“. Samino öffnet sich dann wie eine App, funktioniert offline und der Browser bewahrt die Daten zuverlässiger auf.',
  'In Safari, choose File and then “Add to Dock”. Samino then opens as its own app. In a normal tab, Safari may delete your entries after 7 days without use.':
    'Wähle in Safari „Ablage“ und dann „Zum Dock hinzufügen“. Samino öffnet sich dann als eigene App. In einem normalen Tab kann Safari deine Einträge nach 7 Tagen ohne Nutzung löschen.',
  'Install Samino with the button below. It then opens like an app, works offline and the browser keeps its data more reliably.':
    'Installiere Samino mit dem Button unten. Es öffnet sich dann wie eine App, funktioniert offline und der Browser bewahrt die Daten zuverlässiger auf.',
  'Click the install icon at the right of the address bar, or find “Install” in the browser menu. Samino then opens in its own window and works offline.':
    'Klicke rechts in der Adressleiste auf das Installieren-Symbol oder suche „Installieren“ im Browser-Menü. Samino öffnet sich dann in einem eigenen Fenster und funktioniert offline.',
  'Firefox on the computer cannot install web apps. Your entries stay in this browser: save a backup now and then, or open Samino in Chrome, Edge or Safari to install it.':
    'Firefox kann auf dem Computer keine Web-Apps installieren. Deine Einträge bleiben in diesem Browser: Erstelle ab und zu eine Sicherung oder öffne Samino in Chrome, Edge oder Safari, um es zu installieren.',
  'Open the browser menu and look for “Add to Home Screen” or “Install”. Afterwards open Samino only from that icon.':
    'Öffne das Browser-Menü und suche nach „Zum Home-Bildschirm“ oder „Installieren“. Öffne Samino danach nur noch über dieses Symbol.',
  'Entries you write in this tab do not move to the Home Screen app by themselves. Save a backup first and restore it there.':
    'Einträge, die du in diesem Tab schreibst, wandern nicht von selbst in die App auf dem Home-Bildschirm. Erstelle vorher eine Sicherung und stelle sie dort wieder her.',
  'Removing the Samino icon from the Home Screen also deletes your entries. Save a backup first.':
    'Wenn du das Samino-Symbol vom Home-Bildschirm entfernst, werden auch deine Einträge gelöscht. Erstelle vorher eine Sicherung.',
  'Samino cannot store data in this browser. Private browsing may be turned on.':
    'Samino kann in diesem Browser keine Daten speichern. Vielleicht ist das private Surfen aktiv.',
  'A new version is ready.': 'Eine neue Version ist da.',
  Reload: 'Neu laden',

  // Backup
  Backup: 'Sicherung',
  'Save backup': 'Sicherung erstellen',
  'Restore backup': 'Sicherung wiederherstellen',
  'Save or restore a backup': 'Sicherung erstellen oder wiederherstellen',
  'Export as text': 'Als Text exportieren',
  'No backup yet': 'Noch keine Sicherung',
  'Last backup today': 'Letzte Sicherung heute',
  'Last backup {n} days ago': 'Letzte Sicherung vor {n} Tagen',
  'Last backup yesterday': 'Letzte Sicherung gestern',
  'Back up now': 'Jetzt sichern',
  'Your entries are only stored on this device. Save a backup regularly, e.g. to iCloud Drive.':
    'Deine Einträge liegen nur auf diesem Gerät. Sichere sie regelmäßig, z. B. in iCloud Drive.',
  'The backup is encrypted with a passphrase. Without it, nobody can read the file – not even you, so keep it safe.':
    'Die Sicherung wird mit einem Passwort verschlüsselt. Ohne das Passwort kann niemand die Datei lesen – auch du nicht. Bewahre es also gut auf.',
  Passphrase: 'Passwort',
  'Repeat passphrase': 'Passwort wiederholen',
  'At least {n} characters': 'Mindestens {n} Zeichen',
  'The passphrases do not match.': 'Die Passwörter stimmen nicht überein.',
  'Encrypting…': 'Wird verschlüsselt …',
  'Decrypting…': 'Wird entschlüsselt …',
  'Backup created.': 'Sicherung erstellt.',
  'Backup encrypted. Now save the file, e.g. to iCloud Drive.':
    'Sicherung verschlüsselt. Sichere jetzt die Datei, z. B. in iCloud Drive.',
  'Save file': 'Datei sichern',
  'Choose a backup file (.samino). Entries are merged: nothing is deleted, an entry is only replaced by a newer version of itself.':
    'Wähle eine Sicherungsdatei (.samino). Die Einträge werden zusammengeführt: Nichts wird gelöscht, ein Eintrag wird nur durch eine neuere Fassung von sich selbst ersetzt.',
  'Backup file': 'Sicherungsdatei',
  Restore: 'Wiederherstellen',
  'Restored: {added} new, {updated} updated, {unchanged} unchanged.':
    'Wiederhergestellt: {added} neu, {updated} aktualisiert, {unchanged} unverändert.',
  'Restored: {added} new, {updated} updated, {unchanged} unchanged, {files} attachments added.':
    'Wiederhergestellt: {added} neu, {updated} aktualisiert, {unchanged} unverändert, {files} Anhänge hinzugefügt.',
  'This is not a Samino backup file.': 'Das ist keine Samino-Sicherungsdatei.',
  'This backup was made with a newer version of Samino.': 'Diese Sicherung stammt aus einer neueren Samino-Version.',
  'Wrong passphrase.': 'Das Passwort ist falsch.',
  'Something went wrong: {message}': 'Etwas ist schiefgelaufen: {message}',
  'The text export is not encrypted. Anyone who gets the file can read it.':
    'Der Text-Export ist nicht verschlüsselt. Wer die Datei bekommt, kann sie lesen.',
  'Sync':
    'Synchronisieren',
  'Sync between devices':
    'Zwischen Geräten synchronisieren',
  'On':
    'An',
  'Off':
    'Aus',
  'This recovery code is incomplete or has a typo.':
    'Dieser Wiederherstellungscode ist unvollständig oder hat einen Tippfehler.',
  'This recovery code does not belong to the journal in your {provider}.':
    'Dieser Wiederherstellungscode gehört nicht zum Tagebuch in deinem {provider}.',
  'The sync files in your {provider} could not be read.':
    'Die Sync-Dateien in deinem {provider} konnten nicht gelesen werden.',
  '{provider} did not allow access. Please sign in again and allow access to the app folder.':
    '{provider} hat den Zugriff nicht erlaubt. Bitte melde dich neu an und erlaube den Zugriff auf den App-Ordner.',
  'No connection. Please try again later.':
    'Keine Verbindung. Bitte versuch es später noch einmal.',
  'Please sign in again.':
    'Bitte melde dich erneut an.',
  'Sign-in was cancelled.':
    'Die Anmeldung wurde abgebrochen.',
  'Sign-in did not work. Please try again.':
    'Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.',
  'Not synced: no connection. Samino tries again later.':
    'Nicht synchronisiert: keine Verbindung. Samino versucht es später erneut.',
  'Not synced: please sign in again.':
    'Nicht synchronisiert: Bitte melde dich erneut an.',
  'Not synced: something went wrong. Samino tries again later.':
    'Nicht synchronisiert: Etwas ist schiefgelaufen. Samino versucht es später erneut.',
  'Sync will stop on this device. Your entries stay here and in your {provider}.':
    'Die Synchronisierung endet auf diesem Gerät. Deine Einträge bleiben hier und in deinem {provider}.',
  'Turn off sync':
    'Synchronisierung ausschalten',
  'Samino will no longer be able to reach your {provider} from this device.':
    'Samino kann dann von diesem Gerät aus nicht mehr auf dein {provider} zugreifen.',
  'Sign out':
    'Abmelden',
  'Sync is not available in this version.':
    'Synchronisierung ist in dieser Version nicht verfügbar.',
  'Your recovery code':
    'Dein Wiederherstellungscode',
  'With this code you can open your journal on a new device, even if you lose this one. Write it down and keep it safe. Samino cannot show it again.':
    'Mit diesem Code kannst du dein Tagebuch auf einem neuen Gerät öffnen, auch wenn du dieses verlierst. Schreib ihn auf und bewahre ihn sicher auf. Samino kann ihn nicht noch einmal anzeigen.',
  'Recovery code':
    'Wiederherstellungscode',
  'To check, type the last group of the code':
    'Zur Kontrolle: Tippe die letzte Gruppe des Codes ein',
  'I wrote it down':
    'Ich habe ihn aufgeschrieben',
  'Keep your journal on several devices. Entries are encrypted on this device before they go to your cloud storage; the provider cannot read them. Samino only sees its own app folder.':
    'Nutze dein Tagebuch auf mehreren Geräten. Einträge werden auf diesem Gerät verschlüsselt, bevor sie in deinen Cloud-Speicher gehen; der Anbieter kann sie nicht lesen. Samino sieht nur seinen eigenen App-Ordner.',
  'Sync is on, but this device is signed out. Sign in again to keep syncing.':
    'Die Synchronisierung ist an, aber dieses Gerät ist abgemeldet. Melde dich erneut an, damit es weiter synchronisiert.',
  'Sign in with Google':
    'Mit Google anmelden',
  'Sign in with Microsoft':
    'Mit Microsoft anmelden',
  'Sync is on':
    'Synchronisierung ist an',
  'Syncing…':
    'Synchronisiere …',
  'Last synced: {time}':
    'Zuletzt synchronisiert: {time}',
  'Not synced yet':
    'Noch nicht synchronisiert',
  'Sync now':
    'Jetzt synchronisieren',
  'Looking for your journal in {provider}…':
    'Suche dein Tagebuch in {provider} …',
  'Try again':
    'Noch einmal versuchen',
  'Name of this device':
    'Name dieses Geräts',
  'Your other devices show this name.':
    'Deine anderen Geräte zeigen diesen Namen an.',
  'Your {provider} already holds a Samino journal. Enter its recovery code to open it on this device.':
    'In deinem {provider} liegt schon ein Samino-Tagebuch. Gib seinen Wiederherstellungscode ein, um es auf diesem Gerät zu öffnen.',
  'Opening…':
    'Öffne …',
  'Open journal':
    'Tagebuch öffnen',
  'Setting up…':
    'Richte ein …',
  'Turn on sync':
    'Synchronisierung einschalten',
  'Turn off sync on this device':
    'Synchronisierung auf diesem Gerät ausschalten',
  'The two devices could not confirm each other. Please start again on both devices.':
    'Die beiden Geräte konnten sich nicht gegenseitig bestätigen. Bitte fang auf beiden Geräten neu an.',
  'No new device is waiting right now.':
    'Gerade wartet kein neues Gerät.',
  'Done. Your new device can open your journal now.':
    'Fertig. Dein neues Gerät kann dein Tagebuch jetzt öffnen.',
  'Nothing was shared. If the numbers were different, start again on both devices.':
    'Es wurde nichts geteilt. Wenn die Zahlen verschieden waren, fang auf beiden Geräten neu an.',
  'This device now syncs your journal.':
    'Dieses Gerät synchronisiert jetzt dein Tagebuch.',
  'The other device did not answer. Please try again.':
    'Das andere Gerät hat nicht geantwortet. Bitte versuch es noch einmal.',
  'Your devices':
    'Deine Geräte',
  'To add a device, sign in on it and choose "Ask my other device". Then check here.':
    'Um ein Gerät hinzuzufügen, melde dich dort an und wähle „Mein anderes Gerät fragen“. Dann schau hier nach.',
  'Check for new devices':
    'Nach neuen Geräten suchen',
  'A new device asked to join. Waiting for it to answer…':
    'Ein neues Gerät möchte dazukommen. Warte auf seine Antwort …',
  'A new device wants to read your journal. Allow it only if it shows the same number:':
    'Ein neues Gerät möchte dein Tagebuch lesen. Erlaube es nur, wenn es dieselbe Zahl zeigt:',
  'Check number':
    'Prüfzahl',
  'Same number, allow':
    'Gleiche Zahl, erlauben',
  'Different number, do not allow':
    'Andere Zahl, nicht erlauben',
  'Use another device instead':
    'Stattdessen ein anderes Gerät nutzen',
  'Your {provider} already holds a Samino journal. To open it here, confirm this device on a device that already syncs.':
    'In deinem {provider} liegt schon ein Samino-Tagebuch. Um es hier zu öffnen, bestätige dieses Gerät auf einem Gerät, das schon synchronisiert.',
  'Ask my other device':
    'Mein anderes Gerät fragen',
  'Use recovery code instead':
    'Stattdessen Wiederherstellungscode nutzen',
  'On a device that already syncs, open Settings → Sync and tap "Check for new devices".':
    'Öffne auf einem Gerät, das schon synchronisiert, Einstellungen → Synchronisieren und tippe auf „Nach neuen Geräten suchen“.',
  'Does your other device show the same number?':
    'Zeigt dein anderes Gerät dieselbe Zahl?',
  'Yes, the same':
    'Ja, dieselbe',
  'No, it is different':
    'Nein, eine andere',
  'Waiting for your other device to allow it…':
    'Warte, bis dein anderes Gerät es erlaubt …',
  'Attachments':
    'Anhänge',
  'Photos or files':
    'Fotos oder Dateien',
  'Add photo or file':
    'Foto oder Datei hinzufügen',
  'Take photo':
    'Foto aufnehmen',
  'Adding…':
    'Wird hinzugefügt …',
  '"{name}" is too large (at most {size}).':
    '„{name}“ ist zu groß (höchstens {size}).',
  '"{name}" could not be added.':
    '„{name}“ konnte nicht hinzugefügt werden.',
  'Delete this attachment?':
    'Diesen Anhang löschen?',
  'Remove {name}':
    '{name} entfernen',
  'Live Photo':
    'Live Photo',
  'Press and hold to play the Live Photo':
    'Gedrückt halten, um das Live Photo abzuspielen',
  'Open or save':
    'Öffnen oder sichern',
  'Close':
    'Schließen',
  'Attachments: {n} ({size})':
    'Anhänge: {n} ({size})',
  'Used on this device: {size}':
    'Auf diesem Gerät belegt: {size}',
};

let lang: Lang = typeof navigator === 'undefined' ? 'en' : detectLang();

export function setLang(value: Lang): void {
  lang = value;
  if (typeof document !== 'undefined') document.documentElement.lang = value;
}

export function currentLang(): Lang {
  return lang;
}

/** Translates an English source string; `{name}` placeholders are filled from `vars`. */
export function t(key: string, vars: Record<string, string | number> = {}): string {
  const text = lang === 'de' ? (de[key] ?? key) : key;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

const locale = () => (lang === 'de' ? 'de-DE' : 'en-GB');

/** "Friday, 11 December 2026" for a YYYY-MM-DD day key. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(y, m - 1, d),
  );
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

/** File size in the current language, e.g. "1.2 MB" / "1,2 MB" (decimal units). */
export function formatBytes(bytes: number): string {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return new Intl.NumberFormat(locale(), {
    style: 'unit',
    unit: units[unit],
    unitDisplay: 'short',
    maximumFractionDigits: unit > 0 && value < 10 ? 1 : 0,
  }).format(value);
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(locale(), { dateStyle: 'full', timeStyle: 'short' }).format(new Date(iso));
}
