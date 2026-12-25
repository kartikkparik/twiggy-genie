import { config } from './config';

// Email sender with one small interface and three drivers: Brevo, Resend and console.
// Set BREVO_API_KEY (preferred) or RESEND_API_KEY plus MAIL_FROM to send real email.
// When no real driver is configured, the console driver logs the message (including the code)
// for local dev/tests.

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface MailDriver {
  readonly name: 'brevo' | 'resend' | 'console';
  send(mail: MailMessage): Promise<void>;
}

/** In-memory copy of dev emails so tests can read the code without a mail key. */
const devOutbox: MailMessage[] = [];
const DEV_OUTBOX_LIMIT = 50;

export function getDevMailOutbox(): MailMessage[] {
  return devOutbox;
}

export function clearDevMailOutbox(): void {
  devOutbox.length = 0;
}

function htmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const consoleMailDriver: MailDriver = {
  name: 'console',
  async send(mail: MailMessage) {
    devOutbox.push(mail);
    if (devOutbox.length > DEV_OUTBOX_LIMIT) devOutbox.shift();
    console.info(
      `[email:dev] To: ${mail.to} | Subject: ${mail.subject}\n${mail.text}\n` +
        '(Set BREVO_API_KEY or RESEND_API_KEY plus MAIL_FROM to send real email.)',
    );
  },
};

export const resendMailDriver: MailDriver = {
  name: 'resend',
  async send(mail: MailMessage) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.MAIL_FROM;
    if (!apiKey || !from) {
      // Callers pick the console driver in this case; keep this guard for safety.
      return consoleMailDriver.send(mail);
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.text()).slice(0, 200);
      } catch {
        // ignore unreadable error body
      }
      throw new Error(`Resend API error ${res.status}${detail ? `: ${detail}` : ''}`);
    }
  },
};

/** Pull the bare email address out of a "Name <addr>" or plain address string. */
export function parseMailAddress(value: string): string {
  const match = value.match(/<([^>]+)>/);
  const addr = (match ? match[1] : value).trim();
  return addr;
}

export const brevoMailDriver: MailDriver = {
  name: 'brevo',
  async send(mail: MailMessage) {
    const apiKey = process.env.BREVO_API_KEY;
    const from = process.env.MAIL_FROM;
    if (!apiKey || !from) {
      // Callers pick the console driver in this case; keep this guard for safety.
      return consoleMailDriver.send(mail);
    }
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'Twiggy Genie', email: parseMailAddress(from) },
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
        htmlContent: mail.html,
      }),
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = (await res.text()).slice(0, 200);
      } catch {
        // ignore unreadable error body
      }
      throw new Error(`Brevo API error ${res.status}${detail ? `: ${detail}` : ''}`);
    }
  },
};

export function mailDriver(): MailDriver {
  if (process.env.BREVO_API_KEY && process.env.MAIL_FROM) return brevoMailDriver;
  if (process.env.RESEND_API_KEY && process.env.MAIL_FROM) return resendMailDriver;
  if (config.isProduction && !config.allowConsoleMail) {
    throw new Error('A real mail driver (BREVO_API_KEY or RESEND_API_KEY plus MAIL_FROM) is required in production.');
  }
  return consoleMailDriver;
}

/** Send one email through the active driver. */
export async function sendMail(mail: MailMessage): Promise<void> {
  await mailDriver().send(mail);
}

/** Build the signup or password-reset code email. Exported for tests/previews. */
export function verificationEmail(
  purpose: 'signup' | 'reset',
  code: string,
  expiresMinutes = 10,
): { subject: string; text: string; html: string } {
  const subject =
    purpose === 'signup' ? 'Your Twiggy Genie verification code' : 'Reset your Twiggy Genie password';
  const action =
    purpose === 'signup'
      ? 'Use this code to verify your email and finish creating your Twiggy Genie account.'
      : 'Use this code to set a new password for your Twiggy Genie account.';
  const text = `${action}\n\nYour 6-digit code is ${code}.\n\nIt expires in ${expiresMinutes} minutes. If you did not request this, you can ignore this email.`;
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#FFF5E9;font-family:Arial,Helvetica,sans-serif;color:#292524;">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:16px;padding:32px;">
      <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#F97316;">Twiggy Genie</p>
      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#292524;">${htmlEscape(subject)}</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#78716C;">${htmlEscape(action)}</p>
      <p style="margin:0 0 20px;font-size:32px;font-weight:800;letter-spacing:8px;color:#292524;text-align:center;background:#FFF5E9;border-radius:12px;padding:16px 8px;">${htmlEscape(code)}</p>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#78716C;">This code expires in ${expiresMinutes} minutes. If you did not request this, you can ignore this email.</p>
    </div>
  </body>
</html>`;
  return { subject, text, html };
}
