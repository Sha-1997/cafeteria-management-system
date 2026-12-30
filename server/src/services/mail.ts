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

export async function sendSupportEmail(subject: string, text: string): Promise<boolean> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, SUPPORT_EMAIL } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return false;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST, port: Number(SMTP_PORT || 587),
    secure: Number(SMTP_PORT || 587) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  await transport.sendMail({ from: SMTP_FROM || SMTP_USER, to: SUPPORT_EMAIL || SMTP_USER, subject, text });
  return true;
}
