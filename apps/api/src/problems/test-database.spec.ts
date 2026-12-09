import { isLocalDatabaseUrl } from './test-database';

describe('isLocalDatabaseUrl', () => {
  it.each([
    'postgresql://ics:pw@localhost:5432/ics_select?schema=public',
    'postgres://ics:pw@localhost/ics_select',
    'postgresql://ics:pw@127.0.0.1:5544/ics_t08?schema=public&connection_limit=12',
    'postgresql://ics:pw@[::1]:5432/ics_select',
    'postgresql://ics:pw@LOCALHOST:5432/ics_select',
    'postgresql://ics:pw@localhost:5432/ics_select?options=-c%20TimeZone%3DAmerica/Sao_Paulo',
  ])('accepts %s', (url) => {
    expect(isLocalDatabaseUrl(url)).toBe(true);
  });

  it.each([
    ['another host', 'postgresql://ics:pw@db.example.com:5432/ics_select'],
    ['an address that is not this machine', 'postgresql://ics:pw@100.126.22.62:5433/ics_select'],
    ['a name that only starts with localhost', 'postgresql://ics:pw@localhost.example.com:5432/ics_select'],
    ['localhost as the user, not the host', 'postgresql://localhost@db.example.com/ics_select'],
    ['a host parameter', 'postgresql://ics:pw@localhost:5432/ics_select?host=db.example.com'],
    ['a host parameter in capitals', 'postgresql://ics:pw@localhost:5432/ics_select?HOST=db.example.com'],
    ['a host parameter naming a socket directory', 'postgresql://ics:pw@localhost/ics_select?host=/var/run/postgresql'],
    ['a hostaddr parameter', 'postgresql://ics:pw@localhost:5432/ics_select?schema=public&hostaddr=10.0.0.5'],
    ['no host', 'postgresql:///ics_select'],
    ['another protocol', 'mysql://ics:pw@localhost:3306/ics_select'],
    ['text that is not a URL', 'localhost:5432/ics_select'],
    ['an empty text', ''],
  ])('rejects %s', (_label, url) => {
    expect(isLocalDatabaseUrl(url)).toBe(false);
  });
});
