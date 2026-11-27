/** Torrents icon: a swarm of peers around a downward arrow. 24x24, currentColor. */
export function TorrentIcon({ size = "1em" }: { size?: number | string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 7v9m-3.5-3.5L12 16l3.5-3.5" />
      <circle cx="12" cy="3.5" r="1.5" />
      <circle cx="4" cy="8" r="1.5" />
      <circle cx="20" cy="8" r="1.5" />
      <circle cx="4.5" cy="17" r="1.5" />
      <circle cx="19.5" cy="17" r="1.5" />
      <path d="M8 20.5h8" />
    </svg>
  );
}
