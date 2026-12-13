import { describe, expect, it } from 'vitest';
import { getGoogleMyMapsViewerUrl, normalizeGoogleMyMapsUrl } from '../mymaps';

describe('Google My Maps URL normalization', () => {
  it('treats empty or null input as cleared map URL', () => {
    expect(normalizeGoogleMyMapsUrl(null)).toEqual({ ok: true, url: null, mid: null });
    expect(normalizeGoogleMyMapsUrl('   ')).toEqual({ ok: true, url: null, mid: null });
  });

  it('normalizes viewer, edit, and embed My Maps URLs to canonical embed URL', () => {
    const mid = '1AbCdEfGhIjKlMnOpQrStUvWxYz_012345';

    const viewer = normalizeGoogleMyMapsUrl(
      `https://www.google.com/maps/d/viewer?mid=${mid}&usp=sharing`,
    );
    expect(viewer).toEqual({
      ok: true,
      url: `https://www.google.com/maps/d/embed?mid=${mid}`,
      mid,
    });

    const editWithUser = normalizeGoogleMyMapsUrl(
      `https://www.google.com/maps/d/u/0/edit?mid=${mid}&ll=32.29,78.01&z=11`,
    );
    expect(editWithUser).toEqual({
      ok: true,
      url: `https://www.google.com/maps/d/embed?mid=${mid}&ll=32.29%2C78.01&z=11`,
      mid,
    });

    const regional = normalizeGoogleMyMapsUrl(
      `http://maps.google.co.in/maps/d/embed?mid=${mid}&ehbc=2e312f&hl=en`,
    );
    expect(regional).toEqual({
      ok: true,
      url: `https://www.google.com/maps/d/embed?mid=${mid}&ehbc=2E312F&hl=en`,
      mid,
    });
  });

  it('extracts src URL from Google My Maps iframe embed snippets', () => {
    const mid = '1AbCdEfGhIjKlMnOpQrStUvWxYz_012345';
    const snippet = `<iframe src="https://www.google.com/maps/d/embed?mid=${mid}&ehbc=2E312F" width="640" height="480"></iframe>`;
    expect(normalizeGoogleMyMapsUrl(snippet)).toEqual({
      ok: true,
      url: `https://www.google.com/maps/d/embed?mid=${mid}&ehbc=2E312F`,
      mid,
    });

    const htmlEncodedSnippet = `<iframe src="https://www.google.com/maps/d/embed?hl=en&amp;mid=${mid}&amp;ehbc=2e312f"></iframe>`;
    expect(normalizeGoogleMyMapsUrl(htmlEncodedSnippet)).toEqual({
      ok: true,
      url: `https://www.google.com/maps/d/embed?mid=${mid}&ehbc=2E312F&hl=en`,
      mid,
    });
  });

  it('rejects untrusted domains, non-My-Maps paths, invalid protocols, and missing mid', () => {
    expect(normalizeGoogleMyMapsUrl('javascript:alert(1)').ok).toBe(false);
    expect(normalizeGoogleMyMapsUrl('https://evil.example/maps/d/embed?mid=1234567890').ok).toBe(
      false,
    );
    expect(normalizeGoogleMyMapsUrl('https://www.google.com/maps/@32.29,78.01,10z').ok).toBe(false);
    expect(normalizeGoogleMyMapsUrl('https://www.google.com/maps/d/viewer?mid=short').ok).toBe(
      false,
    );
    expect(normalizeGoogleMyMapsUrl('<iframe></iframe>').ok).toBe(false);
    expect(normalizeGoogleMyMapsUrl('not-a-url').ok).toBe(false);
  });

  it('builds a shareable Google My Maps viewer URL from an embed URL', () => {
    const mid = '1AbCdEfGhIjKlMnOpQrStUvWxYz_012345';
    expect(
      getGoogleMyMapsViewerUrl(`https://www.google.com/maps/d/embed?mid=${mid}&ehbc=2E312F&z=9`),
    ).toBe(`https://www.google.com/maps/d/viewer?mid=${mid}&z=9`);
    expect(getGoogleMyMapsViewerUrl('invalid')).toBeNull();
  });
});
