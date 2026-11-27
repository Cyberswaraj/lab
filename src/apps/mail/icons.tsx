/* Small inline icons for Mail (24x24, currentColor). */
const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const MailIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3.5 6.5 8.5 6.5 8.5-6.5" />
  </svg>
);
export const InboxIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <path d="M3 13h5l1.5 3h5L16 13h5" />
    <path d="M5.5 5h13L21 13v6H3v-6z" />
  </svg>
);
export const SentIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <path d="M21 3 10 14" />
    <path d="m21 3-7 18-4-7-7-4z" />
  </svg>
);
export const ServerIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <rect x="3" y="4" width="18" height="7" rx="1.5" />
    <rect x="3" y="13" width="18" height="7" rx="1.5" />
    <path d="M7 7.5h.01M7 16.5h.01" />
  </svg>
);
export const LockIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);
export const OpenLockIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 7.5-2" />
  </svg>
);
export const SealIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <circle cx="12" cy="9" r="6" />
    <path d="m9 14-1.5 7L12 18.5 16.5 21 15 14" />
    <path d="m9.5 9 1.8 1.8L14.8 7.3" />
  </svg>
);
export const KeyIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 9-9M17 6l3 3M15 8l2 2" />
  </svg>
);
export const PenIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="m13.5 6.5 4 4" />
  </svg>
);
export const EyeIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
export const TrashIcon = () => (
  <svg viewBox="0 0 24 24" {...s}>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </svg>
);
