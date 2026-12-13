<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { t } from '../lib/i18n';

  /** Voluntary tip; opens PayPal outside the app (no network call from Samino itself). */
  const PAYPAL_URL = 'https://paypal.me/ChristianPlagens';
</script>

<Header title={t('Help')} large />

<h2 class="group-title">{t('About')}</h2>
<section class="group padded">
  <p>
    {t(
      'Samino is a private journal for your mind: free notes, a morning and an evening check-in, and short trainings for safety and resilience.',
    )}
  </p>
  <p>
    {t(
      'Your entries stay on this device. No account, no tracking, no ads. Save a backup now and then in Settings, so nothing gets lost.',
    )}
  </p>
</section>

<h2 class="group-title">{t('Support Samino')}</h2>
<section class="group">
  <a class="cell" href={PAYPAL_URL} target="_blank" rel="noopener noreferrer">
    <span class="accent"><Icon name="coffee" /></span>
    <span class="text">
      <span>{t('Buy me a coffee')}</span>
      <span class="secondary">{t('Voluntary, via PayPal. Samino stays free and unlocks nothing.')}</span>
    </span>
    <span class="chevron"><Icon name="chevron" size={18} /></span>
  </a>
</section>

<section class="group">
  <a class="cell" href="#/crisis">
    <span class="accent"><Icon name="phone" /></span>
    <span class="text">
      <span>{t('Help in a crisis')}</span>
      <span class="secondary">{t('Phone numbers for quick help in Germany.')}</span>
    </span>
    <span class="chevron"><Icon name="chevron" size={18} /></span>
  </a>
</section>

<section class="group">
  <div class="cell">
    <span>{t('Version')}</span>
    <span class="value">{__APP_VERSION__}</span>
  </div>
</section>
<p class="footer-note">
  {t('Samino is a journal, not a medical product. It does not replace therapy or medical advice.')}
</p>

<style>
  .padded p {
    margin: 0;
    line-height: 1.45;
  }
  .padded p + p {
    margin-top: 10px;
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .secondary {
    font-size: 13px;
    color: var(--secondary);
  }
  .value {
    margin-left: auto;
    color: var(--secondary);
  }
</style>
