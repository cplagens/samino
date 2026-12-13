<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../lib/i18n';
  import { router } from '../lib/router.svelte';
  import Icon from './Icon.svelte';

  let {
    title,
    back,
    large = false,
    actions,
  }: {
    title: string;
    /** Where "Back" goes when there is no in-app history. No back button if omitted. */
    back?: string;
    large?: boolean;
    actions?: Snippet;
  } = $props();
</script>

<header class="bar" class:large>
  <div class="row">
    {#if back}
      <button class="plain back" onclick={() => router.back(back)}>
        <Icon name="back" size={22} />
        <span>{t('Back')}</span>
      </button>
    {:else}
      <span></span>
    {/if}
    {#if !large}
      <h1 class="inline-title">
        <img class="logo small" src="./icons/icon.svg" alt="" width="20" height="20" />
        {title}
      </h1>
    {:else}
      <span></span>
    {/if}
    <div class="actions">
      {@render actions?.()}
    </div>
  </div>
  {#if large}
    <h1 class="large-title">
      <img class="logo" src="./icons/icon.svg" alt="" width="30" height="30" />
      {title}
    </h1>
  {/if}
</header>

<style>
  .bar {
    position: sticky;
    top: 0;
    z-index: 10;
    padding: calc(env(safe-area-inset-top) + 6px) 12px 6px;
    background: color-mix(in srgb, var(--bg) 88%, transparent);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border-bottom: 0.5px solid var(--separator);
  }
  .bar.large {
    border-bottom: none;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    min-height: 40px;
  }
  .back {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: -6px;
  }
  /* The app logo, small, always left of the screen title. */
  .logo {
    flex: none;
    border-radius: 7px;
  }
  .logo.small {
    display: inline-block;
    vertical-align: -4px;
    margin-right: 6px;
    border-radius: 5px;
  }
  /* Title text in the logo's teal (the accent matches the icon background and keeps contrast). */
  .inline-title,
  .large-title {
    color: var(--accent);
  }
  .inline-title {
    font-family: var(--font-rounded);
    font-size: 17px;
    font-weight: 600;
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 60vw;
  }
  .actions {
    justify-self: end;
    display: flex;
    gap: 4px;
  }
  .large-title {
    display: flex;
    align-items: center;
    gap: 10px;
    font-family: var(--font-rounded);
    font-size: 34px;
    font-weight: 700;
    margin: 2px 4px 4px;
    letter-spacing: 0.01em;
  }
</style>
