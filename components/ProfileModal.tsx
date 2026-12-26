'use client';

import { useEffect, useRef, useState } from 'react';
import type { User } from './dashboard-types';
import { ALLERGENS, CITIES, DIETS, inr } from './dashboard-types';
import { IconCheck, IconShield, IconX } from './Icons';

export default function ProfileModal({
  user,
  origin,
  overLimitThreshold,
  onClose,
  onSaved,
}: {
  user: User;
  origin: string;
  overLimitThreshold: number;
  onClose: () => void;
  onSaved: (user: User) => void;
}) {
  const [address, setAddress] = useState(user.profile.address);
  const [city, setCity] = useState(user.profile.city);
  const [diet, setDiet] = useState(user.profile.diet);
  const [budget, setBudget] = useState(String(user.profile.budget));
  const [allergens, setAllergens] = useState<string[]>(user.profile.allergens);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [genToken, setGenToken] = useState('');
  const [genLoading, setGenLoading] = useState(false);
  const [genError, setGenError] = useState('');

  const dialogRef = useRef<HTMLFormElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  // Keep the latest onClose without re-running the mount-only focus effect on
  // every parent re-render (which would steal focus back from the user).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    // Accessibility: remember the trigger, move focus into the dialog, trap Tab
    // inside it while open, close on Escape and restore focus on close.
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const firstField = dialogRef.current?.querySelector<HTMLElement>(
      'input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])',
    );
    firstField?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      restoreFocusRef.current?.focus?.();
    };
  }, []);

  async function handleGenerateToken() {
    setGenError('');
    setGenLoading(true);
    try {
      // Create an MCP token for the SIGNED-IN account (POST /api/auth/me), not a
      // separate anonymous eval user, so the token uses this user's profile and data.
      const res = await fetch('/api/auth/me', { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.token) {
        setGenError(data?.error?.message || 'Could not generate token.');
        return;
      }
      setGenToken(data.token);
    } catch {
      setGenError('Network error. Please try again.');
    } finally {
      setGenLoading(false);
    }
  }

  function toggleAllergen(a: string) {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address,
          city,
          diet,
          budget: Number(budget) || 0,
          allergens,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error?.message || 'Could not save profile.');
        return;
      }
      onSaved(data.user);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function copyEndpoint() {
    const url = `${origin || window.location.origin}/mcp`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="d-modal-backdrop" onClick={onClose}>
      <form
        ref={dialogRef}
        className="d-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={save}
      >
        <header className="d-modal-head">
          <div>
            <p className="d-eyebrow">Your account</p>
            <h2 id="profile-modal-title" className="d-modal-title">
              Preferences
            </h2>
            <p className="d-modal-sub">
              {user.name} · {user.email}
            </p>
          </div>
          <button type="button" className="d-icon-btn" onClick={onClose} aria-label="Close preferences">
            <IconX size={18} />
          </button>
        </header>

        {error && (
          <div className="d-form-error" role="alert">
            {error}
          </div>
        )}

        <div className="d-field">
          <label htmlFor="profile-address">Delivery address</label>
          <input
            id="profile-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Flat 402, Indiranagar, Bengaluru"
            maxLength={300}
          />
        </div>

        <div className="d-grid-2">
          <div className="d-field">
            <label htmlFor="profile-city">City</label>
            <select id="profile-city" value={city} onChange={(e) => setCity(e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="d-field">
            <label htmlFor="profile-budget">Default budget (₹)</label>
            <input
              id="profile-budget"
              type="number"
              min={0}
              max={100000}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </div>
        </div>

        <div className="d-field">
          <label htmlFor="profile-diet">Diet</label>
          <select id="profile-diet" value={diet} onChange={(e) => setDiet(e.target.value)}>
            {DIETS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className="d-field">
          <span className="d-field-label">Allergens (never ordered for you)</span>
          <div className="d-allergen-grid">
            {ALLERGENS.map((a) => {
              const on = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  className={`d-check-pill ${on ? 'is-on' : ''}`}
                  onClick={() => toggleAllergen(a)}
                  aria-pressed={on}
                >
                  {on ? '✓' : '+'} {a.replace('_', ' ')}
                </button>
              );
            })}
          </div>
        </div>

        <div className="d-guard-summary">
          <IconShield size={16} />
          <span>
            Guardrails stay on: {DIETS.find((d) => d.value === diet)?.label ?? diet}
            {allergens.length > 0 ? ` · avoiding ${allergens.join(', ')}` : ' · no allergens set'} · extra
            check above {inr(overLimitThreshold)}.
          </span>
        </div>

        <div className="d-modal-actions">
          <button type="button" className="d-btn d-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="d-btn d-btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </div>

        <div className="d-mcp-box">
          <p className="d-mcp-title">Connect an AI assistant</p>
          <p className="d-mcp-text">
            This same account works over MCP. Point Claude, Cursor or MCP Inspector at this endpoint and send
            your token as <code>Authorization: Bearer &lt;token&gt;</code>.
          </p>
          <div className="d-mcp-endpoint">
            <code>{origin || '/mcp'}/mcp</code>
            <button type="button" className="d-btn d-btn-soft d-btn-sm" onClick={copyEndpoint}>
              {copied ? (
                <>
                  <IconCheck size={14} /> Copied
                </>
              ) : (
                'Copy URL'
              )}
            </button>
          </div>
          <div className="d-mcp-actions">
            <button type="button" className="d-btn d-btn-soft d-btn-sm" onClick={handleGenerateToken} disabled={genLoading}>
              {genLoading ? 'Generating…' : 'Generate token'}
            </button>
            {genToken && (
              <code className="d-mcp-token">{genToken}</code>
            )}
            {genError && <span className="d-mcp-error">{genError}</span>}
          </div>
        </div>
      </form>
    </div>
  );
}
