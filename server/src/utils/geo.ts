import crypto from 'node:crypto';

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * Known city centroids derived from the Twiggy Genie dataset (6 supported cities).
 */
export const CITY_CENTROIDS: Record<string, Coordinates> = {
  bengaluru: { lat: 12.96801, lng: 77.5871 },
  bangalore: { lat: 12.96801, lng: 77.5871 },
  mumbai: { lat: 19.05897, lng: 72.87822 },
  delhi: { lat: 28.62248, lng: 77.21457 },
  'new delhi': { lat: 28.62248, lng: 77.21457 },
  hyderabad: { lat: 17.38923, lng: 78.48036 },
  pune: { lat: 18.51159, lng: 73.87447 },
  chennai: { lat: 13.06893, lng: 80.27467 }
};

export function normalizeCityName(city?: string | null): string {
  const trimmed = (city ?? '').trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower === 'bangalore') return 'Bengaluru';
  if (lower === 'new delhi') return 'Delhi';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Haversine distance in kilometers between two lat/lng coordinates.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const earthRadiusKm = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(earthRadiusKm * c * 100) / 100;
}

/**
 * Resolves deterministic user coordinates from explicit lat/lng or city/address fallback.
 * Never invents coordinates for unknown cities without location data.
 */
export function resolveUserLocation(params: {
  city?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
}): {
  coords: Coordinates | null;
  precision: 'exact_coords' | 'address_deterministic' | 'city_centroid' | 'unavailable';
} {
  if (
    typeof params.lat === 'number' &&
    Number.isFinite(params.lat) &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lng)
  ) {
    return { coords: { lat: params.lat, lng: params.lng }, precision: 'exact_coords' };
  }

  const cityKey = (params.city ?? '').trim().toLowerCase();
  const centroid = CITY_CENTROIDS[cityKey];
  if (!centroid) {
    return { coords: null, precision: 'unavailable' };
  }

  const address = (params.address ?? '').trim();
  if (!address) {
    return { coords: centroid, precision: 'city_centroid' };
  }

  // Deterministic bounded offset (~ +/- 0.012 deg ~ 1.3km) derived from address hash
  const hash = crypto.createHash('sha256').update(`${cityKey}:${address.toLowerCase()}`).digest();
  const latOffset = ((hash[0] / 255) * 2 - 1) * 0.012;
  const lngOffset = ((hash[1] / 255) * 2 - 1) * 0.012;

  return {
    coords: {
      lat: Number((centroid.lat + latOffset).toFixed(5)),
      lng: Number((centroid.lng + lngOffset).toFixed(5))
    },
    precision: 'address_deterministic'
  };
}

export interface EtaResult {
  etaMinutes: number | null;
  prepMinutes: number;
  travelMinutes: number | null;
  distanceKm: number | null;
  etaConfidence: 'exact_coords' | 'address_deterministic' | 'city_centroid' | 'unavailable';
  note: string;
}

/**
 * Deterministic ETA = preparationTime + distance-based travel time.
 * Travel time model: max(4, round(distanceKm * 2.2 + 2)) minutes.
 * Never claims an exact ETA when location coordinates are inadequate.
 */
export function calculateDeliveryEta(params: {
  prepMinutes: number;
  restaurantCoords?: Partial<Coordinates> | null;
  userCity?: string | null;
  userAddress?: string | null;
  userLat?: number | null;
  userLng?: number | null;
}): EtaResult {
  const prepMinutes = Math.max(1, Math.round(params.prepMinutes));
  const rLat = params.restaurantCoords?.lat;
  const rLng = params.restaurantCoords?.lng;

  if (typeof rLat !== 'number' || !Number.isFinite(rLat) || typeof rLng !== 'number' || !Number.isFinite(rLng)) {
    return {
      etaMinutes: null,
      prepMinutes,
      travelMinutes: null,
      distanceKm: null,
      etaConfidence: 'unavailable',
      note: 'Exact delivery ETA unavailable: restaurant coordinates missing.'
    };
  }

  const resolved = resolveUserLocation({
    city: params.userCity,
    address: params.userAddress,
    lat: params.userLat,
    lng: params.userLng
  });

  if (!resolved.coords) {
    return {
      etaMinutes: null,
      prepMinutes,
      travelMinutes: null,
      distanceKm: null,
      etaConfidence: 'unavailable',
      note: 'Exact delivery ETA unavailable: set a supported delivery city or coordinates.'
    };
  }

  const distanceKm = haversineDistanceKm(resolved.coords, { lat: rLat, lng: rLng });
  const travelMinutes = Math.max(4, Math.round(distanceKm * 2.2 + 2));
  const etaMinutes = prepMinutes + travelMinutes;

  return {
    etaMinutes,
    prepMinutes,
    travelMinutes,
    distanceKm,
    etaConfidence: resolved.precision,
    note:
      resolved.precision === 'exact_coords'
        ? `Estimated using coordinates (${distanceKm} km).`
        : resolved.precision === 'address_deterministic'
          ? `Estimated using deterministic address location in city (${distanceKm} km).`
          : `Estimated from city center (${distanceKm} km); add street address for finer precision.`
  };
}

/**
 * Deterministic delivery fee based on distance (₹15 - ₹35) and ₹0 if subtotal is 0.
 */
export function calculateDeliveryFee(subtotal: number, distanceKm: number | null): number {
  if (subtotal <= 0) return 0;
  if (distanceKm === null) return 25;
  if (distanceKm <= 4) return 18;
  if (distanceKm <= 8) return 24;
  return 32;
}

/**
 * 5% GST on food subtotal, rounded to nearest rupee.
 */
export function calculateTaxes(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return Math.round(subtotal * 0.05);
}
