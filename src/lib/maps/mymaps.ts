export type GoogleMyMapsParseResult =
  { ok: true; url: string | null; mid: string | null } | { ok: false; error: string };

const GOOGLE_HOST_PATTERN =
  /^(?:(?:www|maps|mymaps)\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/i;

const MY_MAPS_PATH_PATTERN = /^\/maps\/d(?:\/u\/\d+)?\/(?:viewer|edit|embed)\/?$/i;
const MID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const EHBC_PATTERN = /^[0-9A-Fa-f]{6}$/;
const HL_PATTERN = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/;
const LL_PATTERN = /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/;
const ZOOM_PATTERN = /^\d{1,2}$/;

function extractCandidateUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (/<iframe\b/i.test(trimmed)) {
    const srcMatch = trimmed.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const extracted = (srcMatch?.[1] ?? srcMatch?.[2] ?? '').trim().replace(/&amp;/gi, '&');
    return extracted || null;
  }

  return trimmed;
}

/**
 * Validates and canonicalizes a Google My Maps URL (or iframe embed snippet)
 * into a safe `https://www.google.com/maps/d/embed?mid=...` URL.
 */
export function normalizeGoogleMyMapsUrl(raw: string | null | undefined): GoogleMyMapsParseResult {
  if (raw == null || raw.trim() === '') {
    return { ok: true, url: null, mid: null };
  }

  const candidate = extractCandidateUrl(raw);
  if (!candidate) {
    return {
      ok: false,
      error: 'Could not find a valid src URL inside the iframe embed snippet.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: 'Enter a valid https:// Google My Maps URL or embed snippet.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      error: 'Only HTTPS Google My Maps URLs are supported.',
    };
  }

  if (!GOOGLE_HOST_PATTERN.test(parsed.hostname)) {
    return {
      ok: false,
      error:
        'URL must be a Google My Maps link (e.g. https://www.google.com/maps/d/viewer?mid=... or /embed?mid=...).',
    };
  }

  if (!MY_MAPS_PATH_PATTERN.test(parsed.pathname)) {
    return {
      ok: false,
      error:
        'Use a Google My Maps viewer, edit, or embed URL containing /maps/d/... and a mid parameter.',
    };
  }

  const mid = parsed.searchParams.get('mid')?.trim() ?? '';
  if (!MID_PATTERN.test(mid)) {
    return {
      ok: false,
      error: 'Google My Maps URL is missing a valid map ID (mid parameter).',
    };
  }

  const canonical = new URL('https://www.google.com/maps/d/embed');
  canonical.searchParams.set('mid', mid);

  const ehbc = parsed.searchParams.get('ehbc')?.trim();
  if (ehbc && EHBC_PATTERN.test(ehbc)) {
    canonical.searchParams.set('ehbc', ehbc.toUpperCase());
  }

  const hl = parsed.searchParams.get('hl')?.trim();
  if (hl && HL_PATTERN.test(hl)) {
    canonical.searchParams.set('hl', hl);
  }

  const ll = parsed.searchParams.get('ll')?.trim();
  if (ll && LL_PATTERN.test(ll)) {
    canonical.searchParams.set('ll', ll);
  }

  const zoom = parsed.searchParams.get('z')?.trim();
  if (zoom && ZOOM_PATTERN.test(zoom)) {
    canonical.searchParams.set('z', zoom);
  }

  if (parsed.searchParams.get('noprof') === '1') {
    canonical.searchParams.set('noprof', '1');
  }

  return { ok: true, url: canonical.toString(), mid };
}

/**
 * Converts a stored Google My Maps embed URL into a shareable viewer URL for external opening.
 */
export function getGoogleMyMapsViewerUrl(raw: string | null | undefined): string | null {
  const normalized = normalizeGoogleMyMapsUrl(raw);
  if (!normalized.ok || !normalized.url || !normalized.mid) return null;

  const embedUrl = new URL(normalized.url);
  const viewerUrl = new URL('https://www.google.com/maps/d/viewer');
  viewerUrl.searchParams.set('mid', normalized.mid);

  const hl = embedUrl.searchParams.get('hl');
  if (hl) viewerUrl.searchParams.set('hl', hl);

  const ll = embedUrl.searchParams.get('ll');
  if (ll) viewerUrl.searchParams.set('ll', ll);

  const zoom = embedUrl.searchParams.get('z');
  if (zoom) viewerUrl.searchParams.set('z', zoom);

  return viewerUrl.toString();
}
