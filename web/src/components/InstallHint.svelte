<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n';
  import { detectBrowser, install } from '../lib/install.svelte';
  import { isStandalone } from '../lib/platform';
  import Icon from './Icon.svelte';

  // Shown while Samino runs in a normal browser tab, with instructions for this browser. Data of
  // Home Screen web apps is exempt from Safari's 7-day deletion of website data; data in a tab is not.
  const kind = detectBrowser(navigator.userAgent, navigator.maxTouchPoints);
  const show = $derived(!isStandalone() && !install.installed);
  const onApple = kind === 'ios-safari' || kind === 'ios-other';

  function title(): string {
    switch (kind) {
      case 'in-app':
        return t('Open Samino in your browser');
      case 'mac-safari':
        return t('Add Samino to the Dock');
      case 'desktop-firefox':
        return t('Keep your entries safe');
      case 'ios-safari':
      case 'ios-other':
        return t('Add Samino to your Home Screen');
      default:
        return t('Install Samino');
    }
  }

  function text(): string {
    // The browser offers its own install dialog: point to the button instead of the menus.
    if (install.prompt) {
      return t(
        'Install Samino with the button below. It then opens like an app, works offline and the browser keeps its data more reliably.',
      );
    }
    switch (kind) {
      case 'ios-safari':
        return t(
          'In Safari, tap Share (on newer iPhones first “•••”) and then “Add to Home Screen”. Open Samino only from that icon: in a normal browser tab, Safari may delete your entries after 7 days without use.',
        );
      case 'ios-other':
        return t(
          'Tap Share (in Chrome in the address bar, in Firefox and Edge in the menu) and then “Add to Home Screen”. If it is missing, open this page in Safari. Afterwards open Samino only from that icon.',
        );
      case 'in-app':
        return t(
          'You opened Samino inside another app, where your entries can get lost. Open the menu (“•••”) and choose “Open in Safari” or “Open in browser”, then add Samino to your Home Screen there.',
        );
      case 'android':
        return t(
          'Tap the menu ⋮ and then “Install app” or “Add to Home screen”. Samino then opens like an app, works offline and the browser keeps its data more reliably.',
        );
      case 'android-samsung':
        return t(
          'Tap the menu ☰, then “Add page to” and “Home screen”. Samino then opens like an app, works offline and the browser keeps its data more reliably.',
        );
      case 'android-firefox':
        return t(
          'Tap the menu ⋮ and then “Add to Home screen” or “Install”. Samino then opens like an app, works offline and the browser keeps its data more reliably.',
        );
      case 'mac-safari':
        return t(
          'In Safari, choose File and then “Add to Dock”. Samino then opens as its own app. In a normal tab, Safari may delete your entries after 7 days without use.',
        );
      case 'desktop-chromium':
        return t(
          'Click the install icon at the right of the address bar, or find “Install” in the browser menu. Samino then opens in its own window and works offline.',
        );
      case 'desktop-firefox':
        return t(
          'Firefox on the computer cannot install web apps. Your entries stay in this browser: save a backup now and then, or open Samino in Chrome, Edge or Safari to install it.',
        );
      default:
        return t(
          'Open the browser menu and look for “Add to Home Screen” or “Install”. Afterwards open Samino only from that icon.',
        );
    }
  }
</script>

{#if show}
  <section class="hint" aria-live="polite">
    <div class="icon"><Icon name={kind === 'in-app' ? 'info' : 'share'} /></div>
    <div class="body">
      <h2>{title()}</h2>
      <p>{text()}</p>
      {#if onApple && app.entries.length > 0}
        <p>
          {t(
            'Entries you write in this tab do not move to the Home Screen app by themselves. Save a backup first and restore it there.',
          )}
        </p>
      {/if}
      {#if install.prompt}
        <button class="btn" onclick={() => install.install()}>{t('Install')}</button>
      {/if}
    </div>
  </section>
{/if}

<style>
  .hint {
    display: flex;
    gap: 12px;
    margin: 8px 16px 16px;
    padding: 14px 16px;
    border-radius: 14px;
    background: var(--warning-soft);
    border: 1px solid var(--warning-border);
  }
  .icon {
    color: var(--warning);
    flex: none;
  }
  .body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  h2 {
    font-size: 16px;
    margin: 0 0 -4px;
  }
  p {
    margin: 0;
    font-size: 14px;
    line-height: 1.4;
  }
</style>
