'use client';

import { useCallback, useEffect, useState } from 'react';
import AuthScreen from '../components/AuthScreen';
import type { AuthUser } from '../components/AuthScreen';
import Dashboard from '../components/Dashboard';
import type { User } from '../components/dashboard-types';

export default function HomePage() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    setOrigin(window.location.origin);
    (async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        }
      } catch {
        // stay logged out on network errors
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleAuth = useCallback((u: AuthUser) => {
    setUser(u as User);
  }, []);

  if (loading) {
    return (
      <div className="auth-loading">
        <div className="auth-loading-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none">
            <path d="M12 2.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5L4.5 10 10 8l2-5.5Z" fill="currentColor" />
          </svg>
        </div>
        <div className="auth-loading-text">Warming up the Genie…</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuth={handleAuth} />;
  }

  return <Dashboard user={user} origin={origin} onUserChange={setUser} onLogout={() => setUser(null)} />;
}
