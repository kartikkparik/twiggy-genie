import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  brevoMailDriver,
  clearDevMailOutbox,
  getDevMailOutbox,
  mailDriver,
  parseMailAddress,
  resendMailDriver,
  sendMail,
  verificationEmail,
} from '@/lib/email';

describe('parseMailAddress', () => {
  it('extracts the address from a "Name <addr>" string', () => {
    expect(parseMailAddress('Twiggy Genie <no-reply@kartikpareek.is-a.dev>')).toBe(
      'no-reply@kartikpareek.is-a.dev',
    );
  });

  it('returns a plain address unchanged (trimmed)', () => {
    expect(parseMailAddress('  no-reply@example.com  ')).toBe('no-reply@example.com');
  });
});

describe('brevoMailDriver', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.BREVO_API_KEY = 'xkeysib-test-key-not-real';
    process.env.MAIL_FROM = 'Twiggy Genie <no-reply@kartikpareek.is-a.dev>';
    process.env.RESEND_API_KEY = '';
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.BREVO_API_KEY = '';
    process.env.MAIL_FROM = '';
    process.env.RESEND_API_KEY = '';
  });

  it('POSTs to the Brevo endpoint with api-key header and correct body', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ messageId: 'msg_1' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const content = verificationEmail('signup', '123456');
    await brevoMailDriver.send({ to: 'asha@example.com', ...content });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers['api-key']).toBe('xkeysib-test-key-not-real');
    expect(headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body).toMatchObject({
      sender: { name: 'Twiggy Genie', email: 'no-reply@kartikpareek.is-a.dev' },
      to: [{ email: 'asha@example.com' }],
      subject: 'Your Twiggy Genie verification code',
      textContent: content.text,
      htmlContent: content.html,
    });
  });

  it('throws a Brevo API error with status and detail on failure', async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response('bad request', { status: 400 });
    }) as typeof fetch;

    const content = verificationEmail('reset', '654321');
    await expect(brevoMailDriver.send({ to: 'asha@example.com', ...content })).rejects.toThrow(
      /Brevo API error 400: bad request/,
    );
  });

  it('falls back to console driver when env is missing', async () => {
    process.env.BREVO_API_KEY = '';
    process.env.MAIL_FROM = '';
    clearDevMailOutbox();
    const content = verificationEmail('signup', '111111');
    await brevoMailDriver.send({ to: 'dev@example.com', ...content });
    expect(getDevMailOutbox()).toHaveLength(1);
    expect(getDevMailOutbox()[0].to).toBe('dev@example.com');
  });
});

describe('mailDriver priority', () => {
  afterEach(() => {
    process.env.BREVO_API_KEY = '';
    process.env.RESEND_API_KEY = '';
    process.env.MAIL_FROM = '';
  });

  it('picks Brevo when BREVO_API_KEY and MAIL_FROM are set', () => {
    process.env.BREVO_API_KEY = 'xkeysib-test';
    process.env.MAIL_FROM = 'Twiggy Genie <no-reply@example.com>';
    process.env.RESEND_API_KEY = 're_test';
    expect(mailDriver().name).toBe('brevo');
  });

  it('picks Resend when only RESEND_API_KEY and MAIL_FROM are set', () => {
    process.env.BREVO_API_KEY = '';
    process.env.RESEND_API_KEY = 're_test';
    process.env.MAIL_FROM = 'Twiggy Genie <no-reply@example.com>';
    expect(mailDriver().name).toBe('resend');
  });

  it('picks console when no real driver is configured', () => {
    process.env.BREVO_API_KEY = '';
    process.env.RESEND_API_KEY = '';
    process.env.MAIL_FROM = '';
    expect(mailDriver().name).toBe('console');
  });

  it('picks console when MAIL_FROM is missing even with a key', () => {
    process.env.BREVO_API_KEY = 'xkeysib-test';
    process.env.RESEND_API_KEY = '';
    process.env.MAIL_FROM = '';
    expect(mailDriver().name).toBe('console');
  });
});

describe('sendMail uses active driver', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env.BREVO_API_KEY = '';
    process.env.RESEND_API_KEY = '';
    process.env.MAIL_FROM = '';
  });

  it('routes through Brevo when configured', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-test';
    process.env.MAIL_FROM = 'Twiggy Genie <no-reply@example.com>';
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    await sendMail({ to: 'asha@example.com', ...verificationEmail('signup', '999999') });
    expect(calls).toEqual(['https://api.brevo.com/v3/smtp/email']);
  });
});