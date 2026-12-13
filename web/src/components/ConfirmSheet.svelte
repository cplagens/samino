<script lang="ts">
  import { confirmState } from '../lib/confirm.svelte';
  import { t } from '../lib/i18n';

  const question = $derived(confirmState.current);
</script>

<svelte:window onkeydown={(event) => question && event.key === 'Escape' && confirmState.answer(false)} />

{#if question}
  <div class="backdrop" role="presentation" onclick={() => confirmState.answer(false)}></div>
  <div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirm-message">
    <div class="box">
      <p id="confirm-message">{question.message}</p>
      <button class="choice" class:danger={question.destructive} onclick={() => confirmState.answer(true)}>
        {question.confirmLabel}
      </button>
    </div>
    <button class="box choice cancel" onclick={() => confirmState.answer(false)}>{t('Cancel')}</button>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: rgba(0, 0, 0, 0.35);
  }
  .sheet {
    position: fixed;
    left: 8px;
    right: 8px;
    bottom: calc(env(safe-area-inset-bottom) + 8px);
    z-index: 51;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 520px;
    margin: 0 auto;
  }
  .box {
    background: var(--card);
    border-radius: 14px;
    overflow: hidden;
  }
  p {
    margin: 0;
    padding: 14px 16px;
    text-align: center;
    font-size: 13px;
    color: var(--secondary);
    border-bottom: 0.5px solid var(--separator);
  }
  .choice {
    display: block;
    width: 100%;
    padding: 16px;
    font-size: 19px;
    color: var(--accent);
    background: var(--card);
  }
  .choice.danger {
    color: var(--danger);
  }
  .cancel {
    font-weight: 600;
  }
</style>
