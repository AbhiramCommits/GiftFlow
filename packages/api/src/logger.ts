import pino from 'pino';

/**
 * Cloud Logging understands these severities. pino's default levels are mapped
 * onto them so that structured JSON logs land in the right severity bucket when
 * shipped by the Cloud Logging agent.
 */
const LEVEL_TO_SEVERITY: Record<string, string> = {
  trace: 'DEBUG',
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
  fatal: 'CRITICAL',
};

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  messageKey: 'message',
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level(label, number) {
      return { severity: LEVEL_TO_SEVERITY[label] ?? 'INFO', level: number };
    },
    bindings() {
      return { service: 'giftflow-api' };
    },
  },
});

export type Logger = typeof logger;
