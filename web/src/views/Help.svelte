<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { HOTLINES_DE } from '../lib/content';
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

<h2 class="group-title">{t('Help in a crisis')}</h2>
<section class="group padded">
  <p>
    {t('If you are in danger or thinking about hurting yourself, please reach out now. You are not alone.')}
  </p>
</section>
<section class="group">
  {#each HOTLINES_DE as hotline (hotline.id)}
    <a class="cell" href={`tel:${hotline.number.replace(/\D/g, '')}`}>
      <span class="text">
        <strong>{t(hotline.name)}</strong>
        <span class="secondary">{t(hotline.detail)}</span>
      </span>
      <span class="number"><Icon name="phone" size={18} /> {hotline.number}</span>
    </a>
  {/each}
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
  .number {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--accent);
    font-weight: 600;
    white-space: nowrap;
  }
  .value {
    margin-left: auto;
    color: var(--secondary);
  }
</style>
