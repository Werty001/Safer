import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type { MailContent } from '../i18n/mail-templates';

export type SentMail = { to: string; subject: string; text: string };

/**
 * Sends e-mail through SMTP (Mailpit in development, see docker-compose.yml). With MAIL_TRANSPORT=memory nothing is
 * sent and the messages are kept in `outbox`, which the e2e tests read. A failed send is logged and never breaks the
 * request: the person can ask for a new link.
 */
@Injectable()
export class MailService {
  private log = new Logger('Mail');
  private transport: Transporter | null = null;
  readonly outbox: SentMail[] = [];

  private get memory() {
    return process.env.MAIL_TRANSPORT === 'memory';
  }

  private transporter(): Transporter {
    this.transport ??= createTransport({
      host: process.env.SMTP_HOST ?? 'localhost',
      port: Number(process.env.SMTP_PORT ?? 1025),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? '' } : undefined,
    });
    return this.transport;
  }

  async send(to: string, content: MailContent): Promise<void> {
    if (this.memory) {
      this.outbox.push({ to, subject: content.subject, text: content.text });
      return;
    }
    try {
      await this.transporter().sendMail({ from: process.env.MAIL_FROM ?? 'Safer <no-reply@safer.local>', to, subject: content.subject, text: content.text, html: content.html });
    } catch (e) {
      this.log.error(`Could not send "${content.subject}": ${(e as Error).message}`);
    }
  }
}
