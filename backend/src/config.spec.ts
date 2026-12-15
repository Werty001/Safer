import { configIssues, corsOrigins, LOCAL_DEV_JWT_SECRET, requestPath } from './config';

describe('config', () => {
  it('needs DATABASE_URL', () => {
    expect(configIssues({})).toEqual(['DATABASE_URL is not set.']);
    expect(configIssues({ DATABASE_URL: 'postgres://x' })).toEqual([]);
  });

  it('refuses development secrets and a missing CORS list in production', () => {
    const issues = configIssues({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x', JWT_SECRET: LOCAL_DEV_JWT_SECRET });
    expect(issues.length).toBeGreaterThanOrEqual(2);
    expect(issues.join(' ')).toContain('CORS_ORIGINS');
    expect(issues.join(' ')).toContain('JWT_SECRET');
  });

  it('accepts a complete production configuration and requires the second-factor key and https admin address', () => {
    const ok = { NODE_ENV: 'production', DATABASE_URL: 'x', CORS_ORIGINS: 'https://a', JWT_SECRET: 'j'.repeat(40), TOTP_ENCRYPTION_KEY: 't'.repeat(40), ADMIN_URL: 'https://admin.example.org' };
    expect(configIssues(ok)).toEqual([]);
    expect(configIssues({ ...ok, TOTP_ENCRYPTION_KEY: undefined }).join(' ')).toContain('TOTP_ENCRYPTION_KEY');
    expect(configIssues({ ...ok, TOTP_ENCRYPTION_KEY: ok.JWT_SECRET }).join(' ')).toContain('must differ');
    expect(configIssues({ ...ok, ADMIN_URL: 'http://admin.example.org' }).join(' ')).toContain('ADMIN_URL');
    expect(configIssues({ ...ok, JWT_SECRET: undefined }).join(' ')).toContain('JWT_SECRET is required');
  });

  it('allows localhost only outside production', () => {
    expect(corsOrigins({ NODE_ENV: 'production', CORS_ORIGINS: 'https://admin.example.org' })).toEqual(['https://admin.example.org']);
    expect(corsOrigins({}).some((o) => o instanceof RegExp && o.test('http://localhost:3000'))).toBe(true);
  });

  it('drops the query string from logged paths', () => {
    expect(requestPath('/a/b?token=secret')).toBe('/a/b');
  });
});
