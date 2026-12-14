import React from 'react';

/**
 * One icon set, drawn as strokes in currentColor.
 *
 * Emoji and typographic glyphs (◧ ⌕ ❤ ▤) look different on every device, arrive
 * in their own colours, and sit on their own baselines — the sidebar is the most
 * repeated surface in the product, so it is the last place to leave that to the
 * font. These are 24px lucide-style paths, stroked at 1.8, sized to the text.
 */
export const ICON_PATHS = {
  // the desk
  overview: 'M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zm10-12h8V3h-8v6z',
  patients: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  doctor: 'M12 2v6m0 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm0 8v12M9 22h6M5 12H2m20 0h-3',
  rx: 'M18 2h-3a5 5 0 0 0-5 5c0 2 1 3 1 3l-6 6a2 2 0 1 0 3 3l6-6s1 1 3 1a5 5 0 0 0 0-10h-2M11 7l2 2m5-5-2 2',
  pharmacy: 'M12 2v20M2 12h20M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  invoice: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zM14 2v6h6M8 13h8m-8 4h5',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10z',
  reports: 'M3 3v18h18M7 15l3-4 3 3 5-7',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.06-.4.1-.8.1-1.2z',

  // the patient portal
  home: 'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z',
  receipt: 'M6 2h12v20l-3-2-3 2-3-2-3 2V2zM9 7h6M9 11h6M9 15h4',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 7l-10 6L2 7',

  // controls: every one of these used to be a typed glyph (✕ ⋯ ⏻ ▲ ▼ ↑ ↓ ★ ☆)
  close: 'M18 6 6 18M6 6l12 12',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  power: 'M12 3v9M18.4 6.6a9 9 0 1 1-12.8 0',
  chevronUp: 'm18 15-6-6-6 6',
  chevronRight: 'm9 18 6-6-6-6',
  chevronLeft: 'm15 18-6-6 6-6',
  chevronDown: 'm6 9 6 6 6-6',
  arrowUp: 'M12 19V5M5 12l7-7 7 7',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  star: 'M12 3l2.9 5.9 6.1 1-4.4 4.3 1 6.1L12 17.4 6.4 20.3l1-6.1L3 9.9l6.1-1L12 3z',

  // document kinds and empty states
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
  image: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  warning: 'M12 3 2 20h20L12 3zM12 9v5M12 17h.01',
  check: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
  folder: 'M4 4h5l2 3h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  hospital: 'M4 21V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14M2 21h20M12 7v4M10 9h4M9 21v-4h6v4',
  stethoscope: 'M6 3v6a4 4 0 0 0 8 0V3M4 3h4M12 3h4M18 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 10v5a4 4 0 0 1-8 0M18 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function Ico({ d, name, className = 'h-[18px] w-[18px]', filled = false }: {
  d?: string; name?: IconName; className?: string; filled?: boolean;
}) {
  const path = d ?? (name ? ICON_PATHS[name] : '');
  return (
    <svg viewBox="0 0 24 24" className={`${className} inline-block shrink-0 align-[-0.15em]`}
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}
