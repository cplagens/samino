<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { app } from '../lib/app.svelte';
  import type { Training } from '../lib/content';
  import { t } from '../lib/i18n';

  let { training }: { training: Training } = $props();
  let justDone = $state<string | null>(null);

  async function markDone(exerciseId: string) {
    await app.completeExercise(training.id, exerciseId);
    justDone = exerciseId;
    setTimeout(() => (justDone = justDone === exerciseId ? null : justDone), 1500);
  }
</script>

<Header title={t(training.title)} back="/trainings" />

<p class="summary">{t(training.summary)}</p>

<h2 class="group-title">{t('Exercises')}</h2>
{#each training.exercises as exercise (exercise.id)}
  {@const count = app.sessionCount(exercise.id)}
  <section class="group exercise">
    <div class="cell column">
      <div class="head">
        <strong>{t(exercise.title)}</strong>
        <span class="minutes">{t('{n} min', { n: exercise.minutes })}</span>
      </div>
      <p>{t(exercise.instructions)}</p>
      {#if count > 0}<span class="count"><Icon name="check" size={16} /> {t('Done {n}×', { n: count })}</span>{/if}
    </div>
    <div class="buttons">
      <button class="cell" onclick={() => markDone(exercise.id)} disabled={justDone === exercise.id}>
        <span class="accent"><Icon name="check" /></span>
        <span>{justDone === exercise.id ? t('Done') : t('Mark as done')}</span>
      </button>
      <a class="cell" href={`#/new/${exercise.id}`}>
        <span class="accent"><Icon name="pencil" /></span>
        <span>{t('Write a note')}</span>
      </a>
    </div>
  </section>
{/each}

<style>
  .summary {
    margin: 12px 20px 0;
    color: var(--secondary);
  }
  .column {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .minutes {
    color: var(--secondary);
    font-size: 14px;
    flex: none;
  }
  p {
    margin: 0;
    line-height: 1.45;
  }
  .count {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 13px;
    color: var(--success);
  }
</style>
