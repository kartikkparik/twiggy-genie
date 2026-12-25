import { useId } from 'react';

// Small 3D-style inline SVG illustrations for the empty cart and empty orders
// states. No images or network requests.

function sharedDefs(uid: string) {
  return (
  <defs>
    <linearGradient id={`${uid}emptyOrange`} x1="0" y1="0" x2="1" y2="1">
      <stop stopColor="#FDBA74" />
      <stop offset="0.55" stopColor="#F97316" />
      <stop offset="1" stopColor="#EA580C" />
    </linearGradient>
    <linearGradient id={`${uid}emptyCream`} x1="0" y1="0" x2="0" y2="1">
      <stop stopColor="#FFF7ED" />
      <stop offset="1" stopColor="#FFE8D1" />
    </linearGradient>
    <linearGradient id={`${uid}emptyGold`} x1="0" y1="0" x2="1" y2="1">
      <stop stopColor="#FDE68A" />
      <stop offset="1" stopColor="#F59E0B" />
    </linearGradient>
  </defs>
  );
}

export function EmptyCartArt() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <div className="empty-art" aria-hidden="true">
      <svg viewBox="0 0 160 124" width="148" height="115" fill="none">
        {sharedDefs(uid)}
        <ellipse cx="80" cy="108" rx="52" ry="9" fill="#7C2D12" opacity="0.08" />
        <circle cx="80" cy="60" r="46" fill={`url(#${uid}emptyCream)`} />
        <circle cx="80" cy="60" r="46" stroke="#F97316" strokeOpacity="0.14" strokeWidth="1.5" strokeDasharray="3 8" />
        {/* Bag */}
        <path d="M54 50h52l-4.5 44c-.4 4-3.6 6.5-7.5 6.5H66c-3.9 0-7.1-2.5-7.5-6.5L54 50Z" fill={`url(#${uid}emptyOrange)`} />
        <path d="M54 50h52l-1 10H55l-1-10Z" fill="#FFFFFF" opacity="0.22" />
        <path d="M66 50v-6a14 14 0 0 1 28 0v6" stroke="#FDBA74" strokeWidth="5" strokeLinecap="round" />
        <path d="M63 64l3.4 30" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" opacity="0.22" />
        <circle cx="80" cy="76" r="15" fill="#FFFFFF" opacity="0.94" />
        <path d="M80 65c1.5 5.6 3.8 7.9 9.4 9.4-5.6 1.5-7.9 3.8-9.4 9.4-1.5-5.6-3.8-7.9-9.4-9.4 5.6-1.5 7.9-3.8 9.4-9.4Z" fill="#F97316" />
        {/* Floating food accents */}
        <circle cx="126" cy="34" r="11" fill={`url(#${uid}emptyGold)`} />
        <path d="M121 34c2-3 6-4 9-2" stroke="#B45309" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        <path d="M30 42c1.1 4.2 2.8 5.9 7 7-4.2 1.1-5.9 2.8-7 7-1.1-4.2-2.8-5.9-7-7 4.2-1.1 5.9-2.8 7-7Z" fill="#F97316" opacity="0.55" />
        <circle cx="36" cy="88" r="3.4" fill="#FBBF24" opacity="0.9" />
        <circle cx="132" cy="82" r="2.8" fill="#F97316" opacity="0.5" />
      </svg>
    </div>
  );
}

export function EmptyOrdersArt() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <div className="empty-art" aria-hidden="true">
      <svg viewBox="0 0 160 124" width="148" height="115" fill="none">
        {sharedDefs(uid)}
        <ellipse cx="80" cy="108" rx="50" ry="9" fill="#7C2D12" opacity="0.08" />
        <circle cx="80" cy="60" r="46" fill={`url(#${uid}emptyCream)`} />
        <circle cx="80" cy="60" r="46" stroke="#F97316" strokeOpacity="0.14" strokeWidth="1.5" strokeDasharray="3 8" />
        {/* Receipt */}
        <path d="M56 24h48v66l-8-5.5L88 90l-8-5.5L72 90l-8-5.5L56 90V24Z" fill="#FFFFFF" stroke="#F1E4D4" strokeWidth="2" />
        <rect x="65" y="34" width="30" height="6" rx="3" fill="#FDBA74" />
        <rect x="65" y="46" width="22" height="4.5" rx="2.2" fill="#F1E4D4" />
        <rect x="65" y="55" width="26" height="4.5" rx="2.2" fill="#F1E4D4" />
        <rect x="65" y="64" width="16" height="4.5" rx="2.2" fill="#F1E4D4" />
        {/* Clock badge */}
        <circle cx="106" cy="74" r="18" fill={`url(#${uid}emptyOrange)`} />
        <circle cx="106" cy="74" r="13" fill="#FFFFFF" opacity="0.94" />
        <path d="M106 66v8l5.5 3.4" stroke="#F97316" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {/* Accents */}
        <path d="M30 34c1.1 4.2 2.8 5.9 7 7-4.2 1.1-5.9 2.8-7 7-1.1-4.2-2.8-5.9-7-7 4.2-1.1 5.9-2.8 7-7Z" fill="#F97316" opacity="0.55" />
        <circle cx="34" cy="86" r="3.2" fill="#FBBF24" opacity="0.9" />
        <circle cx="130" cy="40" r="3" fill="#F97316" opacity="0.45" />
      </svg>
    </div>
  );
}
