/**
 * Every staging script calls this before it opens a database connection.
 * Allow-list, not block-list: only a database on this PC with "staging" in its name passes.
 */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function assertStagingDatabaseUrl(databaseUrl) {
  if (!databaseUrl) throw new Error("REFUSED: DATABASE_URL is not set.");
  if (/aiven/i.test(databaseUrl)) {
    throw new Error("REFUSED: the database address looks like production (Aiven).");
  }
  const url = new URL(databaseUrl);
  if (url.protocol !== "mysql:" || !LOCAL_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error(`REFUSED: staging may only use a database on this PC, not "${url.hostname}".`);
  }
  // Query options such as ?host= would let a driver connect somewhere else.
  if (url.search) throw new Error("REFUSED: the staging database address must not have ?options.");
  const database = url.pathname.replace(/^\//, "");
  if (!/^[A-Za-z0-9_]*staging[A-Za-z0-9_]*$/i.test(database)) {
    throw new Error(`REFUSED: database name "${database}" must contain "staging".`);
  }
  return { url, database };
}
