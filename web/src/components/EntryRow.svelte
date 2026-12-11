<script lang="ts">
  import { mood } from '../lib/content';
  import { formatTime, t } from '../lib/i18n';
  import { sortedAnswers, type JournalEntry } from '../lib/model';
  import { kindIcon, kindTitle } from '../lib/kinds';
  import Icon from './Icon.svelte';

  let { entry }: { entry: JournalEntry } = $props();

  const headline = $derived(entry.title || kindTitle(entry.kind));
  const preview = $derived(entry.body || sortedAnswers(entry).find((a) => a.text)?.text || '');
  const entryMood = $derived(mood(entry.mood));
</script>

<a class="row" href={`#/entry/${entry.id}`}>
  <span class="kind"><Icon name={kindIcon(entry.kind)} size={22} /></span>
  <span class="text">
    <span class="top">
      <span class="headline">{headline}</span>
      <span class="time">{formatTime(entry.createdAt)}</span>
    </span>
    {#if preview}<span class="preview">{preview}</span>{/if}
  </span>
  {#if entryMood}<span class="mood" role="img" aria-label={t(entryMood.title)}>{entryMood.emoji}</span>{/if}
</a>

<style>
  .row {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 11px 16px;
    color: inherit;
    text-decoration: none;
  }
  .kind {
    color: var(--accent);
    flex: none;
    padding-top: 1px;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .top {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .headline {
    flex: 1;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .time {
    font-size: 13px;
    color: var(--secondary);
    flex: none;
  }
  .preview {
    font-size: 15px;
    color: var(--secondary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    white-space: pre-line;
  }
  .mood {
    flex: none;
    font-size: 20px;
  }
</style>
