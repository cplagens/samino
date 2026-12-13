<script lang="ts">
  import { onMount } from 'svelte';
  import ConfirmSheet from './components/ConfirmSheet.svelte';
  import Icon from './components/Icon.svelte';
  import TabBar from './components/TabBar.svelte';
  import { app } from './lib/app.svelte';
  import { checkInTemplate, TRAININGS } from './lib/content';
  import { detectLang, setLang, t } from './lib/i18n';
  import { router } from './lib/router.svelte';
  import { isSignInRedirect, withoutSignInResponse } from './lib/sync/oauth';
  import { syncConfigs } from './lib/sync/provider';
  import { update } from './lib/update.svelte';
  import Backup from './views/Backup.svelte';
  import CheckIn from './views/CheckIn.svelte';
    import EntryDetail from './views/EntryDetail.svelte';
  import CrisisHelp from './views/CrisisHelp.svelte';
  import EntryEditor from './views/EntryEditor.svelte';
  import Help from './views/Help.svelte';
  import Journal from './views/Journal.svelte';
  import Search from './views/Search.svelte';
  import Settings from './views/Settings.svelte';
  import Sync from './views/Sync.svelte';
  import Today from './views/Today.svelte';
  import TrainingDetail from './views/TrainingDetail.svelte';
  import Trainings from './views/Trainings.svelte';

  setLang(detectLang());
  // Back from the cloud provider's sign-in: take the one-time code or token out of the address bar
  // at once (history, bookmarks; Google puts it in the fragment, where the router would read it),
  // then finish the sign-in once storage is open.
  const signInRedirect = new URL(location.href);
  const isRedirect = isSignInRedirect(signInRedirect);
  if (isRedirect) history.replaceState(history.state, '', withoutSignInResponse(signInRedirect));
  router.start();

  /** Hides the content while the app is in the background (app switcher). */
  let covered = $state(false);

  onMount(() => {
    const configs = syncConfigs();
    app.init().then(async () => {
      if (configs.length === 0 || app.status !== 'ready') return;
      app.syncProvider = () => app.providerCloud(configs);
      if (isRedirect) await app.completeCloudSignIn(configs, signInRedirect);
      app.requestSync(0);
    });
    const onVisibility = () => {
      covered = document.visibilityState === 'hidden';
      // Back in the foreground: pick up what other devices wrote meanwhile.
      if (!covered) app.requestSync(0);
    };
    const onOnline = () => app.requestSync(0);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onVisibility);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onVisibility);
      window.removeEventListener('online', onOnline);
    };
  });

  const route = $derived(router.route);
  const exercise = $derived(
    route.name === 'new' && route.exercise
      ? TRAININGS.flatMap((tr) => tr.exercises).find((e) => e.id === route.exercise)
      : undefined,
  );
</script>

{#if update.ready}
  <div class="update" role="status">
    <span>{t('A new version is ready.')}</span>
    <button class="plain" onclick={() => location.reload()}>{t('Reload')}</button>
  </div>
{/if}

<main class="page">
  {#if app.status === 'loading'}
    <div class="splash" aria-busy="true"><Icon name="shield" size={56} /></div>
  {:else if app.status === 'unavailable'}
    <div class="empty">
      <Icon name="info" size={48} />
      <p>{t('Samino cannot store data in this browser. Private browsing may be turned on.')}</p>
      <a class="btn" href="#/crisis">{t('Help in a crisis')}</a>
    </div>
    {#if route.name === 'crisis'}<CrisisHelp />{/if}
  {:else}
    {#key route}
      {#if route.name === 'today'}
        <Today />
      {:else if route.name === 'journal'}
        <Journal />
      {:else if route.name === 'entry'}
        <EntryDetail id={route.id} />
      {:else if route.name === 'new'}
        <EntryEditor preset={exercise ? { kind: 'training', title: t(exercise.title) } : undefined} />
      {:else if route.name === 'edit'}
        <EntryEditor id={route.id} />
      {:else if route.name === 'checkin'}
        {@const template = checkInTemplate(route.kind)}
        {#if template}<CheckIn {template} />{:else}<Today />{/if}
      {:else if route.name === 'trainings'}
        <Trainings />
      {:else if route.name === 'training'}
        {@const training = TRAININGS.find((tr) => tr.id === route.id)}
        {#if training}<TrainingDetail {training} />{:else}<Trainings />{/if}
      {:else if route.name === 'search'}
        <Search />
      {:else if route.name === 'settings'}
        <Settings />
      {:else if route.name === 'backup'}
        <Backup />
      {:else if route.name === 'sync'}
        <Sync />
      {:else if route.name === 'help'}
        <Help />
      {:else if route.name === 'crisis'}
        <CrisisHelp />
      {/if}
    {/key}
  {/if}
</main>

<TabBar />
<ConfirmSheet />

{#if covered}
  <div class="cover" aria-hidden="true"><Icon name="shield" size={56} /></div>
{/if}

<style>
  .splash,
  .cover {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
  }
  .splash {
    min-height: 70vh;
  }
  .cover {
    position: fixed;
    inset: 0;
    z-index: 100;
    background: var(--bg);
  }
  .update {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: calc(env(safe-area-inset-bottom) + 70px);
    z-index: 30;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    border-radius: 14px;
    background: var(--card);
    box-shadow: 0 4px 20px rgba(90, 60, 30, 0.18);
  }
</style>
