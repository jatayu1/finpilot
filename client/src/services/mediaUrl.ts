/**
 * Converts an API-owned relative media path (for example `/uploads/avatars/a.webp`)
 * into a URL on the API server. Blob/data URLs and already-absolute URLs are
 * returned unchanged.
 */
export function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (/^(?:https?:|blob:|data:)/i.test(url)) return url;

  try {
    const apiBase = new URL(import.meta.env.VITE_API_BASE_URL || '/api', window.location.origin);
    return new URL(url, apiBase.origin).toString();
  } catch {
    return url;
  }
}
