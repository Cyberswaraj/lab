/* Chirp icon: a small bird. 24x24, currentColor. */
export const ChirpIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16 7.5a3 3 0 0 0-5.6-1.5L4 15.5c2.5 2.2 6.6 2.6 9.6.6 2.4-1.6 3.4-4.2 3.1-6.8L20 8.5l-3.4-1.3" />
    <path d="M9 13.5l-2.2 5.5M12 14.8l-.8 4.2" />
    <circle cx="14.6" cy="7.4" r="0.6" fill="currentColor" />
  </svg>
);

const s = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const ReplyIcon = () => (
  <svg {...s}>
    <path d="M4 5h16v11H9l-5 4z" />
  </svg>
);
export const HeartIcon = ({ filled }: { filled?: boolean }) => (
  <svg {...s} fill={filled ? "currentColor" : "none"}>
    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
  </svg>
);
export const RepostIcon = () => (
  <svg {...s}>
    <path d="M7 4L4 7l3 3M4 7h12a3 3 0 0 1 3 3v1M17 20l3-3-3-3M20 17H8a3 3 0 0 1-3-3v-1" />
  </svg>
);
export const GlobeIcon = () => (
  <svg {...s}>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
  </svg>
);
export const GearIcon = () => (
  <svg {...s}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
  </svg>
);
