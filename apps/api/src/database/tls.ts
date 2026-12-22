/** Postgres TLS options: verify the server certificate; DB_SSL_CA (PEM) pins a private CA when the provider needs one. */
export function databaseSsl(dbSsl: string | undefined, caPem: string | undefined): false | { rejectUnauthorized: true; ca?: string } {
  if (dbSsl !== "true") return false;
  const ca = caPem?.replace(/\\n/g, "\n").trim();
  return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
}
