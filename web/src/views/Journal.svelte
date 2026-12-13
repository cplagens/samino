<script lang="ts">
  import EntryRow from '../components/EntryRow.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { app } from '../lib/app.svelte';
  import { formatDay, t } from '../lib/i18n';
  import { groupByDay } from '../lib/model';

  const groups = $derived(groupByDay(app.entries));
</script>

<Header title={t('Journal')} large>
  {#snippet actions()}
    <a class="icon-button" href="#/new" aria-label={t('New entry')}><Icon name="pencil" /></a>
  {/snippet}
</Header>

{#if groups.length === 0}
  <div class="empty">
    <Icon name="journal" size={48} />
    <h2>{t('No entries yet')}</h2>
    <p>{t('Write your first note or start a check-in.')}</p>
    <a class="btn" href="#/new">{t('New entry')}</a>
  </div>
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
