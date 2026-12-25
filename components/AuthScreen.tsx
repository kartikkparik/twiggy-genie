'use client';

import { useState } from 'react';
import FoodScene from './FoodScene';

export interface AuthProfile {
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: string;
  allergens: string[];
  budget: number;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  profile: AuthProfile;
}

type AuthView = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function BrandMark() {
  return (
    <span className="auth-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
        <path
          d="M12 2.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5L4.5 10 10 8l2-5.5Z"
          fill="currentColor"
        />
        <circle cx="19" cy="17.5" r="1.7" fill="currentColor" opacity="0.8" />
        <circle cx="5" cy="18.5" r="1.2" fill="currentColor" opacity="0.65" />
      </svg>
    </span>
  );
}

export default function AuthScreen({ onAuth }: { onAuth: (user: AuthUser) => void }) {
  const [view, setView] = useState<AuthView>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [pendingEmail, setPendingEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [loginNeedsVerify, setLoginNeedsVerify] = useState(false);

  function clearMessages() {
    setError('');
    setNotice('');
  }

  function goToLogin(message = '') {
    setView('login');
    setCode('');
    setPassword('');
    setConfirmPassword('');
    setLoginNeedsVerify(false);
    setError('');
    setNotice(message);
  }

  function goToSignup() {
    setView('signup');
    setCode('');
    setPassword('');
    setConfirmPassword('');
    setLoginNeedsVerify(false);
    clearMessages();
  }

  function goToVerify(targetEmail: string, message = '') {
    setPendingEmail(targetEmail);
    setEmail(targetEmail);
    setView('verify');
    setCode('');
    setPassword('');
    setConfirmPassword('');
    setLoginNeedsVerify(false);
    setError('');
    setNotice(message);
  }

  function goToForgot() {
    setView('forgot');
    setCode('');
    setPassword('');
    setConfirmPassword('');
    setLoginNeedsVerify(false);
    clearMessages();
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    setLoginNeedsVerify(false);
    if (!validEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        onAuth(data.user);
        return;
      }
      if (res.status === 403 && (data?.error?.code === 'EMAIL_NOT_VERIFIED' || data?.verification_required)) {
        setPendingEmail(data?.email || email.trim().toLowerCase());
        setLoginNeedsVerify(true);
        setError(data?.error?.message || 'Please verify your email first. Enter the code we sent, or request a new code.');
        return;
      }
      setError(data?.error?.message || 'Email or password is incorrect.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignupSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    const name = fullName.trim();
    if (name.length < 2 || name.length > 60) {
      setError('Name must be 2 to 60 characters.');
      return;
    }
    if (!validEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email: email.trim(),
          password,
          confirm_password: confirmPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error?.message || 'Could not start signup. Please try again.');
        return;
      }
      const target = data?.email || email.trim().toLowerCase();
      goToVerify(target, `We sent a 6-digit code to ${target}. It expires in 10 minutes.`);
      setFullName('');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/signup/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: pendingEmail, code }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error?.message || 'Could not verify this code. Please try again.');
        return;
      }
      onAuth(data.user);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendSignup(targetEmail = pendingEmail): Promise<boolean> {
    clearMessages();
    if (!validEmail(targetEmail)) {
      setError('Enter a valid email address.');
      return false;
    }
    setResending(true);
    try {
      const res = await fetch('/api/auth/signup/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error?.message || 'Could not send a new code. Please try again.');
        return false;
      }
      setCode('');
      setNotice(`A new code was sent to ${targetEmail}.`);
      return true;
    } catch {
      setError('Network error. Please try again.');
      return false;
    } finally {
      setResending(false);
    }
  }

  async function handleResendFromLogin() {
    const target = pendingEmail || email.trim().toLowerCase();
    const ok = await handleResendSignup(target);
    if (ok) {
      goToVerify(target, `A new code was sent to ${target}.`);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    if (!validEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error?.message || 'Could not send a reset code. Please try again.');
        return;
      }
      const target = email.trim().toLowerCase();
      setPendingEmail(target);
      setEmail(target);
      setCode('');
      setPassword('');
      setConfirmPassword('');
      setView('reset');
      setNotice(data?.message || 'If an account exists for this email, we sent a 6-digit code.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearMessages();
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: pendingEmail || email.trim(),
          code,
          password,
          confirm_password: confirmPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error?.message || 'Could not update your password. Please try again.');
        return;
      }
      const updatedEmail = pendingEmail || email.trim();
      setEmail(updatedEmail);
      goToLogin('Password updated. Log in with your new password.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetResend() {
    const target = pendingEmail || email.trim();
    clearMessages();
    if (!validEmail(target)) {
      setError('Enter a valid email address.');
      return;
    }
    setResending(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: target }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error?.message || 'Could not send a new code. Please try again.');
        return;
      }
      setCode('');
      setNotice(`If an account exists for ${target}, we sent a new 6-digit code.`);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setResending(false);
    }
  }

  function onCodeChange(value: string) {
    setCode(value.replace(/\D/g, '').slice(0, 6));
  }

  return (
    <div className="auth-shell">
      <aside className="auth-left">
        <div className="auth-brand">
          <BrandMark />
          <span className="auth-brand-name">
            Twiggy <span>Genie</span>
          </span>
        </div>

        <div className="auth-hero">
          <h1 className="auth-headline">
            Good food.
            <br />
            Great mood.
            <br />
            <span>Zero hassle.</span>
          </h1>
          <p className="auth-sub">
            Find restaurants and order by talking to AI — in Twiggy chat or any MCP assistant.
          </p>
        </div>

        <div className="auth-scene">
          <FoodScene />
        </div>
      </aside>

      <main className="auth-right">
        <div className="auth-center">
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className="auth-notice" role="status">
              {notice}
            </div>
          )}

          {view === 'login' && (
            <>
              <div className="auth-head">
                <h2 className="auth-title">Welcome back</h2>
                <p className="auth-subtitle">Log in to continue ordering with Twiggy Genie.</p>
              </div>
              <form className="auth-form" onSubmit={handleLoginSubmit} noValidate>
                <div className="auth-field">
                  <label htmlFor="login-email">Email</label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="auth-field">
                  <div className="auth-label-row">
                    <label htmlFor="login-password">Password</label>
                    <button type="button" className="auth-link" onClick={goToForgot}>
                      Forgot password?
                    </button>
                  </div>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <button className="auth-btn" type="submit" disabled={submitting}>
                  {submitting ? 'Logging in…' : 'Log in'}
                </button>
                {loginNeedsVerify && (
                  <div className="auth-callout">
                    <p>We can send a new 6-digit code to your email.</p>
                    <div className="auth-callout-actions">
                      <button
                        type="button"
                        className="auth-btn auth-btn-secondary"
                        onClick={handleResendFromLogin}
                        disabled={resending}
                      >
                        {resending ? 'Sending…' : 'Resend code'}
                      </button>
                      <button
                        type="button"
                        className="auth-link"
                        onClick={() => goToVerify(pendingEmail, 'Enter the code we sent to your email.')}
                      >
                        I have a code
                      </button>
                    </div>
                  </div>
                )}
              </form>
              <p className="auth-switch">
                New to Twiggy Genie?{' '}
                <button type="button" className="auth-link auth-link-strong" onClick={goToSignup}>
                  Sign up
                </button>
              </p>
            </>
          )}

          {view === 'signup' && (
            <>
              <div className="auth-head">
                <h2 className="auth-title">Create your account</h2>
                <p className="auth-subtitle">
                  Start ordering with Genie. We&apos;ll send a 6-digit code to verify your email.
                </p>
              </div>
              <form className="auth-form" onSubmit={handleSignupSubmit} noValidate>
                <div className="auth-field">
                  <label htmlFor="signup-name">Full name</label>
                  <input
                    id="signup-name"
                    autoComplete="name"
                    placeholder="Kartik Pareek"
                    maxLength={60}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div className="auth-field">
                  <label htmlFor="signup-email">Email</label>
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <div className="auth-field">
                  <label htmlFor="signup-password">Password</label>
                  <input
                    id="signup-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div className="auth-field">
                  <label htmlFor="signup-confirm">Confirm password</label>
                  <input
                    id="signup-confirm"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                <button className="auth-btn" type="submit" disabled={submitting}>
                  {submitting ? 'Sending code…' : 'Create account'}
                </button>
              </form>
              <p className="auth-switch">
                Already have an account?{' '}
                <button type="button" className="auth-link auth-link-strong" onClick={() => goToLogin()}>
                  Log in
                </button>
              </p>
            </>
          )}

          {view === 'verify' && (
            <>
              <div className="auth-head">
                <h2 className="auth-title">Check your inbox</h2>
                <p className="auth-subtitle">
                  Enter the 6-digit code we sent to <strong>{pendingEmail}</strong>. It expires in 10 minutes.
                </p>
              </div>
              <form className="auth-form" onSubmit={handleVerifySubmit} noValidate>
                <div className="auth-field">
                  <label htmlFor="verify-code">6-digit code</label>
                  <input
                    id="verify-code"
                    className="auth-code-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="••••••"
                    value={code}
                    onChange={(e) => onCodeChange(e.target.value)}
                    autoFocus
                  />
                </div>
                <button className="auth-btn" type="submit" disabled={submitting || resending}>
                  {submitting ? 'Verifying…' : 'Verify email'}
                </button>
                <div className="auth-action-row">
                  <button
                    type="button"
                    className="auth-link auth-link-strong"
                    onClick={() => handleResendSignup(pendingEmail)}
                    disabled={resending}
                  >
                    {resending ? 'Sending…' : 'Resend code'}
                  </button>
                  <button type="button" className="auth-link" onClick={goToSignup}>
                    Change email
                  </button>
                </div>
              </form>
              <p className="auth-switch">
                Already verified?{' '}
                <button type="button" className="auth-link auth-link-strong" onClick={() => goToLogin()}>
                  Log in
                </button>
              </p>
            </>
          )}

          {view === 'forgot' && (
            <>
              <div className="auth-head">
                <h2 className="auth-title">Forgot password?</h2>
                <p className="auth-subtitle">
                  Enter your account email. If an account exists, we&apos;ll send a 6-digit reset code.
                </p>
              </div>
              <form className="auth-form" onSubmit={handleForgotSubmit} noValidate>
                <div className="auth-field">
                  <label htmlFor="forgot-email">Email</label>
                  <input
                    id="forgot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <button className="auth-btn" type="submit" disabled={submitting}>
                  {submitting ? 'Sending code…' : 'Send reset code'}
                </button>
              </form>
              <p className="auth-switch">
                Remembered it?{' '}
                <button type="button" className="auth-link auth-link-strong" onClick={() => goToLogin()}>
                  Back to log in
                </button>
              </p>
            </>
          )}

          {view === 'reset' && (
            <>
              <div className="auth-head">
                <h2 className="auth-title">Set a new password</h2>
                <p className="auth-subtitle">
                  Enter the 6-digit code sent to <strong>{pendingEmail || email}</strong>, then choose a new
                  password.
                </p>
              </div>
              <form className="auth-form" onSubmit={handleResetSubmit} noValidate>
                <div className="auth-field">
                  <label htmlFor="reset-code">6-digit code</label>
                  <input
                    id="reset-code"
                    className="auth-code-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="••••••"
                    value={code}
                    onChange={(e) => onCodeChange(e.target.value)}
                    autoFocus
                  />
                </div>
                <div className="auth-field">
                  <label htmlFor="reset-password">New password</label>
                  <input
                    id="reset-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <div className="auth-field">
                  <label htmlFor="reset-confirm">Confirm new password</label>
                  <input
                    id="reset-confirm"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                <button className="auth-btn" type="submit" disabled={submitting || resending}>
                  {submitting ? 'Updating…' : 'Update password'}
                </button>
                <div className="auth-action-row">
                  <button
                    type="button"
                    className="auth-link auth-link-strong"
                    onClick={handleResetResend}
                    disabled={resending}
                  >
                    {resending ? 'Sending…' : 'Resend code'}
                  </button>
                  <button type="button" className="auth-link" onClick={() => goToLogin()}>
                    Back to log in
                  </button>
                </div>
              </form>
            </>
          )}
        </div>

        <p className="auth-legal">
          By continuing, you agree to our <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.
        </p>
      </main>
    </div>
  );
}
