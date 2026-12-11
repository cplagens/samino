<script lang="ts">
  import Header from '../components/Header.svelte';
  import Icon from '../components/Icon.svelte';
  import { TRAININGS } from '../lib/content';
  import { t } from '../lib/i18n';
</script>

<Header title={t('Trainings')} large />

<section class="group">
  {#each TRAININGS as training (training.id)}
    <a class="cell card" href={`#/trainings/${training.id}`}>
      <span class="big-icon"><Icon name={training.icon} size={30} /></span>
      <span class="text">
        <strong>{t(training.title)}</strong>
        <span class="secondary">{t(training.summary)}</span>
      </span>
      <span class="chevron"><Icon name="chevron" size={18} /></span>
    </a>
  {/each}
</section>

<style>
  .card {
    padding-top: 14px;
    padding-bottom: 14px;
  }
  .big-icon {
    color: var(--accent);
    width: 40px;
    display: flex;
    justify-content: center;
    flex: none;
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .secondary {
    font-size: 15px;
    color: var(--secondary);
  }
</style>
