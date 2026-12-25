import { useId } from 'react';

// Fallback dish illustration. The backend dataset has no image fields, so every
// dish card uses this inline SVG placeholder instead of a stock photo. Replace
// it with next/image when real dish photos exist in the data.

type Variant = 'pizza' | 'burger' | 'dosa' | 'rice' | 'noodles' | 'dessert' | 'plate';

function variantFor(name: string): Variant {
  const n = name.toLowerCase();
  if (/pizza/.test(n)) return 'pizza';
  if (/(burger|sandwich|vada pav|pav bhaji)/.test(n)) return 'burger';
  if (/(dosa|uttapam|idli|appam|uttappa)/.test(n)) return 'dosa';
  if (/(biryani|rice|pulao|pongal|pulaav)/.test(n)) return 'rice';
  if (/(noodle|manchurian|chilli|schezwan|chowmein|hakka|chopsuey|dim sum)/.test(n)) return 'noodles';
  if (
    /(gulab|jamun|rasmalai|kulfi|halwa|brownie|cake|kheer|sweet|dessert|laddu|modak|jalebi|payasam|phirni|barfi|custard|chikki|rabri)/.test(
      n,
    )
  ) {
    return 'dessert';
  }
  return 'plate';
}

export default function DishArt({ name, size = 72 }: { name: string; size?: number }) {
  const variant = variantFor(name);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <span
      className="dish-art"
      style={{ width: size, height: size }}
      data-dish-art={variant}
      data-image-fallback="true"
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
        <defs>
          <linearGradient id={`${uid}dishBg`} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFF7ED" />
            <stop offset="1" stopColor="#FFE8D1" />
          </linearGradient>
          <linearGradient id={`${uid}dishGold`} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#FDE68A" />
            <stop offset="1" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id={`${uid}dishOrange`} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#FB923C" />
            <stop offset="1" stopColor="#EA580C" />
          </linearGradient>
          <linearGradient id={`${uid}dishGreen`} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#86EFAC" />
            <stop offset="1" stopColor="#16A34A" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="18" fill={`url(#${uid}dishBg)`} />
        <ellipse cx="32" cy="53" rx="21" ry="4" fill="#7C2D12" opacity="0.1" />

        {variant === 'pizza' && (
          <g>
            <path d="M32 10 15 49c3 3 7 4 10 1L49 24 32 10Z" fill={`url(#${uid}dishGold)`} />
            <path d="M32 15 19 46c2 1.6 4.4 1.5 6.4-.2L44 25 32 15Z" fill="#FEF3C7" />
            <circle cx="30" cy="27" r="3.4" fill="#DC2626" />
            <circle cx="36" cy="35" r="3.4" fill="#DC2626" />
            <circle cx="27" cy="40" r="3.1" fill="#DC2626" />
            <circle cx="24" cy="32" r="2.5" fill="#16A34A" opacity="0.85" />
            <circle cx="33" cy="42" r="2.2" fill="#16A34A" opacity="0.85" />
            <path d="M33 11 49 25" stroke="#B45309" strokeWidth="5" strokeLinecap="round" />
          </g>
        )}

        {variant === 'burger' && (
          <g>
            <path d="M16 46c0 4 3 6 7 6h18c4 0 7-2 7-6H16Z" fill={`url(#${uid}dishGold)`} />
            <rect x="14" y="37" width="36" height="7" rx="3.5" fill="#7C2D12" />
            <path d="M14 35c6-3 10 2 16 0s11-2 20 0v4H14v-4Z" fill={`url(#${uid}dishGold)`} />
            <path d="M15 34c0-11 7-18 17-18s17 7 17 18c0 3-2 4-5 4H20c-3 0-5-1-5-4Z" fill={`url(#${uid}dishGold)`} />
            <ellipse cx="25" cy="24" rx="2.4" ry="1.2" transform="rotate(-20 25 24)" fill="#FFFBEB" />
            <ellipse cx="34" cy="21" rx="2.4" ry="1.2" transform="rotate(8 34 21)" fill="#FFFBEB" />
            <ellipse cx="41" cy="28" rx="2.3" ry="1.2" transform="rotate(24 41 28)" fill="#FFFBEB" />
          </g>
        )}

        {variant === 'dosa' && (
          <g>
            <ellipse cx="32" cy="42" rx="24" ry="8" fill="#FDE9D2" stroke="#F5D5B3" strokeWidth="1.5" />
            <path d="M13 34c4-9 13-14 23-12 8 1.6 14 7 15 13-3 5-10 7-19 7-9 0-16-2-19-8Z" fill={`url(#${uid}dishGold)`} />
            <path d="M17 33c4-7 12-11 20-9 5 1 9 4 11 8" stroke="#B45309" strokeWidth="1.8" strokeLinecap="round" opacity="0.4" />
            <path d="M22 30c3-4 8-6 13-5" stroke="#FEF3C7" strokeWidth="2.4" strokeLinecap="round" opacity="0.8" />
            <circle cx="48" cy="26" r="6" fill={`url(#${uid}dishOrange)`} />
            <circle cx="48" cy="26" r="3.4" fill="#FEF3C7" opacity="0.75" />
            <circle cx="14" cy="25" r="4.6" fill={`url(#${uid}dishGreen)`} />
          </g>
        )}

        {variant === 'rice' && (
          <g>
            <path d="M14 34c0 11 8 18 18 18s18-7 18-18H14Z" fill={`url(#${uid}dishOrange)`} />
            <path d="M14 34h36v3H14v-3Z" fill="#FFFFFF" opacity="0.28" />
            <path d="M17 34c2-8 8-13 15-13s13 5 15 13c-4 4-9 6-15 6s-11-2-15-6Z" fill="#FEF3C7" />
            <g fill="#F59E0B">
              <ellipse cx="25" cy="30" rx="2.6" ry="1.3" transform="rotate(-24 25 30)" />
              <ellipse cx="34" cy="27" rx="2.6" ry="1.3" transform="rotate(14 34 27)" />
              <ellipse cx="40" cy="32" rx="2.4" ry="1.2" transform="rotate(28 40 32)" />
            </g>
            <circle cx="30" cy="24" r="2.4" fill="#16A34A" />
            <path d="M28 48c3 1 8 1 11 0" stroke="#7C2D12" strokeWidth="2" strokeLinecap="round" opacity="0.28" />
          </g>
        )}

        {variant === 'noodles' && (
          <g>
            <path d="M13 33c0 12 8 19 19 19s19-7 19-19H13Z" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1.5" />
            <path d="M16 33c1-3 4-5 8-4 3 1 5 4 8 3s6-4 9-3c3 1 5 2 7 4H16Z" fill={`url(#${uid}dishGold)`} />
            <path d="M22 26c2-5 5-7 6-4s5 2 6-2 4-1 4 3" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
            <circle cx="25" cy="44" r="2.4" fill="#16A34A" />
            <circle cx="39" cy="45" r="2.4" fill="#DC2626" />
            <path d="M36 10 47 32" stroke="#92400E" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M42 10 51 30" stroke="#B45309" strokeWidth="2.6" strokeLinecap="round" />
          </g>
        )}

        {variant === 'dessert' && (
          <g>
            <path d="M19 30h26l-3 20c-.3 2-2 3.5-4 3.5H26c-2 0-3.7-1.5-4-3.5l-3-20Z" fill="#FFFFFF" stroke="#F1E4D4" strokeWidth="1.5" />
            <path d="M20 31c2-7 8-10 12-10s10 3 12 10c-3 5-8 7-12 7s-9-2-12-7Z" fill={`url(#${uid}dishOrange)`} />
            <path d="M27 24c2-3 5-5 9-4" stroke="#FFF7ED" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
            <circle cx="35" cy="16" r="3.6" fill="#DC2626" />
            <path d="M35 12c1-2 3-3 5-3" stroke="#16A34A" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M24 42h16" stroke="#F97316" strokeWidth="2.4" strokeLinecap="round" opacity="0.35" />
          </g>
        )}

        {variant === 'plate' && (
          <g>
            <ellipse cx="32" cy="36" rx="25" ry="17" fill="#FFFFFF" stroke="#F1E4D4" strokeWidth="1.5" />
            <ellipse cx="32" cy="36" rx="18" ry="11.5" fill="#FFF7ED" />
            <path d="M18 34c0-6 6-11 14-11s14 5 14 11c0 4-6 7-14 7s-14-3-14-7Z" fill={`url(#${uid}dishOrange)`} />
            <path d="M23 31c3-4 8-6 13-5" stroke="#FFF7ED" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
            <circle cx="45" cy="24" r="5.5" fill={`url(#${uid}dishGold)`} />
            <path d="M45 21v6M42.5 24h5" stroke="#B45309" strokeWidth="1.4" strokeLinecap="round" opacity="0.6" />
            <circle cx="29" cy="31" r="2.2" fill="#16A34A" />
          </g>
        )}
      </svg>
    </span>
  );
}
