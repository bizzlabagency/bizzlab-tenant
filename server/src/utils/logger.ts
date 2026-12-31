import pino from 'pino';

interface LoggerConfig {
  NODE_ENV: string;
  LOG_LEVEL: string;
}

export function createLogger({ NODE_ENV, LOG_LEVEL }: LoggerConfig) {
  return pino({
    level: LOG_LEVEL,
    redact: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-registration-token"]',
      'res.headers["set-cookie"]',
    ],
    ...(NODE_ENV === 'development' && {
      transport: { target: 'pino-pretty' },
    }),
  });
}
