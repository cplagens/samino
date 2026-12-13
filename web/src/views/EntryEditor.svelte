<script lang="ts">
  import Header from '../components/Header.svelte';
  import MoodPicker from '../components/MoodPicker.svelte';
  import { app } from '../lib/app.svelte';
  import { ask } from '../lib/confirm.svelte';
  import { t } from '../lib/i18n';
  import { createEntry, type JournalEntry } from '../lib/model';
  import { fromLocalInput, toLocalInput } from '../lib/platform';
  import { router } from '../lib/router.svelte';

  /** Edit an existing entry (`id`) or create a new one; `preset` fills a new entry (training notes). */
  let { id, preset }: { id?: string; preset?: Partial<JournalEntry> } = $props();

  // svelte-ignore state_referenced_locally
  const original: JournalEntry = (id && app.entry(id)) || createEntry(preset);
  // svelte-ignore state_referenced_locally
  const isNew = !id;

  let title = $state(original.title);
  let body = $state(original.body);
  let mood = $state<number | null>(original.mood);
  let when = $state(toLocalInput(original.createdAt));
  let saving = $state(false);

  const changed = $derived(
    title !== original.title ||
      body !== original.body ||
      mood !== original.mood ||
      when !== toLocalInput(original.createdAt),
  );
  const empty = $derived(title.trim() === '' && body.trim() === '' && original.answers.length === 0);

  async function save() {
    if (empty) return;
    saving = true;
    try {
      const entry: JournalEntry = {
        ...original,
        title: title.trim(),
        body: body.trim(),
        mood,
        createdAt: fromLocalInput(when) ?? original.createdAt,
      };
      await app.saveEntry(entry);
      if (isNew) router.replace(`/entry/${entry.id}`);
      else router.back(`/entry/${entry.id}`);
    } finally {
      saving = false;
    }
  }

  async function cancel() {
    if (changed && !(await ask(t('Discard your changes?'), t('Discard'), true))) return;
    router.back(isNew ? '/journal' : `/entry/${original.id}`);
  }

  function autofocus(node: HTMLTextAreaElement) {
    if (isNew && !preset?.title) node.focus();
  }
</script>

<Header title={isNew ? t('New entry') : t('Edit entry')}>
  {#snippet actions()}
    <button class="plain" onclick={cancel}>{t('Cancel')}</button>
  {/snippet}
</Header>

<form
  onsubmit={(event) => {
    event.preventDefault();
    save();
  }}
>
  <section class="group">
    <label class="cell field">
      <span class="visually-hidden">{t('Title (optional)')}</span>
      <input type="text" placeholder={t('Title (optional)')} bind:value={title} />
    </label>
    <label class="cell field">
      <span class="visually-hidden">{t('What is on your mind?')}</span>
      <textarea rows="9" placeholder={t('What is on your mind?')} bind:value={body} use:autofocus></textarea>
    </label>
  </section>

  <h2 class="group-title">{t('How do I feel?')}</h2>
  <section class="group padded">
    <MoodPicker bind:value={mood} />
  </section>

  <section class="group">
    <label class="cell toggle">
      <span>{t('Time')}</span>
      <input type="datetime-local" bind:value={when} max={toLocalInput(new Date(Date.now() + 60_000).toISOString())} />
    </label>
  </section>

  <div class="actions-bottom">
    <button class="btn wide" type="submit" disabled={empty || saving}>{t('Save')}</button>
  </div>
</form>
