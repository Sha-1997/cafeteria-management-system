// Password-reset email via SMTP (e.g. Gmail with an app password).
// Configured with SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.
// When not configured, forgot-password still answers generically but no
// email is sent (logged server-side), so nothing leaks to attackers.
import nodemailer from 'nodemailer';

export async function sendResetEmail(to: string, link: string): Promise<void> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    console.error('Password reset requested but SMTP is not configured.');
    return;
  }
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT || 587),
    secure: Number(SMTP_PORT || 587) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  await transport.sendMail({
    from: SMTP_FROM || SMTP_USER,
    to,
    subject: 'Reset your Cafeteria Management password',
    text: `Open this link within 1 hour to set a new password:\n${link}\n\nIf you did not request this, ignore this email.`,
  });
}

export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  // Render free tier blocks outbound SMTP ports, so prefer Resend's HTTPS API.
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: process.env.SMTP_FROM || 'Cafeteria Support <onboarding@resend.dev>',
        to: [to], subject, text,
      }),
    });
    if (!res.ok) console.error('Resend failed:', res.status, await res.text());
    return res.ok;
  }
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return false;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST, port: Number(SMTP_PORT || 587),
    secure: Number(SMTP_PORT || 587) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  await transport.sendMail({ from: SMTP_FROM || SMTP_USER, to, subject, text });
  return true;
}

export async function sendSupportEmail(subject: string, text: string): Promise<boolean> {
  const to = process.env.SUPPORT_EMAIL || process.env.SMTP_USER;
  if (!to) return false;
  return sendEmail(to, subject, text);
}
