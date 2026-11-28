import type { ReactNode, SVGProps } from "react";

/*
 * Line icons for the shell, the UI kit and file types. 24x24 viewBox, 1.75 stroke, currentColor.
 * Use: <Icon.folder /> or icon={<Icon.folder />} in manifests.
 */

const svg = (children: ReactNode) =>
  function SvgIcon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg
        viewBox="0 0 24 24"
        width="1em"
        height="1em"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        {children}
      </svg>
    );
  };

export const Icon = {
  folder: svg(<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h9A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />),
  folderOpen: svg(
    <>
      <path d="M3 17.5V7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h7A1.5 1.5 0 0 1 19 9.5V11" />
      <path d="M3 17.5 5.6 11.9A1.5 1.5 0 0 1 7 11h13.2a.8.8 0 0 1 .7 1.1l-2.3 5.9a1.5 1.5 0 0 1-1.4 1H4.5A1.5 1.5 0 0 1 3 17.5" />
    </>,
  ),
  file: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </>,
  ),
  fileText: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </>,
  ),
  fileCode: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M10 12l-2 2 2 2M14 12l2 2-2 2" />
    </>,
  ),
  fileLock: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <rect x="9" y="13" width="6" height="5" rx="1" />
      <path d="M10.5 13v-1.5a1.5 1.5 0 0 1 3 0V13" />
    </>,
  ),
  fileSig: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M8.5 16.5c1-2 2-3 2.5-2s-.5 2.5.5 2.5 1.5-1.5 2.5-1.5.5 1 1.5 1" />
    </>,
  ),
  fileKey: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <circle cx="10" cy="15" r="2" />
      <path d="M12 15h4M15 15v1.5" />
    </>,
  ),
  fileHash: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M10 11l-1 8M14 11l-1 8M8 13.5h7M7.5 16.5h7" />
    </>,
  ),
  fileImage: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <circle cx="9.5" cy="12" r="1.25" />
      <path d="m19 17-3.5-3.5L8 21" />
    </>,
  ),
  package: svg(
    <>
      <path d="M12 3 4 7v10l8 4 8-4V7z" />
      <path d="m4 7 8 4 8-4M12 11v10" />
    </>,
  ),
  binary: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <rect x="8" y="12" width="2.5" height="5" rx="1" />
      <path d="M13.5 12h1.5v5M13.5 17h3" />
    </>,
  ),
  editor: svg(
    <>
      <path d="M13 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
      <path d="M18.4 3.6a2 2 0 0 1 2.8 2.8L13 14.6l-3.5.9.9-3.5z" />
    </>,
  ),
  opener: svg(
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12" />
      <circle cx="12" cy="12" r="3" />
    </>,
  ),
  home: svg(<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />),
  desktop: svg(
    <>
      <rect x="3" y="4" width="18" height="12.5" rx="1.5" />
      <path d="M8.5 20h7M12 16.5V20" />
    </>,
  ),
  documents: svg(
    <>
      <path d="M8 7V5a2 2 0 0 1 2-2h5l4 4v10a2 2 0 0 1-2 2h-2" />
      <path d="M14 7H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-9z" />
    </>,
  ),
  download: svg(<path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" />),
  upload: svg(<path d="M12 15.5V4m0 0L7.5 8.5M12 4l4.5 4.5M5 19.5h14" />),
  plus: svg(<path d="M12 5v14M5 12h14" />),
  folderPlus: svg(
    <>
      <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h9A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
      <path d="M12 11v5M9.5 13.5h5" />
    </>,
  ),
  filePlus: svg(
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M12 11.5v6M9 14.5h6" />
    </>,
  ),
  trash: svg(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />),
  pencil: svg(<path d="M15.5 4.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" />),
  save: svg(
    <>
      <path d="M5 3h11l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1" />
      <path d="M8 3v5h7V3M8 21v-6h8v6" />
    </>,
  ),
  open: svg(<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />),
  back: svg(<path d="M15 5l-7 7 7 7" />),
  forward: svg(<path d="m9 5 7 7-7 7" />),
  up: svg(<path d="M12 19V5m0 0-6 6m6-6 6 6" />),
  chevronDown: svg(<path d="m6 9 6 6 6-6" />),
  chevronRight: svg(<path d="m9 6 6 6-6 6" />),
  chevronLeft: svg(<path d="m15 6-6 6 6 6" />),
  close: svg(<path d="M6 6l12 12M18 6 6 18" />),
  minimize: svg(<path d="M6 12h12" />),
  maximize: svg(<rect x="5.5" y="5.5" width="13" height="13" rx="1.5" />),
  restore: svg(
    <>
      <rect x="4.5" y="8.5" width="11" height="11" rx="1.5" />
      <path d="M8.5 8.5V6a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 19.5 6v8a1.5 1.5 0 0 1-1.5 1.5h-2.5" />
    </>,
  ),
  check: svg(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  checkCircle: svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 3 3 5-6" />
    </>,
  ),
  xCircle: svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>,
  ),
  info: svg(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>,
  ),
  alert: svg(
    <>
      <path d="M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0" />
      <path d="M12 9.5v4M12 17h.01" />
    </>,
  ),
  copy: svg(
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>,
  ),
  grid: svg(
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
    </>,
  ),
  list: svg(<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />),
  user: svg(
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20.5c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />
    </>,
  ),
  userPlus: svg(
    <>
      <circle cx="10" cy="8" r="4" />
      <path d="M3 20.5c1.4-3.4 4-5 7-5 1.3 0 2.6.3 3.7.9M19 14v6M16 17h6" />
    </>,
  ),
  users: svg(
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c1.2-3.2 3.6-4.6 6.5-4.6s5.3 1.4 6.5 4.6M16 4.6a3.5 3.5 0 0 1 0 6.8M18 15.6c1.6.6 2.8 2 3.5 4.4" />
    </>,
  ),
  logout: svg(<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />),
  reset: svg(<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />),
  lock: svg(
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </>,
  ),
  book: svg(
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
      <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5" />
    </>,
  ),
  sidebar: svg(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4v16" />
    </>,
  ),
  arrowRight: svg(<path d="M5 12h14m0 0-6-6m6 6-6 6" />),
  search: svg(
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.4-4.4" />
    </>,
  ),
  sun: svg(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>),
  sparkle: svg(<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />),
  shield: svg(<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8.3 7.5 9.5 4.3-1.2 7.5-5 7.5-9.5V6z" />),
  more: svg(<path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />),
};

export type IconName = keyof typeof Icon;
