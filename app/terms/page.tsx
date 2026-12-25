import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Terms of Service — Twiggy Genie' };

export default function TermsPage() {
  return (
    <main className="legal-page">
      <div className="legal-card">
        <Link href="/" className="legal-back">
          ← Back to Twiggy Genie
        </Link>
        <h1>Terms of Service</h1>
        <p>
          Twiggy Genie is a demo food-ordering assistant for the India AI Open 2026 build round. Orders are
          simulated: no real payment is taken and no real food is delivered.
        </p>
        <p>
          Use the app with accurate account details. Do not use it to harm others, probe other accounts or
          send abusive content through chat or MCP tools.
        </p>
        <p>
          The service is provided as-is for evaluation. We may change or pause it at any time.
        </p>
      </div>
    </main>
  );
}
