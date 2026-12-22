/** Tiny helpers shared by the smoke scripts. Run scripts with Node 22+: `node scripts/smoke/<name>.ts`. */
export function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}. Export it in your shell (never commit it).`);
    process.exit(2);
  }
  return value;
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function ok(step: string): void {
  console.log(`PASS  ${step}`);
}

export function fail(step: string, detail: unknown): never {
  console.error(`FAIL  ${step}: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
  process.exit(1);
}
