<script lang="ts">
  import Header from '../components/Header.svelte';
  import MoodPicker from '../components/MoodPicker.svelte';
  import { app } from '../lib/app.svelte';
  import type { CheckInTemplate } from '../lib/content';
  import { t } from '../lib/i18n';
  import { kindTitle } from '../lib/kinds';
  import { createEntry, hasContent, type PromptAnswer } from '../lib/model';
  import { ask } from '../lib/confirm.svelte';
  import { router } from '../lib/router.svelte';

  let { template }: { template: CheckInTemplate } = $props();

  const prompts = $derived(template.sections.flatMap((s) => s.prompts));
  let texts = $state<Record<string, string>>({});
  /** Yes/no answers; an untouched switch is saved as "no", like in the iOS app. */
  let checks = $state<Record<string, boolean>>({});
  let mood = $state<number | null>(null);
  let note = $state('');
  let saving = $state(false);

  function buildEntry() {
    const answers: PromptAnswer[] = prompts.map((prompt, index) => ({
      promptId: prompt.id,
      promptText: t(prompt.text),
      order: index,
      text: prompt.style === 'text' ? (texts[prompt.id] ?? '').trim() : '',
      checked: prompt.style === 'yesNo' ? (checks[prompt.id] ?? false) : null,
    }));
    return createEntry({ kind: template.kind, body: note.trim(), mood, answers });
  }

  const canSave = $derived(
    Object.values(texts).some((v) => v.trim() !== '') ||
      Object.keys(checks).length > 0 ||
      mood !== null ||
      note.trim() !== '',
  );

  async function save() {
    const entry = buildEntry();
    if (!hasContent(entry)) return;
    saving = true;
    try {
      await app.saveEntry(entry);
      router.replace(`/entry/${entry.id}`);
    } finally {
      saving = false;
    }
  }

  async function cancel() {
    if (canSave && !(await ask(t('Discard your changes?'), t('Discard'), true))) return;
    router.back('/');
  }
</script>

<Header title={kindTitle(template.kind)}>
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
  <p class="intro">{t(template.intro)}</p>

  {#each template.sections as section (section.id)}
    <h2 class="group-title">{t(section.title)}</h2>
    <section class="group">
      {#each section.prompts as prompt (prompt.id)}
        {#if prompt.style === 'text'}
          <label class="cell field">
            <span class="prompt">{t(prompt.text)}</span>
            <textarea rows="2" placeholder={t('Your answer')} bind:value={texts[prompt.id]}></textarea>
          </label>
        {:else}
          <label class="cell toggle">
            <span>{t(prompt.text)}</span>
            <input
              type="checkbox"
              role="switch"
              checked={checks[prompt.id] ?? false}
              onchange={(event) => (checks[prompt.id] = event.currentTarget.checked)}
            />
          </label>
        {/if}
      {/each}
    </section>
  {/each}

  <h2 class="group-title">{t('How do I feel?')}</h2>
  <section class="group padded">
    <MoodPicker bind:value={mood} />
  </section>

  <h2 class="group-title">{t('Anything else?')}</h2>
  <section class="group">
    <label class="cell field">
      <span class="visually-hidden">{t('Note')}</span>
      <textarea rows="3" placeholder={t('Note')} bind:value={note}></textarea>
    </label>
  </section>

  <div class="actions-bottom">
    <button class="btn wide" type="submit" disabled={!canSave || saving}>{t('Save')}</button>
  </div>
</form>

<style>
  .intro {
    margin: 12px 20px 4px;
    color: var(--secondary);
  }
  .prompt {
    font-weight: 600;
    font-size: 15px;
  }
</style>
