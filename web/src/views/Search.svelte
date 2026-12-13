<script lang="ts">
  import EntryRow from '../components/EntryRow.svelte';
  import Header from '../components/Header.svelte';
  import { app } from '../lib/app.svelte';
  import { formatDay, t } from '../lib/i18n';
  import { kindTitle } from '../lib/kinds';
  import { ENTRY_KINDS, groupByDay, matchesSearch, type EntryKind } from '../lib/model';

  let query = $state('');
  let kind = $state<EntryKind | 'all'>('all');

  const terms = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
  const results = $derived(
    terms.length === 0 && kind === 'all'
      ? []
      : app.entries.filter((entry) => {
          if (kind !== 'all' && entry.kind !== kind) return false;
          return matchesSearch(entry, terms);
        }),
  );
  const groups = $derived(groupByDay(results));
  const active = $derived(terms.length > 0 || kind !== 'all');
</script>

<Header title={t('Search')} large />

<div class="search">
  <input type="search" placeholder={t('Search entries')} aria-label={t('Search entries')} bind:value={query} />
  <div class="chips" role="group" aria-label={t('Search')}>
    {#each ['all', ...ENTRY_KINDS] as option (option)}
      <button
        class="chip"
        class:selected={kind === option}
        aria-pressed={kind === option}
        onclick={() => (kind = option as EntryKind | 'all')}
      >
        {option === 'all' ? t('All') : kindTitle(option as EntryKind)}
      </button>
    {/each}
  </div>
</div>

{#snippet help()}
  <section class="help" aria-label={t('How to search')}>
    <h2>{t('How to search')}</h2>
    <ul>
      <li>{t('Words: finds notes and check-in answers that contain all words, e.g. “walk sun”.')}</li>
      <li>{t('Date: a day like 13.12.2026 or 13.12., a month like 2026-12 or a year like 2026.')}</li>
      <li>{t('Month or weekday: e.g. “December” or “Sunday”.')}</li>
      <li>{t('Combine them, e.g. “December sun”, and tap a type to show only notes or check-ins.')}</li>
    </ul>
  </section>
{/snippet}

{#if !active}
  {@render help()}
{:else if results.length === 0}
  <div class="empty no-results"><p>{t('No results')}</p></div>
  {@render help()}
{:else}
  {#each groups as group (group.day)}
    <h2 class="group-title">{formatDay(group.day)}</h2>
    <section class="group list">
      {#each group.entries as entry (entry.id)}
        <EntryRow {entry} />
      {/each}
    </section>
  {/each}
{/if}

<style>
  .search {
    padding: 4px 16px 8px;
  }
  input[type='search'] {
    width: 100%;
    padding: 9px 12px;
    border-radius: 10px;
    border: none;
    background: var(--fill);
    color: var(--text);
    font-size: 17px;
  }
  .chips {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding: 10px 0 2px;
    scrollbar-width: none;
  }
  .chip {
    flex: none;
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--fill);
    color: var(--text);
    font-size: 14px;
  }
  .help {
    margin: 16px;
    padding: 14px 16px;
    border-radius: 12px;
    background: var(--fill);
    color: var(--secondary);
    font-size: 15px;
  }
  .help h2 {
    margin: 0 0 6px;
    color: var(--text);
    font-size: 17px;
  }
  .help ul {
    margin: 0;
    padding-left: 18px;
    display: grid;
    gap: 6px;
  }
  .no-results {
    padding-bottom: 0;
  }
  .chip.selected {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
