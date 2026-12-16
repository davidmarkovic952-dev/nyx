// Hand-drawn style line icons, one per ritual. Stroke uses currentColor.
type P = { size?: number };

export const Flame = ({ size = 28 }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M16 29c-5.2 0-9-3.6-9-8.6 0-4.3 2.8-6.8 4.6-9.4.5 2.3 1.6 3.6 3 4.3C14.3 10.6 16 6.6 19.6 3c-.4 4.4 1.7 6.8 3.5 9.2C24.6 14.2 25 16.3 25 19c0 5.6-3.8 10-9 10Z" />
    <path d="M16 29c-2.4 0-4-1.7-4-4 0-2.4 1.8-3.7 3-5.6.4 1.4 1.2 2.2 2.2 2.6.3-1.4.9-2.4 1.8-3.4.6 1.6 1 3 1 4.6 0 3.4-1.8 5.8-4 5.8Z" />
  </svg>
);

export const Hourglass = ({ size = 28 }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M8 3h16M8 29h16" />
    <path d="M10 3c0 6 6 8.5 6 13s-6 7-6 13M22 3c0 6-6 8.5-6 13s6 7 6 13" />
    <path d="M12.5 25.5c1.4-1.6 2.6-2.3 3.5-2.3s2.1.7 3.5 2.3Z" fill="currentColor" stroke="none" opacity=".8" />
    <path d="M13 8.5h6" opacity=".6" />
  </svg>
);

export const Eye = ({ size = 28 }: P) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 16s4.8-8 13-8 13 8 13 8-4.8 8-13 8S3 16 3 16Z" />
    <circle cx="16" cy="16" r="4" />
    <circle cx="16" cy="16" r="1.2" fill="currentColor" stroke="none" />
    <path d="M16 3v2.5M6.5 6.5l1.8 1.8M25.5 6.5l-1.8 1.8" opacity=".6" />
  </svg>
);

export const Moon = ({ size = 34 }: P) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="moon-svg">
    <defs>
      <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#f3d99a" />
        <stop offset="100%" stopColor="#c9a45c" />
      </radialGradient>
    </defs>
    <path d="M26.5 5.5A15 15 0 1 0 34.5 30 12.5 12.5 0 0 1 26.5 5.5Z" fill="url(#moonGlow)" />
  </svg>
);

/** Wax seal shown once a message is sealed. */
export const WaxSeal = ({ size = 96 }: P) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className="wax">
    <defs>
      <radialGradient id="wax" cx="40%" cy="35%" r="70%">
        <stop offset="0%" stopColor="#b8452e" />
        <stop offset="70%" stopColor="#7d2318" />
        <stop offset="100%" stopColor="#5a160f" />
      </radialGradient>
    </defs>
    <path
      d="M50 6c6 0 8 5 13 6s10-2 13 3-1 9 1 14 7 7 6 13-6 6-7 11 3 10-1 14-9 1-14 4-5 9-11 10-9-4-14-5-10 3-14-1-1-9-4-14-8-6-8-12 5-8 5-13-4-10 1-14 9 0 14-2 6-8 12-8Z"
      fill="url(#wax)"
    />
    <circle cx="50" cy="50" r="26" fill="none" stroke="#e9a48f" strokeOpacity=".35" strokeWidth="1.5" />
    <path d="M57 35.5A15.5 15.5 0 1 0 62 60 13 13 0 0 1 57 35.5Z" fill="#f0b29d" fillOpacity=".55" />
  </svg>
);

const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;

export const Shield = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...line} aria-hidden>
    <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />
    <path d="m8.8 12 2.3 2.3 4.3-4.6" />
  </svg>
);

export const Lock = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...line} aria-hidden>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.2" />
    <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
    <path d="M12 14.5v2.2" />
  </svg>
);

export const Key = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...line} aria-hidden>
    <circle cx="8" cy="15" r="4" />
    <path d="m10.9 12.1 8.6-8.6M16.5 6.5l2.5 2.5M14 9l2 2" />
  </svg>
);

export const LinkIcon = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...line} aria-hidden>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
  </svg>
);

export const Check = ({ size = 16 }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...line} strokeWidth={2} aria-hidden>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
