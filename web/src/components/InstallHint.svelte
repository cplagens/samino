<script lang="ts">
  import { t } from '../lib/i18n';
  import { isStandalone } from '../lib/platform';
  import Icon from './Icon.svelte';

  // Shown while Samino runs in a normal browser tab. Data of Home Screen web apps is exempt from
  // Safari's 7-day deletion of website data; data in a tab is not.
  const show = !isStandalone();
</script>

{#if show}
  <section class="hint" aria-live="polite">
    <div class="icon"><Icon name="share" /></div>
    <div>
      <h2>{t('Add Samino to your Home Screen')}</h2>
      <p>
        {t(
          'In Safari, tap Share and then “Add to Home Screen”. Open Samino only from that icon: in a normal browser tab, Safari may delete your entries after 7 days without use.',
        )}
      </p>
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
  h2 {
    font-size: 16px;
    margin: 0 0 4px;
  }
  p {
    margin: 0;
    font-size: 14px;
    line-height: 1.4;
  }
</style>
