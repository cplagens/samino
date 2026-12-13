<script lang="ts">
  import Icon from './Icon.svelte';
  import { isImage, isVideo, motionOf, visibleAttachments, type Attachment } from '../lib/attachments';
  import { formatBytes, t } from '../lib/i18n';

  /** Attachments of one entry as a row of tiles: photos as thumbnails, other files as name + size. */
  let {
    attachments,
    onopen,
    onremove,
  }: {
    attachments: Attachment[];
    onopen: (attachment: Attachment) => void;
    /** Shows a remove button on each tile (editor). */
    onremove?: (attachment: Attachment) => void;
  } = $props();

  const visible = $derived(visibleAttachments(attachments));

  /** Image previews as object URLs, revoked when the list changes or the strip goes away. */
  let urls = $state<Record<string, string>>({});
  let broken = $state<Record<string, boolean>>({});

  $effect(() => {
    const made: Record<string, string> = {};
    for (const a of visible) {
      if (a.thumbnail) made[a.id] = URL.createObjectURL(new Blob([a.thumbnail], { type: 'image/jpeg' }));
      else if (isImage(a) && a.size <= 5_000_000) made[a.id] = URL.createObjectURL(new Blob([a.data], { type: a.type }));
    }
    urls = made;
    return () => Object.values(made).forEach((url) => URL.revokeObjectURL(url));
  });
</script>

{#if visible.length > 0}
  <ul class="strip">
    {#each visible as a (a.id)}
      <li>
        <button class="tile" onclick={() => onopen(a)} aria-label={a.name}>
          {#if urls[a.id] && !broken[a.id]}
            <img src={urls[a.id]} alt="" onerror={() => (broken = { ...broken, [a.id]: true })} />
            {#if motionOf(attachments, a)}
              <span class="badge"><Icon name="live" size={16} label={t('Live Photo')} /></span>
            {/if}
          {:else}
            <span class="file">
              <Icon name={isVideo(a) ? 'play' : 'file'} size={22} />
              <span class="name">{a.name}</span>
              <span class="size">{formatBytes(a.size)}</span>
            </span>
          {/if}
        </button>
        {#if onremove}
          <button class="remove" onclick={() => onremove(a)} aria-label={t('Remove {name}', { name: a.name })}>
            <Icon name="close" size={14} />
          </button>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .strip {
    list-style: none;
    margin: 0;
    padding: 8px 8px 4px 0;
    display: flex;
    gap: 10px;
    overflow-x: auto;
  }
  li {
    position: relative;
    flex: none;
  }
  .tile {
    display: block;
    width: 88px;
    height: 88px;
    padding: 0;
    border-radius: 10px;
    overflow: hidden;
    background: var(--accent-soft);
    color: var(--accent);
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .badge {
    position: absolute;
    left: 5px;
    top: 5px;
    color: #fff;
    filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.6));
  }
  .file {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    height: 100%;
    padding: 6px;
  }
  .name {
    font-size: 11px;
    color: var(--text);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .size {
    font-size: 10px;
    color: var(--secondary);
  }
  .remove {
    position: absolute;
    top: -6px;
    right: -6px;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    padding: 0;
    background: var(--text);
    color: var(--card);
  }
</style>
