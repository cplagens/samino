<script lang="ts">
  import BackupReminder from '../components/BackupReminder.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import InstallHint from '../components/InstallHint.svelte';
  import { CHECK_INS, suggestedCheckIn } from '../lib/content';
  import { t } from '../lib/i18n';
  import { kindIcon, kindTitle } from '../lib/kinds';

  const suggested = suggestedCheckIn();
</script>

<Header title={t('Today')} large />

<InstallHint />

<section class="group">
  {#each CHECK_INS as template (template.kind)}
    <a class="cell card" href={`#/checkin/${template.kind}`}>
      <span class="big-icon"><Icon name={kindIcon(template.kind)} size={30} /></span>
      <span class="text">
        <strong>{kindTitle(template.kind)}</strong>
        <span class="secondary">{t(template.intro)}</span>
      </span>
      {#if template.kind === suggested}<span class="badge">{t('Now')}</span>{/if}
    </a>
  {/each}
</section>

<section class="group">
  <a class="cell" href="#/new">
    <span class="accent"><Icon name="pencil" /></span>
    <span>{t('New entry')}</span>
  </a>
</section>

<BackupReminder />

<section class="group">
  <a class="cell" href="#/help">
    <span class="accent"><Icon name="phone" /></span>
    <span>{t('Help in a crisis')}</span>
    <span class="chevron"><Icon name="chevron" size={18} /></span>
  </a>
</section>

<style>
  .card {
    padding-top: 14px;
    padding-bottom: 14px;
  }
  .big-icon {
    color: var(--accent);
    width: 40px;
    display: flex;
    justify-content: center;
    flex: none;
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .secondary {
    font-size: 15px;
    color: var(--secondary);
  }
  .badge {
    flex: none;
    font-size: 12px;
    font-weight: 700;
    padding: 4px 9px;
    border-radius: 999px;
    color: var(--accent);
    background: var(--accent-soft);
  }
</style>
