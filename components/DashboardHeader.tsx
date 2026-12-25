'use client';

import type { User } from './dashboard-types';
import { CITIES } from './dashboard-types';
import { IconCart, IconChevronDown, IconLogout, IconPin } from './Icons';

export default function DashboardHeader({
  user,
  cartCount,
  sideOpen,
  onToggleSide,
  onOpenProfile,
  onLogout,
  loggingOut,
  onChangeCity,
  citySaving,
}: {
  user: User;
  cartCount: number;
  sideOpen: boolean;
  onToggleSide: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
  loggingOut: boolean;
  onChangeCity: (city: string) => void;
  citySaving: boolean;
}) {
  const initials = (user.name || user.email || 'U').trim().slice(0, 1).toUpperCase();
  const firstName = (user.name || 'there').trim().split(/\s+/)[0];

  return (
    <header className="dash-topbar">
      <div className="dash-brand">
        <span className="dash-brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
            <path d="M12 2.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5L4.5 10 10 8l2-5.5Z" fill="currentColor" />
            <circle cx="19" cy="17.5" r="1.7" fill="currentColor" opacity="0.8" />
            <circle cx="5" cy="18.5" r="1.2" fill="currentColor" opacity="0.65" />
          </svg>
        </span>
        <span className="dash-brand-name">
          Twiggy <span>Genie</span>
        </span>
      </div>

      <div className="dash-top-actions">
        <label className="dash-city" title="Delivery city">
          <IconPin size={16} />
          <span className="dash-sr">Delivery city</span>
          <select
            value={user.profile.city}
            onChange={(e) => onChangeCity(e.target.value)}
            disabled={citySaving}
            aria-label="Delivery city"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <IconChevronDown size={14} className="dash-city-caret" />
        </label>

        <button
          type="button"
          className="dash-side-toggle"
          onClick={onToggleSide}
          aria-expanded={sideOpen}
          aria-controls="dash-side-panel"
        >
          <IconCart size={17} />
          <span className="dash-side-toggle-text">Cart &amp; orders</span>
          {cartCount > 0 && <span className="dash-count">{cartCount}</span>}
        </button>

        <button
          type="button"
          className="dash-profile-btn"
          onClick={onOpenProfile}
          aria-label="Open profile and preferences"
        >
          <span className="dash-avatar" aria-hidden="true">
            {initials}
          </span>
          <span className="dash-profile-name">{firstName}</span>
        </button>

        <button
          type="button"
          className="dash-logout-btn"
          onClick={onLogout}
          disabled={loggingOut}
          aria-label="Log out"
          title="Log out"
        >
          <IconLogout size={17} />
          <span className="dash-logout-text">{loggingOut ? 'Logging out…' : 'Log out'}</span>
        </button>
      </div>
    </header>
  );
}
