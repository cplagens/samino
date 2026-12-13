<script lang="ts">
  import { t } from '../lib/i18n';
  import { router } from '../lib/router.svelte';
  import Icon from './Icon.svelte';

  const tabs = [
    { path: '/', label: 'Today', icon: 'today', match: ['today', 'checkin'] },
    { path: '/journal', label: 'Journal', icon: 'journal', match: ['journal', 'entry', 'new', 'edit'] },
    { path: '/trainings', label: 'Trainings', icon: 'leaf', match: ['trainings', 'training'] },
    { path: '/search', label: 'Search', icon: 'search', match: ['search'] },
    { path: '/settings', label: 'Settings', icon: 'settings', match: ['settings', 'backup', 'sync'] },
    { path: '/help', label: 'Help', icon: 'help', match: ['help', 'crisis'] },
  ];
</script>

<nav class="tabbar" aria-label="Samino">
  {#each tabs as tab (tab.path)}
    {@const active = tab.match.includes(router.route.name)}
    <a href={`#${tab.path}`} class:active aria-current={active ? 'page' : undefined}>
      <Icon name={tab.icon} size={25} />
      <span>{t(tab.label)}</span>
    </a>
  {/each}
</nav>

<style>
  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    padding: 6px 4px calc(env(safe-area-inset-bottom) + 4px);
    background: color-mix(in srgb, var(--card) 85%, transparent);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border-top: 0.5px solid var(--separator);
  }
  a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    font-size: 10.5px;
    font-weight: 500;
    color: var(--secondary);
    text-decoration: none;
    padding: 2px 0;
  }
  span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Six tabs: smaller labels on phones, so "Einstellungen" fits from 375 pt up. */
  @media (max-width: 400px) {
    .tabbar {
      padding-left: 0;
      padding-right: 0;
    }
    a {
      font-size: 9.5px;
      letter-spacing: -0.3px;
    }
  }
  a.active {
    color: var(--accent);
  }
</style>
