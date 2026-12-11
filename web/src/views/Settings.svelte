<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { app } from '../lib/app.svelte';
  import { ask } from '../lib/confirm.svelte';
  import { journalToMarkdown } from '../lib/export';
  import { t } from '../lib/i18n';
  import { dateStamp, isStandalone, shareOrDownload } from '../lib/platform';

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

<h2 class="group-title">{t('Storage')}</h2>
<section class="group">
  <div class="cell">
    <span class="accent"><Icon name="journal" /></span>
    <span>{t('Entries: {n}', { n: app.entries.length })}</span>
  </div>
  <div class="cell">
    <span class={app.persistent ? 'ok' : 'warn'}><Icon name={app.persistent ? 'check' : 'info'} /></span>
    <span>{app.persistent ? t('Stored permanently') : t('Not marked as permanent yet')}</span>
  </div>
</section>
<p class="footer-note">
  {isStandalone()
    ? t('Removing the Samino icon from the Home Screen also deletes your entries. Save a backup first.')
    : t(
        'In Safari, tap Share and then “Add to Home Screen”. Open Samino only from that icon: in a normal browser tab, Safari may delete your entries after 7 days without use.',
      )}
</p>

<section class="group">
  <a class="cell" href="#/help">
    <span class="accent"><Icon name="phone" /></span>
    <span>{t('Help in a crisis')}</span>
    <span class="chevron"><Icon name="chevron" size={18} /></span>
  </a>
</section>

<h2 class="group-title">{t('About')}</h2>
<section class="group">
  <div class="cell">
    <span>{t('Version')}</span>
    <span class="value">{__APP_VERSION__}</span>
  </div>
</section>
<p class="footer-note">
  {t('Your entries stay on this device. No account, no tracking, no ads.')}
  {t('Samino is a journal, not a medical product. It does not replace therapy or medical advice.')}
</p>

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
  .value {
    margin-left: auto;
    color: var(--secondary);
  }
  .ok {
    color: var(--success);
  }
  .warn {
    color: var(--warning);
  }
</style>
