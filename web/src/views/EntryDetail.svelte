<script lang="ts">
  import AttachmentStrip from '../components/AttachmentStrip.svelte';
  import AttachmentViewer from '../components/AttachmentViewer.svelte';
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { app } from '../lib/app.svelte';
  import { deletionGroup, motionOf, type Attachment } from '../lib/attachments';
  import { ask } from '../lib/confirm.svelte';
  import { mood } from '../lib/content';
  import { formatDateTime, t } from '../lib/i18n';
  import { kindIcon, kindTitle } from '../lib/kinds';
  import { plainText, sortedAnswers } from '../lib/model';
  import { shareText } from '../lib/platform';
  import { router } from '../lib/router.svelte';
  import { readAloud } from '../lib/speech.svelte';

  let { id }: { id: string } = $props();

  const entry = $derived(app.entry(id));
  const entryMood = $derived(entry ? mood(entry.mood) : undefined);
  const text = $derived(entry ? plainText(entry, t('Yes'), t('No')) : '');

  $effect(() => () => readAloud.stop());

  let attachments = $state.raw<Attachment[]>([]);
  let viewing = $state<Attachment | null>(null);

  $effect(() => {
    let current = true;
    void app.withAttachments; // reload when a sync added or removed attachments
    app.attachmentsOf(id).then((list) => current && (attachments = list));
    return () => (current = false);
  });

  async function removeAttachment(a: Attachment) {
    if (!(await ask(t('Delete this attachment?'), t('Delete'), true))) return;
    const group = deletionGroup(attachments, a.id);
    await app.changeAttachments([], group);
    attachments = attachments.filter((x) => !group.includes(x.id));
    viewing = null;
  }

  async function remove() {
    if (!entry) return;
    if (!(await ask(t('Delete this entry?'), t('Delete'), true))) return;
    readAloud.stop();
    await app.deleteEntry(entry.id);
    router.back('/journal');
  }
</script>

<Header title={entry ? kindTitle(entry.kind) : ''} back="/journal">
  {#snippet actions()}
    {#if entry}
      {#if readAloud.available}
        <button
          class="icon-button"
          aria-label={readAloud.speaking ? t('Stop reading') : t('Read aloud')}
          onclick={() => readAloud.toggle(text)}
        >
          <Icon name={readAloud.speaking ? 'stop' : 'speaker'} />
        </button>
      {/if}
      <a class="icon-button" href={`#/edit/${entry.id}`} aria-label={t('Edit')}><Icon name="pencil" /></a>
    {/if}
  {/snippet}
</Header>

{#if !entry}
  <div class="empty"><p>{t('Entry not found')}</p></div>
{:else}
  <article class="detail">
    <div class="meta">
      <span class="kind"><Icon name={kindIcon(entry.kind)} size={20} /> {kindTitle(entry.kind)}</span>
      {#if entryMood}<span class="mood">{entryMood.emoji} {t(entryMood.title)}</span>{/if}
    </div>
    <time datetime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
    {#if entry.title}<h2>{entry.title}</h2>{/if}

    {#each sortedAnswers(entry) as answer (answer.promptId + answer.order)}
      {#if answer.checked !== null}
        <p class="check" class:yes={answer.checked}>
          <Icon name={answer.checked ? 'check' : 'circle'} size={20} />
          <span>{answer.promptText}</span>
          <span class="visually-hidden">{answer.checked ? t('Yes') : t('No')}</span>
        </p>
      {:else if answer.text}
        <div class="answer">
          <h3>{answer.promptText}</h3>
          <p>{answer.text}</p>
        </div>
      {/if}
    {/each}

    {#if entry.body}<p class="body">{entry.body}</p>{/if}

    <AttachmentStrip {attachments} onopen={(a) => (viewing = a)} />
  </article>

  <section class="group">
    <button class="cell" onclick={() => shareText(text)}>
      <span class="accent"><Icon name="share" /></span>
      <span>{t('Share as text')}</span>
    </button>
    <button class="cell danger-text" onclick={remove}>
      <Icon name="trash" />
      <span>{t('Delete')}</span>
    </button>
  </section>

  {#if viewing}
    {@const shown = viewing}
    <AttachmentViewer
      attachment={shown}
      motion={motionOf(attachments, shown)}
      onclose={() => (viewing = null)}
      ondelete={() => removeAttachment(shown)}
    />
  {/if}
{/if}

<style>
  .detail {
    padding: 16px 20px 24px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .meta {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 15px;
  }
  .kind {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--accent);
    font-weight: 600;
  }
  .mood {
    color: var(--secondary);
  }
  time {
    font-size: 13px;
    color: var(--secondary);
    margin-top: -6px;
  }
  h2 {
    font-size: 22px;
    margin: 0;
  }
  .answer h3 {
    font-size: 15px;
    font-weight: 600;
    color: var(--secondary);
    margin: 0 0 4px;
  }
  .answer p,
  .body {
    margin: 0;
    white-space: pre-wrap;
    line-height: 1.45;
    user-select: text;
    -webkit-user-select: text;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    color: var(--secondary);
  }
  .check.yes :global(svg) {
    color: var(--success);
  }
  .check.yes {
    color: var(--text);
  }
</style>
