import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Privacy Policy — Twiggy Genie' };

export default function PrivacyPage() {
  return (
    <main className="legal-page">
      <div className="legal-card">
        <Link href="/" className="legal-back">
          ← Back to Twiggy Genie
        </Link>
        <h1>Privacy Policy</h1>
        <p>
          Twiggy Genie stores your name, email address, hashed password and food preferences (diet, allergens,
          budget and address) to run the demo app. Passwords are hashed with scrypt and never stored in plain
          text.
        </p>
        <p>
          Signup and password reset codes are stored as hashes. They expire after 10 minutes and can be used
          once. We do not sell your data or send marketing email.
        </p>
        <p>
          This is a demo app for the India AI Open 2026 build round. Do not enter sensitive personal data.
        </p>
      </div>
    </main>
  );
}
