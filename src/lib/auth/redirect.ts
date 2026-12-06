/**
 * Sanitizes a post-auth redirect target so only same-origin relative paths are permitted.
 */
export function sanitizeRedirectPath(
  nextPath: string | null | undefined,
  fallback = '/'
): string {
  if (!nextPath) {
    return fallback;
  }

  const trimmed = nextPath.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.includes('\\') ||
    /[\r\n\t]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const resolved = new URL(trimmed, 'http://localhost');
    if (resolved.origin !== 'http://localhost') {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}
