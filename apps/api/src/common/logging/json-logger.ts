import type { LoggerService, LogLevel } from "@nestjs/common";
import { ConsoleLogger } from "@nestjs/common";
import { currentRequestId } from "./request-context";
import { redact, redactString } from "./redact";
import { captureError } from "./sentry";

const LEVEL_ORDER: LogLevel[] = ["verbose", "debug", "log", "warn", "error", "fatal"];

/**
 * One JSON object per line on stdout/stderr, PII-redacted, with the current request id.
 * error/fatal entries are also reported to Sentry (no-op when SENTRY_DSN is unset).
 */
export class JsonLogger implements LoggerService {
  constructor(
    private readonly service: string,
    private readonly minLevel: LogLevel = "log",
  ) {}

  log(message: unknown, ...rest: unknown[]) { this.write("log", message, rest); }
  warn(message: unknown, ...rest: unknown[]) { this.write("warn", message, rest); }
  debug(message: unknown, ...rest: unknown[]) { this.write("debug", message, rest); }
  verbose(message: unknown, ...rest: unknown[]) { this.write("verbose", message, rest); }
  fatal(message: unknown, ...rest: unknown[]) { this.write("fatal", message, rest); }
  error(message: unknown, ...rest: unknown[]) { this.write("error", message, rest); }

  private write(level: LogLevel, message: unknown, rest: unknown[]): void {
    if (LEVEL_ORDER.indexOf(level) < LEVEL_ORDER.indexOf(this.minLevel)) return;
    // Nest passes (message, [stack], context): the last string argument is the context name.
    const args = [...rest];
    const context = typeof args[args.length - 1] === "string" ? (args.pop() as string) : undefined;
    const stack = (level === "error" || level === "fatal") && typeof args[0] === "string" ? (args.shift() as string) : undefined;
    const entry: Record<string, unknown> = {
      time: new Date().toISOString(),
      level,
      service: this.service,
      context,
      requestId: currentRequestId(),
      msg: message instanceof Error ? redactString(message.message) : typeof message === "string" ? redactString(message) : redact(message),
    };
    if (message instanceof Error) entry.err = redact(message);
    if (stack) entry.stack = redactString(stack);
    if (args.length) entry.extra = redact(args);
    const line = JSON.stringify(entry) + "\n";
    if (level === "error" || level === "fatal") {
      process.stderr.write(line);
      captureError(message instanceof Error ? message : new Error(typeof message === "string" ? redactString(message) : "logged error"), { context, stack: entry.stack });
    } else process.stdout.write(line);
  }
}

/** JSON in production (or LOG_FORMAT=json), Nest's coloured console logger otherwise. */
export function createAppLogger(service: "api" | "worker"): LoggerService {
  const format = process.env.LOG_FORMAT ?? (process.env.NODE_ENV === "production" ? "json" : "pretty");
  return format === "json" ? new JsonLogger(service, (process.env.LOG_LEVEL as LogLevel) || "log") : new ConsoleLogger();
}
