import { describe, it, expect } from 'vitest';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';

describe('sanitizeRedirectPath', () => {
  it('allows relative paths starting with a single slash', () => {
    expect(sanitizeRedirectPath('/vote/lkbb-2026?division=SMA')).toBe(
      '/vote/lkbb-2026?division=SMA'
    );
    expect(sanitizeRedirectPath('/admin')).toBe('/admin');
  });

  it('rejects protocol-relative, backslash, and external URLs', () => {
    expect(sanitizeRedirectPath('//evil.com')).toBe('/');
    expect(sanitizeRedirectPath('/\\evil.com')).toBe('/');
    expect(sanitizeRedirectPath('/admin\\evil')).toBe('/');
    expect(sanitizeRedirectPath('https://evil.com/admin')).toBe('/');
    expect(sanitizeRedirectPath('javascript:alert(1)')).toBe('/');
    expect(sanitizeRedirectPath(null, '/admin')).toBe('/admin');
  });
});
