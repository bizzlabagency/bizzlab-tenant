import type { Logger } from 'pino';

import type { AppEnv } from '../config/env.js';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export function createConsoleMailer(
  logger: Logger,
  nodeEnv: AppEnv['NODE_ENV'],
): Mailer {
  return {
    async send(message) {
      if (nodeEnv === 'development') {
        logger.info(
          { mailer: 'console', to: message.to, subject: message.subject },
          `[DEV EMAIL] ${message.subject}\n${message.text}`,
        );
        return;
      }

      logger.info(
        { mailer: 'console', to: message.to, subject: message.subject },
        'Email dicatat melalui ConsoleMailer',
      );
    },
  };
}

export function createResendMailer(options: {
  apiKey: string;
  from: string;
  logger: Logger;
  fetchFn?: typeof fetch;
}): Mailer {
  const { apiKey, from, logger, fetchFn = fetch } = options;

  return {
    async send(message) {
      const response = await fetchFn(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        logger.error(
          {
            mailer: 'resend',
            status: response.status,
            responseBody: body.slice(0, 300),
          },
          'Resend API menolak pengiriman email',
        );
        throw new Error(`Resend API error (${response.status})`);
      }
    },
  };
}

export function createMailer(
  env: Pick<AppEnv, 'NODE_ENV' | 'MAIL_PROVIDER' | 'RESEND_API_KEY' | 'MAIL_FROM'>,
  logger: Logger,
): Mailer {
  if (env.MAIL_PROVIDER === 'resend') {
    if (!env.RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY wajib diisi untuk MAIL_PROVIDER=resend');
    }
    return createResendMailer({
      apiKey: env.RESEND_API_KEY,
      from: env.MAIL_FROM,
      logger,
    });
  }

  return createConsoleMailer(logger, env.NODE_ENV);
}
