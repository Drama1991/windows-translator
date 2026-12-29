// Monochrome graphite solid icons (top bar) + matching stroke icons (cards).
// Deliberately no colour: volume comes from a hairline highlight + soft
// shadow applied in CSS, per the settled visual spec.

type P = { size?: number };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "currentColor",
  "aria-hidden": true,
});

export const PinIcon = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path
      fillRule="evenodd"
      d="M15.5 2.5a.9.9 0 0 1 .9.9v4.4l3.1 3.1a.9.9 0 0 1-.64 1.54H13.6v6.16a.9.9 0 0 1-1.53.64L10.4 17.6V12.5H5.14A.9.9 0 0 1 4.5 11l3.1-3.1V3.4a.9.9 0 0 1 .9-.9h7.1Zm-5.1 1.8v4.4L8 11h8l-2.4-2.3V4.3h-3.2Z"
      transform="rotate(8 12 12)"
    />
  </svg>
);

export const StarIcon = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path d="m12 2.6 2.95 5.98 6.6.96-4.78 4.66 1.13 6.57L12 17.67l-5.9 3.1 1.13-6.57L2.45 9.54l6.6-.96L12 2.6Z" />
  </svg>
);

export const ScanIcon = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path d="M4 2h5v2.4H4.9a.9.9 0 0 0-.9.9V9H1.6V4.4A2.4 2.4 0 0 1 4 2Zm11 0h5a2.4 2.4 0 0 1 2.4 2.4V9H20v-3.7a.9.9 0 0 0-.9-.9H15V2ZM1.6 15H4v3.7c0 .5.4.9.9.9H9V22H4a2.4 2.4 0 0 1-2.4-2.4V15ZM20 15h2.4v4.6A2.4 2.4 0 0 1 20 22h-5v-2.4h4.1c.5 0 .9-.4.9-.9V15ZM5 11h14a1 1 0 0 1 0 2H5a1 1 0 0 1 0-2Z" />
  </svg>
);

export const ClockIcon = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path
      fillRule="evenodd"
      d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.1 4.6h2.2v5.1l4.3 2.56-1.12 1.88-5.38-3.2V6.6Z"
    />
  </svg>
);

export const SlidersIcon = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path d="M3 6.2h9.2a2.6 2.6 0 1 1 0 1.9H3a.95.95 0 0 1 0-1.9Zm14.4 0H21a.95.95 0 0 1 0 1.9h-3.6a2.6 2.6 0 1 1 0-1.9ZM3 15.9h3.6a2.6 2.6 0 1 1 0 1.9H3a.95.95 0 0 1 0-1.9Zm9.2 0H21a.95.95 0 0 1 0 1.9h-8.8a2.6 2.6 0 1 1 0-1.9Z" />
  </svg>
);

const stroke = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export const SpeakerIcon = ({ size = 17 }: P) => (
  <svg {...stroke(size)}>
    <path d="M11 5 6.6 9H3v6h3.6L11 19V5Z" fill="currentColor" stroke="none" />
    <path d="M15 9.4a4 4 0 0 1 0 5.2M17.7 6.9a7.6 7.6 0 0 1 0 10.2" />
  </svg>
);

export const CopyIcon = ({ size = 17 }: P) => (
  <svg {...stroke(size)}>
    <rect x="9" y="9" width="11" height="11" rx="2.4" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const ReplaceIcon = ({ size = 17 }: P) => (
  <svg {...stroke(size)}>
    <path d="M14.5 3.5H18a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-3.5" />
    <path d="M3 12h13.5M12.8 7.6 17.2 12l-4.4 4.4" />
  </svg>
);

export const SwapIcon = ({ size = 14 }: P) => (
  <svg {...stroke(size)} strokeWidth={2}>
    <path d="M4 8h13M13.5 4.5 17 8l-3.5 3.5M20 16H7M10.5 12.5 7 16l3.5 3.5" />
  </svg>
);

export const ChevronIcon = ({ size = 15 }: P) => (
  <svg {...stroke(size)} strokeWidth={2.1}>
    <path d="m6 9.5 6 6 6-6" />
  </svg>
);

export const BackIcon = ({ size = 17 }: P) => (
  <svg {...stroke(size)} strokeWidth={2.1}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);
