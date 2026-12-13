<script lang="ts" module>
  // Simple line icons drawn for Samino (24×24, stroked with currentColor).
  const paths: Record<string, string> = {
    today: 'M3 18.5h18M7 18.5a5 5 0 0 1 10 0M12 6.5v2.5M6 10l1.6 1.6M18 10l-1.6 1.6M4 14.5h1.5M18.5 14.5H20',
    journal:
      'M4 5.5C4 4.7 4.7 4 5.5 4H11v16H5.5C4.7 20 4 19.3 4 18.5zM13 4h5.5c.8 0 1.5.7 1.5 1.5v13c0 .8-.7 1.5-1.5 1.5H13z',
    leaf: 'M5 19c0-8 5-14 14-14 0 9-6 14-14 14zM5 19l8-8',
    search: 'M11 4.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM16 16l4.5 4.5',
    settings: 'M4 7h3M11 7h9M4 12h9M17 12h3M4 17h1M9 17h11M9 5v4M15 10v4M7 15v4',
    pencil: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
    note: 'M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8.5 9h7M8.5 13h7M8.5 17h4',
    sunrise: 'M3 18.5h18M7 18.5a5 5 0 0 1 10 0M12 3v6M9.5 5.5L12 3l2.5 2.5',
    moon: 'M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10z',
    phone:
      'M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A17 17 0 0 1 4.5 5.5a2 2 0 0 1 2-2z',
    back: 'M15 5l-7 7 7 7',
    chevron: 'M9.5 6l6 6-6 6',
    share: 'M8 9.5H6v10.5h12V9.5h-2M12 3v12M8.5 6.5L12 3l3.5 3.5',
    speaker: 'M4 9.5h3.5L12 6v12l-4.5-3.5H4zM15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10',
    stop: 'M8 7h8a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z',
    trash: 'M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    circle: 'M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15z',
    shield: 'M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z',
    lock: 'M7 11h10a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 17 20H7a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 7 11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    cloud: 'M7 18.5h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7 9.6a4.5 4.5 0 0 0 0 8.9z',
    download: 'M12 4v11M8 11l4 4 4-4M5 20h14',
    upload: 'M12 15V4M8 8l4-4 4 4M5 20h14',
    plus: 'M12 5v14M5 12h14',
    help: 'M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM9.8 9.8a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.5v.4M12 16.5v.01',
    coffee: 'M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5v2.5M12 3.5v2.5',
    paperclip: 'M15.5 7.5l-6.8 6.8a1.6 1.6 0 0 0 2.3 2.3l7.3-7.3a3.4 3.4 0 0 0-4.8-4.8l-7.4 7.4a5.2 5.2 0 0 0 7.4 7.4l6-6',
    camera: 'M4 8.5A1.5 1.5 0 0 1 5.5 7h2.5l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 9.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
    file: 'M6.5 3.5H14l4.5 4.5v12.5h-12zM13.5 3.5V8.5h5',
    play: 'M8 5.5v13l10.5-6.5z',
    close: 'M6 6l12 12M18 6L6 18',
    live: 'M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z',
    info: 'M12 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15zM12 11v5M12 8v.01',
  };
</script>

<script lang="ts">
  let { name, size = 24, label }: { name: string; size?: number; label?: string } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
>
  <path d={paths[name] ?? paths.circle} />
</svg>
