const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const HOST_PARAMETERS = new Set(['host', 'hostaddr']);

/**
 * Whether a connection URL names a PostgreSQL database on this machine: the
 * host of the URL is localhost, 127.0.0.1 or ::1, and no query parameter names
 * a host of its own. The suites that write to a database run only for such a
 * URL.
 */
export function isLocalDatabaseUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') return false;
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  for (const name of parsed.searchParams.keys()) {
    if (HOST_PARAMETERS.has(name.toLowerCase())) return false;
  }
  return true;
}
