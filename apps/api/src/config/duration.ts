const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };

/** Parses "900", "15m", "12h" or "7d" into seconds; throws on anything else. */
export function parseDurationSeconds(value: string): number {
  const match = /^(\d+)\s*([smhd]?)$/.exec(value.trim());
  if (!match) throw new Error(`Invalid duration "${value}" (use e.g. 900, 15m, 12h, 7d)`);
  const seconds = Number(match[1]) * UNIT_SECONDS[match[2] || "s"];
  if (seconds <= 0) throw new Error(`Duration "${value}" must be positive`);
  return seconds;
}
