'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User } from './dashboard-types';
import { CITIES } from './dashboard-types';
import GenieAvatar from './GenieAvatar';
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
  const trimmedName = (user.name || '').trim();
  const hasName = trimmedName.length > 0;
  const initials = hasName ? trimmedName.slice(0, 1).toUpperCase() : '';
  const firstName = hasName ? trimmedName.split(/\s+/)[0] : '';

  const [cityOpen, setCityOpen] = useState(false);
  const citySheetRef = useRef<HTMLDivElement | null>(null);
  const cityTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!cityOpen) return;
    const sheet = citySheetRef.current;
    if (!sheet) return;
    const trigger = cityTriggerRef.current;
    sheet.focus();
    function focusables(): HTMLElement[] {
      if (!sheet) return [];
      return Array.from(sheet.querySelectorAll<HTMLElement>('button:not([disabled]), [href]')).filter(
        (el) => el.offsetParent !== null,
      );
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCityOpen(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !sheet?.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      trigger?.focus?.();
    };
  }, [cityOpen]);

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
        <button
          ref={cityTriggerRef}
          type="button"
          className="dash-city"
          onClick={() => setCityOpen(true)}
          disabled={citySaving}
          aria-label="Delivery city"
        >
          <IconPin size={16} />
          <span>{user.profile.city}</span>
          <IconChevronDown size={14} className="dash-city-caret" />
        </button>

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
            {hasName ? initials : <GenieAvatar size={22} />}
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

      {cityOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="d-modal-backdrop" onClick={() => setCityOpen(false)}>
            <div
              ref={citySheetRef}
              className="d-city-sheet"
              role="dialog"
              aria-modal="true"
              aria-labelledby="city-sheet-title"
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="d-sheet-handle" />
              <h3 id="city-sheet-title" className="d-sheet-title">
                Delivery city
              </h3>
              <div className="d-city-list">
                {CITIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`d-city-option ${c === user.profile.city ? 'is-active' : ''}`}
                    onClick={() => {
                      onChangeCity(c);
                      setCityOpen(false);
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </header>
  );
}
