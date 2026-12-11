<script lang="ts">
  import { MOODS } from '../lib/content';
  import { t } from '../lib/i18n';

  /** Five-step mood selector; tapping the selected mood again clears it. */
  let { value = $bindable(null) }: { value: number | null } = $props();
</script>

<div class="moods" role="group" aria-label={t('How do I feel?')}>
  {#each MOODS as option (option.value)}
    <button
      type="button"
      class="mood"
      class:selected={value === option.value}
      aria-pressed={value === option.value}
      aria-label={t(option.title)}
      onclick={() => (value = value === option.value ? null : option.value)}
    >
      <span class="emoji" aria-hidden="true">{option.emoji}</span>
      <span class="label">{t(option.title)}</span>
    </button>
  {/each}
</div>

<style>
  .moods {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
  }
  .mood {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 10px 2px 8px;
    border-radius: 12px;
    border: 1.5px solid transparent;
    background: var(--fill);
    color: var(--secondary);
    opacity: 0.75;
  }
  .mood.selected {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--text);
    opacity: 1;
  }
  .emoji {
    font-size: 26px;
    line-height: 1;
  }
  .label {
    font-size: 11px;
    text-align: center;
    line-height: 1.2;
  }
</style>
