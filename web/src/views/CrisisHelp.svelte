<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { HOTLINES_DE } from '../lib/content';
  import { t } from '../lib/i18n';
</script>

<Header title={t('Help in a crisis')} back="/" />

<section class="group padded">
  <p class="lead">
    {t('If you are in danger or thinking about hurting yourself, please reach out now. You are not alone.')}
  </p>
</section>

<h2 class="group-title">{t('Germany')}</h2>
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

<p class="footer-note">
  {t('Samino is a journal, not a medical product. It does not replace therapy or medical advice.')}
</p>

<style>
  .lead {
    margin: 0;
    line-height: 1.45;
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
</style>
