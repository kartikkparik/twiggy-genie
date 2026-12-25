// Self-contained premium food scene: inline SVG + CSS only (no images, canvas,
// WebGL or network requests). To swap in a real 3D render later, replace the
// contents of the `.tg-food-scene-art` slot with next/image or a <model-viewer>;
// the page only renders <FoodScene /> and does not need to change.

const FOOD_SCENE_CSS = `
.tg-food-scene {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  aspect-ratio: 560 / 440;
  position: relative;
  user-select: none;
  pointer-events: none;
}
.tg-food-scene-art {
  width: 100%;
  height: 100%;
  transform-origin: 50% 60%;
  animation: tg-food-float 6.2s ease-in-out infinite;
}
.tg-food-scene svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
@keyframes tg-food-float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-10px); }
}
@media (prefers-reduced-motion: reduce) {
  .tg-food-scene-art { animation: none; }
}
`;

export default function FoodScene({ className = '' }: { className?: string }) {
  return (
    <div className={`tg-food-scene ${className}`.trim()} aria-hidden="true">
      <style>{FOOD_SCENE_CSS}</style>
      <div className="tg-food-scene-art" data-slot="food-art">
        <svg viewBox="0 0 560 440" fill="none" xmlns="http://www.w3.org/2000/svg" role="presentation">
          <defs>
            <linearGradient id="tgBunTop" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FDE68A" />
              <stop offset="0.55" stopColor="#FBBF24" />
              <stop offset="1" stopColor="#F59E0B" />
            </linearGradient>
            <linearGradient id="tgBunBottom" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="tgCheese" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FEF08A" />
              <stop offset="1" stopColor="#FACC15" />
            </linearGradient>
            <linearGradient id="tgCup" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#FDBA74" />
              <stop offset="0.45" stopColor="#FB923C" />
              <stop offset="1" stopColor="#EA580C" />
            </linearGradient>
            <linearGradient id="tgFriesBox" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FB923C" />
              <stop offset="1" stopColor="#EA580C" />
            </linearGradient>
            <linearGradient id="tgPizzaCrust" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FBBF24" />
              <stop offset="1" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="tgPizzaCheese" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FDE68A" />
              <stop offset="1" stopColor="#FACC15" />
            </linearGradient>
            <linearGradient id="tgFry" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#FEF3C7" />
              <stop offset="1" stopColor="#FCD34D" />
            </linearGradient>
            <filter id="tgFoodShadow" x="-30%" y="-30%" width="160%" height="180%">
              <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#7C2D12" floodOpacity="0.18" />
            </filter>
            <filter id="tgGroundBlur" x="-30%" y="-80%" width="160%" height="260%">
              <feGaussianBlur stdDeviation="10" />
            </filter>
          </defs>

          {/* Soft orbit line and AI accent marks */}
          <ellipse cx="280" cy="235" rx="232" ry="154" stroke="#F97316" strokeOpacity="0.14" strokeWidth="1.5" strokeDasharray="3 11" />
          <ellipse cx="280" cy="398" rx="205" ry="23" fill="#7C2D12" opacity="0.13" filter="url(#tgGroundBlur)" />
          <ellipse cx="280" cy="400" rx="120" ry="12" fill="#7C2D12" opacity="0.10" filter="url(#tgGroundBlur)" />

          <g className="tg-food-accent">
            <path d="M300 64 C303 82 309 87 327 90 C309 93 303 98 300 116 C297 98 291 93 273 90 C291 87 297 82 300 64 Z" fill="#F97316" opacity="0.9" />
            <path d="M484 70 C486 79 490 83 499 85 C490 87 486 91 484 100 C482 91 478 87 469 85 C478 83 482 79 484 70 Z" fill="#FBBF24" />
            <path d="M66 289 C68 297 71 300 79 302 C71 304 68 307 66 315 C64 307 61 304 53 302 C61 300 64 297 66 289 Z" fill="#F97316" opacity="0.55" />
            <path d="M472 296 C474 303 477 306 484 308 C477 310 474 313 472 320 C470 313 467 310 460 308 C467 306 470 303 472 296 Z" fill="#F59E0B" opacity="0.75" />
            <circle cx="62" cy="140" r="5" fill="#F97316" opacity="0.45" />
            <circle cx="510" cy="196" r="4" fill="#FBBF24" opacity="0.9" />
            <circle cx="42" cy="360" r="4" fill="#FBBF24" opacity="0.7" />
            <circle cx="518" cy="350" r="3" fill="#F97316" opacity="0.45" />
            <circle cx="345" cy="44" r="2.5" fill="#F97316" opacity="0.4" />
            <circle cx="152" cy="72" r="3" fill="#FBBF24" opacity="0.8" />
          </g>

          <g className="tg-food-float">
            {/* Drink (top left) */}
            <g transform="translate(110 136) rotate(-5) scale(0.95)" filter="url(#tgFoodShadow)">
              <path d="M20 -112 L8 -42" stroke="#EA580C" strokeWidth="9" strokeLinecap="round" />
              <path d="M20 -112 L15 -82" stroke="#FED7AA" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
              <path d="M-44 -48 L-33 66 Q-31 78 -19 78 L19 78 Q31 78 33 66 L44 -48 Z" fill="url(#tgCup)" />
              <path d="M-44 -48 L-38 14 Q-24 22 -10 16 Q4 10 18 17 Q30 22 38 14 L44 -48 Z" fill="#FFFFFF" opacity="0.16" />
              <path d="M22 -48 L16 72 Q26 70 30 60 L42 -48 Z" fill="#9A3412" opacity="0.18" />
              <path d="M-50 -74 Q-50 -84 -38 -84 L38 -84 Q50 -84 50 -74 L47 -54 Q46 -46 38 -46 L-38 -46 Q-46 -46 -47 -54 Z" fill="#FFFBF5" stroke="#F1E4D4" strokeWidth="2" />
              <path d="M-44 -74 L44 -74" stroke="#F97316" strokeOpacity="0.25" strokeWidth="3" strokeLinecap="round" />
              <circle cx="2" cy="22" r="24" fill="#FFFFFF" opacity="0.92" />
              <path d="M2 8 C4 17 7 20 16 22 C7 24 4 27 2 36 C0 27 -3 24 -12 22 C-3 20 0 17 2 8 Z" fill="#F97316" />
              <path d="M-34 -34 Q-26 -12 -22 45" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" opacity="0.25" />
            </g>

            {/* Burger (left/center) */}
            <g transform="translate(168 254) rotate(-4) scale(0.95)" filter="url(#tgFoodShadow)">
              <path d="M-80 44 Q-80 84 -58 92 Q0 100 58 92 Q80 84 80 44 Z" fill="url(#tgBunBottom)" />
              <path d="M-62 84 Q0 92 62 84" stroke="#B45309" strokeWidth="3" strokeLinecap="round" opacity="0.35" />
              <rect x="-84" y="24" width="168" height="28" rx="14" fill="#7C2D12" />
              <path d="M-68 31 Q-34 26 -4 33 Q28 40 68 31" stroke="#A16207" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
              <path d="M-88 12 L88 12 L72 35 Q64 22 56 36 Q48 24 38 37 Q30 24 20 35 Q12 24 2 36 Q-6 23 -16 35 Q-24 24 -34 35 Q-42 24 -52 34 Q-60 24 -70 34 Z" fill="url(#tgCheese)" />
              <path d="M-88 8 Q-77 -6 -63 6 Q-51 -7 -37 7 Q-24 -6 -10 7 Q3 -7 17 7 Q30 -6 44 7 Q58 -7 72 6 Q82 -4 88 8 Q77 18 63 10 Q51 20 37 10 Q24 21 10 10 Q-3 21 -17 10 Q-30 21 -44 10 Q-58 20 -72 10 Q-82 17 -88 8 Z" fill="#84CC16" />
              <path d="M-84 6 Q-77 -3 -68 6" stroke="#4D7C0F" strokeWidth="2" opacity="0.45" strokeLinecap="round" />
              <path d="M-80 4 C-80 -66 -54 -88 0 -88 C54 -88 80 -66 80 4 Q80 14 68 14 L-68 14 Q-80 14 -80 4 Z" fill="url(#tgBunTop)" />
              <path d="M-58 -48 C-42 -72 -14 -76 12 -72" stroke="#FEF3C7" strokeWidth="7" strokeLinecap="round" opacity="0.55" />
              <g fill="#FFFBEB" opacity="0.95">
                <ellipse cx="-42" cy="-38" rx="7" ry="3.6" transform="rotate(-24 -42 -38)" />
                <ellipse cx="-12" cy="-58" rx="7" ry="3.6" transform="rotate(-8 -12 -58)" />
                <ellipse cx="24" cy="-56" rx="7" ry="3.6" transform="rotate(8 24 -56)" />
                <ellipse cx="50" cy="-34" rx="7" ry="3.6" transform="rotate(28 50 -34)" />
                <ellipse cx="-22" cy="-24" rx="6.5" ry="3.3" transform="rotate(-12 -22 -24)" />
                <ellipse cx="16" cy="-26" rx="6.5" ry="3.3" transform="rotate(10 16 -26)" />
                <ellipse cx="40" cy="-8" rx="6" ry="3" transform="rotate(18 40 -8)" />
                <ellipse cx="-50" cy="-12" rx="6" ry="3" transform="rotate(-32 -50 -12)" />
              </g>
            </g>

            {/* Fries (bottom right) */}
            <g transform="translate(444 322) rotate(7) scale(0.9)" filter="url(#tgFoodShadow)">
              <g>
                <rect x="-48" y="-82" width="15" height="92" rx="7" transform="rotate(-13 -40 -36)" fill="url(#tgFry)" />
                <rect x="-30" y="-96" width="15" height="102" rx="7" transform="rotate(-5 -22 -45)" fill="#FDE68A" />
                <rect x="-10" y="-102" width="15" height="104" rx="7" transform="rotate(2 0 -50)" fill="url(#tgFry)" />
                <rect x="10" y="-94" width="15" height="100" rx="7" transform="rotate(8 18 -44)" fill="#FDE68A" />
                <rect x="28" y="-84" width="15" height="94" rx="7" transform="rotate(14 36 -37)" fill="url(#tgFry)" />
              </g>
              <path d="M-50 -24 L-40 68 Q-38 80 -26 80 L26 80 Q38 80 40 68 L50 -24 Z" fill="url(#tgFriesBox)" />
              <path d="M-43 -24 L-35 62 Q-34 68 -27 68" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" opacity="0.22" />
              <path d="M26 -24 L19 68 Q34 64 36 54 L46 -24 Z" fill="#9A3412" opacity="0.16" />
              <path d="M-50 -24 L50 -24 L47 -6 Q0 6 -47 -6 Z" fill="#FFFFFF" opacity="0.22" />
              <circle cx="0" cy="30" r="23" fill="#FFFFFF" opacity="0.93" />
              <path d="M0 16 C2 24 5 27 13 29 C5 31 2 34 0 42 C-2 34 -5 31 -13 29 C-5 27 -2 24 0 16 Z" fill="#F97316" />
            </g>

            {/* Pizza slice (top right) */}
            <g transform="translate(384 126) rotate(12) scale(0.9)" filter="url(#tgFoodShadow)">
              <path d="M-32 26 L-8 138 Q0 154 8 138 L32 26 Z" fill="#B45309" opacity="0.8" />
              <path d="M-86 16 Q0 -34 86 16 L16 126 Q0 146 -16 126 Z" fill="url(#tgPizzaCheese)" />
              <path d="M-86 16 Q0 -34 86 16 L76 34 Q0 -6 -76 34 Z" fill="url(#tgPizzaCrust)" />
              <path d="M-74 22 Q0 -16 74 22" stroke="#FDE68A" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
              <path d="M-42 34 Q-28 28 -18 40 Q-12 48 -2 42" stroke="#FEF3C7" strokeWidth="6" strokeLinecap="round" opacity="0.65" />
              <path d="M46 46 Q58 54 46 68 Q38 78 46 88" stroke="#FEF3C7" strokeWidth="6" strokeLinecap="round" opacity="0.6" />
              <g>
                <circle cx="-28" cy="44" r="12" fill="#DC2626" />
                <circle cx="-32" cy="40" r="4" fill="#F87171" opacity="0.7" />
                <circle cx="26" cy="52" r="12" fill="#DC2626" />
                <circle cx="22" cy="48" r="4" fill="#F87171" opacity="0.7" />
                <circle cx="-2" cy="86" r="11" fill="#DC2626" />
                <circle cx="-6" cy="82" r="3.6" fill="#F87171" opacity="0.7" />
                <circle cx="40" cy="28" r="8" fill="#DC2626" />
                <circle cx="-52" cy="30" r="8" fill="#DC2626" />
              </g>
              <g fill="#4D7C0F">
                <ellipse cx="8" cy="52" rx="7" ry="4" transform="rotate(24 8 52)" />
                <ellipse cx="-12" cy="106" rx="6" ry="3.5" transform="rotate(-18 -12 106)" />
              </g>
              <path d="M2 34 L-2 120" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" opacity="0.22" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
