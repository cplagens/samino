// Read-aloud with the system voices (Web Speech API, runs on the device).

import { currentLang } from './i18n';

class ReadAloud {
  speaking = $state(false);

  get available(): boolean {
    return typeof speechSynthesis !== 'undefined';
  }

  toggle(text: string): void {
    if (this.speaking) {
      this.stop();
      return;
    }
    if (!this.available || !text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = currentLang() === 'de' ? 'de-DE' : 'en-GB';
    utterance.onend = utterance.onerror = () => (this.speaking = false);
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    this.speaking = true;
  }

  stop(): void {
    if (this.available) speechSynthesis.cancel();
    this.speaking = false;
  }
}

export const readAloud = new ReadAloud();
