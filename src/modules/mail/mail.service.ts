import { Inject, Injectable } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { appConfig, type AppConfig } from '../../config/app.config';
import { logger } from '../../common/logger/logger';

/** Escapes text for use in HTML, so a name like `<b>x</b>` is shown as written, not as markup. */
const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );

interface SendOtpEmailOptions {
  to: string;
  name: string;
  otp: string;
  expiresInSeconds?: number;
}

interface SentMailRecord {
  to: string;
  name: string;
  otp: string;
  subject?: string;
  body?: string;
  sentAt: Date;
}

@Injectable()
export class MailService {
  private transporter: Transporter | null = null;
  private readonly sentMails: SentMailRecord[] = [];

  constructor(@Inject(appConfig.KEY) private readonly config: AppConfig) {
    this.initTransporter();
  }

  private initTransporter(): void {
    if (this.config.NODE_ENV === 'test') {
      return;
    }

    const auth =
      this.config.SMTP_USER && this.config.SMTP_PASSWORD
        ? { user: this.config.SMTP_USER, pass: this.config.SMTP_PASSWORD }
        : undefined;

    this.transporter = nodemailer.createTransport({
      host: this.config.SMTP_HOST,
      port: this.config.SMTP_PORT,
      secure: this.config.SMTP_SECURE,
      auth,
      tls: {
        rejectUnauthorized: false,
      },
    });
  }

  /**
   * Delivers a 6-digit OTP code to the user's email address via Mailpit (SMTP).
   */
  public async sendOtpEmail({
    to,
    name,
    otp,
    expiresInSeconds = this.config.OTP_EXPIRES_IN,
  }: SendOtpEmailOptions): Promise<void> {
    const minutes = Math.max(1, Math.round(expiresInSeconds / 60));

    // In test environment, record the sent email in-memory
    if (this.config.NODE_ENV === 'test' || !this.transporter) {
      this.sentMails.push({ to, name, otp, sentAt: new Date() });
      logger.debug(`[TEST] Recorded OTP email for ${to}: ${otp}`);
      return;
    }

    const subject = `Your PeopleHub verification code: ${otp}`;
    const text = `Hello ${name},\n\nYour PeopleHub verification code is: ${otp}\n\nThis code will expire in ${minutes} minutes. If you did not attempt to sign in, please secure your account immediately.\n`;

    const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Verification Code</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 520px; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1); overflow: hidden; border: 1px solid #e2e8f0;">
          <tr>
            <td style="padding: 32px 32px 16px 32px; text-align: center; background-color: #0f172a; color: #ffffff;">
              <h1 style="margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">PeopleHub</h1>
              <p style="margin: 4px 0 0 0; font-size: 14px; color: #94a3b8;">Two-Factor Authentication</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px;">
              <p style="margin: 0 0 16px 0; font-size: 16px; line-height: 24px;">Hello <strong>${escapeHtml(name)}</strong>,</p>
              <p style="margin: 0 0 24px 0; font-size: 15px; line-height: 22px; color: #475569;">
                Use the verification code below to finish signing in to your account.
              </p>
              <div style="background-color: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px 24px; text-align: center; margin: 24px 0;">
                <span style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #0f172a;">${otp}</span>
              </div>
              <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 20px; color: #64748b;">
                ⏱️ This code will expire in <strong>${minutes} minutes</strong>.
              </p>
              <p style="margin: 0; font-size: 13px; line-height: 18px; color: #94a3b8;">
                If you did not request this verification code, please ignore this email or consider changing your password.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 32px; background-color: #f8fafc; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0; font-size: 12px; color: #94a3b8;">&copy; ${new Date().getFullYear()} PeopleHub. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`;

    try {
      await this.transporter.sendMail({
        from: this.config.SMTP_FROM,
        to,
        subject,
        text,
        html,
      });
      logger.info(`✉️  Sent 2FA verification code to ${to} via Mailpit`);
    } catch (error) {
      logger.error(`❌ Failed to deliver OTP email to ${to}:`, error);
      throw error;
    }
  }

  /**
   * Sends a generic transactional email via SMTP (or records in-memory in test mode).
   */
  public async sendEmail(options: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<void> {
    if (this.config.NODE_ENV === 'test' || !this.transporter) {
      this.sentMails.push({
        to: options.to,
        name: options.to,
        otp: '',
        subject: options.subject,
        body: options.text,
        sentAt: new Date(),
      });
      return;
    }

    await this.transporter.sendMail({
      from: this.config.SMTP_FROM,
      to: options.to,
      subject: options.subject,
      text: options.text,
      ...(options.html && { html: options.html }),
    });
  }

  /** Returns the last sent OTP email (useful in test assertions). */
  public getLastSentMail(): SentMailRecord | undefined {
    return this.sentMails[this.sentMails.length - 1];
  }

  /** Returns all sent emails recorded in test mode. */
  public getSentMails(): readonly SentMailRecord[] {
    return this.sentMails;
  }

  /** Clears the recorded emails. */
  public clearSentMails(): void {
    this.sentMails.length = 0;
  }
}
