import { useId } from 'react';

// Custom Genie avatar: a small orange gradient tile with a lamp and sparkles.
// Inline SVG so it stays crisp and shares the auth screen's illustration style.

export default function GenieAvatar({
  size = 40,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <span
      className={`genie-avatar ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 48 48" width={size} height={size} fill="none">
        <defs>
          <linearGradient id={`${uid}genieTile`} x1="6" y1="4" x2="42" y2="46" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FDBA74" />
            <stop offset="0.5" stopColor="#F97316" />
            <stop offset="1" stopColor="#EA580C" />
          </linearGradient>
        </defs>
        <rect width="48" height="48" rx="15" fill={`url(#${uid}genieTile)`} />
        <rect x="1" y="1" width="46" height="46" rx="14" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1.4" />
        {/* Sparkle trail */}
        <path
          d="M35.5 10.5c.5 2 1.2 2.7 3.2 3.2-2 .5-2.7 1.2-3.2 3.2-.5-2-1.2-2.7-3.2-3.2 2-.5 2.7-1.2 3.2-3.2Z"
          fill="#FFF7ED"
          opacity="0.95"
        />
        <circle cx="10.5" cy="12" r="1.5" fill="#FFF7ED" opacity="0.75" />
        <circle cx="38" cy="30" r="1.3" fill="#FFF7ED" opacity="0.65" />
        {/* Genie lamp */}
        <path d="M11.5 28.5c-2.8 0-4.2-2.4-1.8-4" stroke="#FFF7ED" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M36.5 27.5c3.4-.3 4.4 3.2 1.2 4.3" stroke="#FFF7ED" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="24" cy="31" rx="9.5" ry="6.2" fill="#FFF7ED" />
        <path d="M17 35.6h14" stroke="#FFF7ED" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="24" cy="25.6" rx="4.2" ry="2" fill="#FFEDD5" />
        <circle cx="24" cy="22.8" r="1.6" fill="#FFF7ED" />
        <path d="M18.5 29.4c1.6 1 3.4 1.5 5.5 1.5s3.9-.5 5.5-1.5" stroke="#FDBA74" strokeWidth="1.4" strokeLinecap="round" />
        <ellipse cx="21" cy="30" rx="2" ry="1" fill="#FFFFFF" opacity="0.5" />
      </svg>
    </span>
  );
}
