import { clearedSessionCookie, cookieName, csrfMatches, isStateChanging, newCsrfToken, originAllowed, readRefreshCookie, readSessionCookie, refreshCookie, sessionCookie } from './session';

describe('session cookies', () => {
  it('are httpOnly and strict, and Secure with the __Host- prefix over https', () => {
    expect(sessionCookie('abc', false)).toBe('safer_session=abc; Path=/; Max-Age=3600; HttpOnly; SameSite=Strict');
    expect(sessionCookie('abc', true)).toContain('__Host-safer_session=abc');
    expect(sessionCookie('abc', true)).toContain('Secure');
    expect(clearedSessionCookie(false)).toContain('Max-Age=0');
    expect(refreshCookie('r', false)).toContain('Max-Age=604800');
  });

  it('reads one cookie out of a header', () => {
    const header = `a=1; ${cookieName(false)}=tok; safer_refresh=ref`;
    expect(readSessionCookie(header, false)).toBe('tok');
    expect(readRefreshCookie(header, false)).toBe('ref');
    expect(readSessionCookie('a=1', false)).toBeNull();
    expect(readSessionCookie(undefined, false)).toBeNull();
  });

  it('compares CSRF tokens in constant time and refuses anything else', () => {
    const t = newCsrfToken();
    expect(csrfMatches(t, t)).toBe(true);
    expect(csrfMatches(t, newCsrfToken())).toBe(false);
    expect(csrfMatches(undefined, t)).toBe(false);
    expect(csrfMatches('', '')).toBe(false);
    expect(csrfMatches(t, null)).toBe(false);
  });

  it('knows which methods change state and which origins are trusted', () => {
    expect(isStateChanging('GET')).toBe(false);
    expect(isStateChanging('post')).toBe(true);
    expect(originAllowed('https://admin.example.org', ['https://admin.example.org/'])).toBe(true);
    expect(originAllowed('https://evil.example.org', ['https://admin.example.org'])).toBe(false);
    expect(originAllowed(undefined, ['https://admin.example.org'])).toBe(false);
  });
});
