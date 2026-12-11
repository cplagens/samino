<script lang="ts">
  import { app } from '../lib/app.svelte';
  import { t } from '../lib/i18n';
  import Icon from './Icon.svelte';

  /** Remind after 7 days without a backup (or if there never was one) – only once there are entries. */
  const days = $derived(app.daysSinceBackup());
  const due = $derived(app.entries.length > 0 && (days === null || days >= 7));
  const label = $derived(
    days === null
      ? t('No backup yet')
      : days === 0
        ? t('Last backup today')
        : days === 1
          ? t('Last backup yesterday')
          : t('Last backup {n} days ago', { n: days }),
  );
</script>

{#if due}
  <section class="group reminder">
    <div class="cell">
      <span class="icon"><Icon name="download" /></span>
      <div class="text">
        <strong>{label}</strong>
        <span>{t('Your entries are only stored on this device. Save a backup regularly, e.g. to iCloud Drive.')}</span>
      </div>
    </div>
    <a class="cell link" href="#/backup">{t('Back up now')}</a>
  </section>
{/if}

<style>
  .reminder .cell {
    align-items: flex-start;
  }
  .icon {
    color: var(--accent);
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .text span {
    font-size: 14px;
    color: var(--secondary);
  }
  .link {
    color: var(--accent);
    font-weight: 600;
  }
</style>
