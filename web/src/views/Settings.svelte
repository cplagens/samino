<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import InstallHint from '../components/InstallHint.svelte';
  import { app } from '../lib/app.svelte';
  import { ask } from '../lib/confirm.svelte';
  import { journalToMarkdown } from '../lib/export';
  import { formatBytes, t } from '../lib/i18n';
  import { dateStamp, isStandalone, shareOrDownload } from '../lib/platform';
  import { syncConfigs } from '../lib/sync/provider';

  const syncOffered = syncConfigs().length > 0;

  let attachmentUsage = $state<{ count: number; bytes: number } | null>(null);
  let deviceUsage = $state<number | null>(null);
  app.attachmentUsage().then((usage) => (attachmentUsage = usage), () => {});
  navigator.storage?.estimate?.().then((estimate) => (deviceUsage = estimate.usage ?? null), () => {});

  const days = $derived(app.daysSinceBackup());
  const backupLabel = $derived(
    days === null
      ? t('No backup yet')
      : days === 0
        ? t('Last backup today')
        : days === 1
          ? t('Last backup yesterday')
          : t('Last backup {n} days ago', { n: days }),
  );

  async function exportText() {
    if (!(await ask(t('The text export is not encrypted. Anyone who gets the file can read it.'), t('Export as text'))))
      return;
    const markdown = journalToMarkdown(app.entries);
    await shareOrDownload(new File([markdown], `Samino-${dateStamp()}.md`, { type: 'text/markdown' }));
  }
</script>

<Header title={t('Settings')} large />

<h2 class="group-title">{t('Backup')}</h2>
<section class="group">
  <a class="cell" href="#/backup">
    <span class="accent"><Icon name="download" /></span>
    <span class="text">
      <span>{t('Save or restore a backup')}</span>
      <span class="secondary">{backupLabel}</span>
    </span>
    <span class="chevron"><Icon name="chevron" size={18} /></span>
  </a>
  <button class="cell" onclick={exportText} disabled={app.entries.length === 0}>
    <span class="accent"><Icon name="share" /></span>
    <span>{t('Export as text')}</span>
  </button>
</section>

{#if syncOffered}
  <h2 class="group-title">{t('Sync')}</h2>
  <section class="group">
    <a class="cell" href="#/sync">
      <span class="accent"><Icon name="cloud" /></span>
      <span class="text">
        <span>{t('Sync between devices')}</span>
        <span class="secondary">{app.syncJoined ? t('On') : t('Off')}</span>
      </span>
      <span class="chevron"><Icon name="chevron" size={18} /></span>
    </a>
  </section>
{/if}

<h2 class="group-title">{t('Storage')}</h2>
<section class="group">
  <div class="cell">
    <span class="accent"><Icon name="journal" /></span>
    <span>{t('Entries: {n}', { n: app.entries.length })}</span>
  </div>
  {#if attachmentUsage}
    <div class="cell">
      <span class="accent"><Icon name="paperclip" /></span>
      <span>{t('Attachments: {n} ({size})', { n: attachmentUsage.count, size: formatBytes(attachmentUsage.bytes) })}</span>
    </div>
  {/if}
  {#if deviceUsage !== null}
    <div class="cell">
      <span class="accent"><Icon name="info" /></span>
      <span>{t('Used on this device: {size}', { size: formatBytes(deviceUsage) })}</span>
    </div>
  {/if}
  <div class="cell">
    <span class={app.persistent ? 'ok' : 'warn'}><Icon name={app.persistent ? 'check' : 'info'} /></span>
    <span>{app.persistent ? t('Stored permanently') : t('Not marked as permanent yet')}</span>
  </div>
</section>
{#if isStandalone()}
  <p class="footer-note">
    {t('Removing the Samino icon from the Home Screen also deletes your entries. Save a backup first.')}
  </p>
{:else}
  <InstallHint />
{/if}

<style>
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
  .ok {
    color: var(--success);
  }
  .warn {
    color: var(--warning);
  }
</style>
