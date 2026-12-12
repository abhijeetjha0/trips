import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeCoordKey, reverseGeocodeCoordinates } from '../geocode';

describe('geocode helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rounds coordinates into deterministic 3-decimal cache keys', () => {
    expect(makeCoordKey(32.29771, 78.01244)).toBe('32.298,78.012');
  });

  it('resolves place metadata from Nominatim JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          name: 'Key Monastery',
          address: { town: 'Kaza', country: 'India' },
        }),
        { status: 200 },
      ),
    );

    const place = await reverseGeocodeCoordinates(32.2977, 78.0124);
    expect(place.name).toBe('Key Monastery');
    expect(place.city).toBe('Kaza');
    expect(place.country).toBe('India');
    expect(place.coordKey).toBe('32.298,78.012');
  });

  it('falls back to coordinate pin label when Nominatim fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('network error'));

    const place = await reverseGeocodeCoordinates(15.01, 74.023);
    expect(place.name).toContain('Pin (15.01, 74.02)');
    expect(place.country).toBe('GPS');
  });
});
