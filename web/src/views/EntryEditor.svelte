<script lang="ts">
  import AttachmentStrip from '../components/AttachmentStrip.svelte';
  import AttachmentViewer from '../components/AttachmentViewer.svelte';
  import Header from '../components/Header.svelte';
  import MoodPicker from '../components/MoodPicker.svelte';
  import Icon from '../components/Icon.svelte';
  import { app } from '../lib/app.svelte';
  import {
    AttachmentTooLargeError,
    deletionGroup,
    MAX_ATTACHMENT_BYTES,
    motionOf,
    pairMotion,
    prepareAttachment,
    type Attachment,
  } from '../lib/attachments';
  import { ask } from '../lib/confirm.svelte';
  import { formatBytes, t } from '../lib/i18n';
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

  // Attachments: added and removed ones stay pending until Save, so Cancel discards them.
  let stored = $state.raw<Attachment[]>([]);
  let added = $state.raw<Attachment[]>([]);
  let removed = $state.raw<string[]>([]);
  let adding = $state(false);
  let notice = $state('');
  let viewing = $state<Attachment | null>(null);
  const attachments = $derived([...stored.filter((a) => !removed.includes(a.id)), ...added]);

  if (!isNew) app.attachmentsOf(original.id).then((list) => (stored = list));

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    adding = true;
    notice = '';
    const batch: Attachment[] = [];
    for (const file of files) {
      try {
        batch.push(await prepareAttachment(file, original.id));
      } catch (error) {
        notice =
          error instanceof AttachmentTooLargeError
            ? t('"{name}" is too large (at most {size}).', { name: file.name, size: formatBytes(MAX_ATTACHMENT_BYTES) })
            : t('"{name}" could not be added.', { name: file.name });
      }
    }
    added = [...added, ...pairMotion(batch)];
    adding = false;
  }

  function picked(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    addFiles([...(input.files ?? [])]);
    input.value = '';
  }

  function onpaste(event: ClipboardEvent) {
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.length === 0) return;
    event.preventDefault();
    addFiles(files);
  }

  function ondrop(event: DragEvent) {
    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length === 0) return;
    event.preventDefault();
    addFiles(files);
  }

  async function removeAttachment(a: Attachment) {
    const group = deletionGroup(attachments, a.id);
    if (added.some((x) => x.id === a.id)) {
      added = added.filter((x) => !group.includes(x.id));
      return;
    }
    if (!(await ask(t('Delete this attachment?'), t('Delete'), true))) return;
    removed = [...removed, ...group];
  }

  const changed = $derived(
    title !== original.title ||
      body !== original.body ||
      mood !== original.mood ||
      when !== toLocalInput(original.createdAt) ||
      added.length > 0 ||
      removed.length > 0,
  );
  const empty = $derived(
    title.trim() === '' && body.trim() === '' && original.answers.length === 0 && attachments.length === 0,
  );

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
      await app.changeAttachments(added, removed);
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
  {onpaste}
  {ondrop}
  ondragover={(event) => event.dataTransfer?.types.includes('Files') && event.preventDefault()}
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

  <h2 class="group-title">{t('Attachments')}</h2>
  <section class="group">
    {#if attachments.length > 0}
      <div class="cell strip">
        <AttachmentStrip {attachments} onopen={(a) => (viewing = a)} onremove={removeAttachment} />
      </div>
    {/if}
    <label class="cell add">
      <span class="accent"><Icon name="paperclip" /></span>
      <span>{t('Add photo or file')}</span>
      <input class="visually-hidden" type="file" multiple onchange={picked} disabled={adding} />
    </label>
    <label class="cell add">
      <span class="accent"><Icon name="camera" /></span>
      <span>{t('Take photo')}</span>
      <input class="visually-hidden" type="file" accept="image/*" capture="environment" onchange={picked} disabled={adding} />
    </label>
  </section>
  {#if adding}<p class="footer-note" role="status">{t('Adding…')}</p>{/if}
  {#if notice}<p class="footer-note notice" role="alert">{notice}</p>{/if}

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
    <button class="btn wide" type="submit" disabled={empty || saving || adding}>{t('Save')}</button>
  </div>
</form>

{#if viewing}
  <AttachmentViewer attachment={viewing} motion={motionOf(attachments, viewing)} onclose={() => (viewing = null)} />
{/if}

<style>
  .strip {
    display: block;
    padding-top: 12px;
    padding-bottom: 8px;
  }
  .add {
    cursor: pointer;
  }
  .notice {
    color: var(--danger);
  }
</style>
