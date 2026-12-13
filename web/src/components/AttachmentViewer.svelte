<script lang="ts">
  import Icon from './Icon.svelte';
  import { attachmentFile, isImage, isVideo, type Attachment } from '../lib/attachments';
  import { formatBytes, t } from '../lib/i18n';
  import { shareOrDownload } from '../lib/platform';

  /** Full-screen view of one attachment; a photo's motion video plays on press-and-hold. */
  let {
    attachment,
    motion,
    onclose,
    ondelete,
  }: {
    attachment: Attachment;
    motion?: Attachment;
    onclose: () => void;
    ondelete?: () => void;
  } = $props();

  let failed = $state(false);
  let playing = $state(false);
  let video = $state<HTMLVideoElement>();
  let holdTimer: ReturnType<typeof setTimeout> | undefined;

  const url = $derived(URL.createObjectURL(attachmentFile(attachment)));
  const motionUrl = $derived(motion ? URL.createObjectURL(attachmentFile(motion)) : undefined);
  $effect(() => {
    const made = [url, motionUrl];
    return () => made.forEach((u) => u && URL.revokeObjectURL(u));
  });

  function startHold() {
    if (!motionUrl) return;
    holdTimer = setTimeout(() => {
      playing = true;
      video?.play().catch(() => (playing = false));
    }, 200);
  }

  function endHold() {
    clearTimeout(holdTimer);
    if (!playing) return;
    playing = false;
    video?.pause();
    if (video) video.currentTime = 0;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }
</script>

<svelte:window {onkeydown} />

<div class="viewer" role="dialog" aria-modal="true" aria-label={attachment.name}>
  <div class="bar">
    <button class="round" onclick={onclose} aria-label={t('Close')}><Icon name="close" /></button>
    <span class="title">{attachment.name}</span>
    <span class="round-space"></span>
  </div>

  <div class="stage">
    {#if isImage(attachment) && !failed}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="photo"
        onpointerdown={startHold}
        onpointerup={endHold}
        onpointercancel={endHold}
        onpointerleave={endHold}
        oncontextmenu={(event) => motionUrl && event.preventDefault()}
      >
        <img src={url} alt="" onerror={() => (failed = true)} />
        {#if motionUrl}
          <!-- svelte-ignore a11y_media_has_caption (the user's own clip; no captions exist) -->
          <video bind:this={video} src={motionUrl} playsinline preload="auto" class:hidden={!playing} onended={endHold}
          ></video>
        {/if}
      </div>
      {#if motionUrl}
        <p class="hint"><Icon name="live" size={16} /> {t('Press and hold to play the Live Photo')}</p>
      {/if}
    {:else if isVideo(attachment) && !failed}
      <!-- svelte-ignore a11y_media_has_caption (the user's own video; no captions exist) -->
      <video src={url} controls playsinline onerror={() => (failed = true)}></video>
    {:else}
      <div class="file">
        <Icon name="file" size={48} />
        <span>{attachment.name}</span>
        <span class="size">{formatBytes(attachment.size)}</span>
      </div>
    {/if}
  </div>

  <div class="bar bottom">
    <button class="action" onclick={() => shareOrDownload(attachmentFile(attachment))}>
      <Icon name="share" />
      <span>{t('Open or save')}</span>
    </button>
    {#if ondelete}
      <button class="action danger" onclick={ondelete}>
        <Icon name="trash" />
        <span>{t('Delete')}</span>
      </button>
    {/if}
  </div>
</div>

<style>
  .viewer {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    flex-direction: column;
    background: #000;
    color: #fff;
    padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
  }
  .bar.bottom {
    justify-content: center;
    gap: 32px;
  }
  .title {
    flex: 1;
    text-align: center;
    font-size: 15px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .round,
  .round-space {
    width: 44px;
    height: 44px;
    flex: none;
  }
  .round {
    display: grid;
    place-items: center;
    padding: 0;
    color: #fff;
  }
  .stage {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }
  .photo {
    position: relative;
    max-width: 100%;
    max-height: 100%;
    min-height: 0;
    display: flex;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    touch-action: manipulation;
  }
  img,
  video {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
  }
  .photo img {
    max-height: calc(100dvh - 180px);
  }
  .photo video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    background: #000;
  }
  .hidden {
    visibility: hidden;
  }
  .hint {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: 13px;
    color: rgba(255, 255, 255, 0.7);
  }
  .file {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 24px;
    text-align: center;
    word-break: break-word;
  }
  .size {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.7);
  }
  .action {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: #fff;
    min-width: 72px;
    padding: 6px;
  }
  .action.danger {
    color: #ff8a80;
  }
</style>
