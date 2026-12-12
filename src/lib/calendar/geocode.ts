export interface ResolvedPlace {
  name: string;
  city: string;
  country: string;
  coordKey: string;
}

export function makeCoordKey(latitude: number, longitude: number): string {
  return `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
}

export async function reverseGeocodeCoordinates(
  latitude: number,
  longitude: number,
): Promise<ResolvedPlace> {
  const coordKey = makeCoordKey(latitude, longitude);

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(latitude));
    url.searchParams.set('lon', String(longitude));
    url.searchParams.set('zoom', '14');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    const response = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'AbhijitTripJourneys/1.0 (https://github.com/abhijeetjha0)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`Nominatim HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      name?: string;
      address?: {
        tourism?: string;
        attraction?: string;
        suburb?: string;
        town?: string;
        city?: string;
        village?: string;
        state_district?: string;
        state?: string;
        country?: string;
      };
    };

    const addr = data.address ?? {};
    const city =
      addr.city ?? addr.town ?? addr.village ?? addr.state_district ?? addr.state ?? 'Unknown Area';
    const country = addr.country ?? 'Unknown';
    const name = addr.attraction ?? addr.tourism ?? data.name ?? addr.suburb ?? city;

    return {
      name: name.trim(),
      city: city.trim(),
      country: country.trim(),
      coordKey,
    };
  } catch {
    return {
      name: `Pin (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`,
      city: 'Field Location',
      country: 'GPS',
      coordKey,
    };
  }
}
