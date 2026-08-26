import { CalendarEvent, RouteOption, TransportMode, TrafficStatus, RouteStep } from '../types.js';

interface LatLng {
  lat: number;
  lng: number;
  displayName?: string;
}

// Preset Dictionary of Known Global Cities & Landmarks for Instant Resolution
const PRESET_LOCATIONS: Record<string, LatLng> = {
  // San Francisco Bay Area
  'san francisco': { lat: 37.7749, lng: -122.4194, displayName: 'San Francisco, CA' },
  'sf': { lat: 37.7749, lng: -122.4194, displayName: 'San Francisco, CA' },
  'salesforce tower': { lat: 37.7897, lng: -122.3972, displayName: 'Salesforce Tower, San Francisco, CA' },
  'sfo': { lat: 37.6213, lng: -122.3790, displayName: 'San Francisco International Airport (SFO)' },
  'san francisco airport': { lat: 37.6213, lng: -122.3790, displayName: 'San Francisco International Airport (SFO)' },
  'oakland': { lat: 37.8044, lng: -122.2712, displayName: 'Oakland, CA' },
  'san jose': { lat: 37.3382, lng: -121.8863, displayName: 'San Jose, CA' },
  'palo alto': { lat: 37.4419, lng: -122.1430, displayName: 'Palo Alto, CA' },
  'mountain view': { lat: 37.3861, lng: -122.0839, displayName: 'Mountain View, CA' },
  'berkeley': { lat: 37.8715, lng: -122.2730, displayName: 'Berkeley, CA' },
  'ferry building': { lat: 37.7955, lng: -122.3937, displayName: 'Ferry Building, San Francisco, CA' },
  'golden gate bridge': { lat: 37.8199, lng: -122.4783, displayName: 'Golden Gate Bridge, SF' },
  'uc berkeley': { lat: 37.8719, lng: -122.2585, displayName: 'UC Berkeley Campus, CA' },
  'stanford': { lat: 37.4275, lng: -122.1697, displayName: 'Stanford University, Stanford, CA' },

  // London & UK
  'london': { lat: 51.5074, lng: -0.1278, displayName: 'London, UK' },
  'london, uk': { lat: 51.5074, lng: -0.1278, displayName: 'London, UK' },
  'canary wharf': { lat: 51.5054, lng: -0.0275, displayName: 'Canary Wharf, London, UK' },
  "king's cross": { lat: 51.5309, lng: -0.1233, displayName: "King's Cross Station, London, UK" },
  'kings cross': { lat: 51.5309, lng: -0.1233, displayName: "King's Cross Station, London, UK" },
  'st pancras': { lat: 51.5314, lng: -0.1261, displayName: 'St Pancras International, London' },
  'the shard': { lat: 51.5045, lng: -0.0865, displayName: 'The Shard, London, UK' },
  'heathrow': { lat: 51.4700, lng: -0.4543, displayName: 'Heathrow Airport (LHR), London' },
  'westminster': { lat: 51.4975, lng: -0.1357, displayName: 'Westminster, London, UK' },
  'manchester': { lat: 53.4808, lng: -2.2426, displayName: 'Manchester, UK' },
  'birmingham': { lat: 52.4862, lng: -1.8904, displayName: 'Birmingham, UK' },
  'edinburgh': { lat: 55.9533, lng: -3.1883, displayName: 'Edinburgh, UK' },

  // New York & US East Coast
  'new york': { lat: 40.7128, lng: -74.0060, displayName: 'New York City, NY' },
  'nyc': { lat: 40.7128, lng: -74.0060, displayName: 'New York City, NY' },
  'manhattan': { lat: 40.7831, lng: -73.9712, displayName: 'Manhattan, NY' },
  'brooklyn': { lat: 40.6782, lng: -73.9442, displayName: 'Brooklyn, NY' },
  'jfk airport': { lat: 40.6413, lng: -73.7781, displayName: 'JFK Airport, NY' },
  'boston': { lat: 42.3601, lng: -71.0589, displayName: 'Boston, MA' },
  'washington dc': { lat: 38.9072, lng: -77.0369, displayName: 'Washington, D.C.' },
  'chicago': { lat: 41.8781, lng: -87.6298, displayName: 'Chicago, IL' },
  'los angeles': { lat: 34.0522, lng: -118.2437, displayName: 'Los Angeles, CA' },
  'seattle': { lat: 47.6062, lng: -122.3321, displayName: 'Seattle, WA' },

  // Europe & Global
  'paris': { lat: 48.8566, lng: 2.3522, displayName: 'Paris, France' },
  'tokyo': { lat: 35.6762, lng: 139.6503, displayName: 'Tokyo, Japan' },
  'berlin': { lat: 52.5200, lng: 13.4050, displayName: 'Berlin, Germany' },
  'sydney': { lat: -33.8688, lng: 151.2093, displayName: 'Sydney, Australia' },
  'toronto': { lat: 43.6532, lng: -79.3832, displayName: 'Toronto, Canada' },
  'dublin': { lat: 53.3498, lng: -6.2603, displayName: 'Dublin, Ireland' },
};

export function parseCoordsFromText(text: string): LatLng | null {
  if (!text) return null;
  const match = text.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (match) {
    const lat = parseFloat(match[1]);
    const lng = parseFloat(match[2]);
    if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return { lat, lng, displayName: text };
    }
  }
  return null;
}

export async function geocodeLocation(query: string): Promise<LatLng> {
  const clean = (query || '').trim();
  if (!clean) {
    return { lat: 37.7749, lng: -122.4194, displayName: 'San Francisco, CA' };
  }

  // 1. Direct coordinate match (lat, lng)
  const parsed = parseCoordsFromText(clean);
  if (parsed) return parsed;

  // 2. Exact preset dictionary match ONLY
  const lower = clean.toLowerCase();
  for (const [key, coords] of Object.entries(PRESET_LOCATIONS)) {
    if (lower === key) {
      return coords;
    }
  }

  // 3. High-precision Geocoding via Photon Komoot API (supports postcodes, streets, landmarks)
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=1`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (resp.ok) {
      const data = await resp.json();
      if (data && Array.isArray(data.features) && data.features.length > 0) {
        const feat = data.features[0];
        const coords = feat.geometry?.coordinates; // [lng, lat]
        if (coords && coords.length >= 2) {
          const lng = coords[0];
          const lat = coords[1];
          const props = feat.properties || {};
          const labelParts = [
            props.name || props.street,
            props.postcode,
            props.city || props.town || props.state,
            props.country,
          ].filter(Boolean);
          const displayName = labelParts.join(', ') || clean;

          if (!isNaN(lat) && !isNaN(lng)) {
            return { lat, lng, displayName };
          }
        }
      }
    }
  } catch (err) {
    console.warn(`Photon geocode skipped for "${clean}":`, err);
  }

  // 4. Nominatim OpenStreetMap Geocoding API Backup
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(clean)}&limit=1&addressdetails=1`, {
      headers: { 'User-Agent': 'CommuteAssistant/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        if (!isNaN(lat) && !isNaN(lng)) {
          return { lat, lng, displayName: data[0].display_name || clean };
        }
      }
    }
  } catch (err) {
    console.warn(`Nominatim geocode skipped or timed out for "${clean}"`);
  }

  // 5. Check preset dictionary with strict word boundaries as backup
  for (const [key, coords] of Object.entries(PRESET_LOCATIONS)) {
    if (key.length > 2 && new RegExp(`\\b${key}\\b`, 'i').test(clean)) {
      return coords;
    }
  }

  // 6. Deterministic Hash Fallback based on text so unique locations produce realistic different points
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash << 5) - hash + clean.charCodeAt(i);
    hash |= 0;
  }
  const latOffset = ((Math.abs(hash) % 100) - 50) * 0.006;
  const lngOffset = ((Math.abs(hash >> 3) % 100) - 50) * 0.006;

  return {
    lat: 37.7749 + latOffset,
    lng: -122.4194 + lngOffset,
    displayName: clean,
  };
}

export async function autocompleteLocations(query: string): Promise<import('../types.js').LocationSuggestion[]> {
  const clean = (query || '').trim();
  if (!clean || clean.length < 2) return [];

  const results: import('../types.js').LocationSuggestion[] = [];
  const seen = new Set<string>();

  // 1. Check PRESET_LOCATIONS
  const lower = clean.toLowerCase();
  for (const [key, coords] of Object.entries(PRESET_LOCATIONS)) {
    if (key.includes(lower) || lower.includes(key)) {
      const keyName = coords.displayName || key;
      if (!seen.has(keyName)) {
        seen.add(keyName);
        results.push({
          displayName: keyName,
          address: keyName,
          lat: coords.lat,
          lng: coords.lng,
          type: 'landmark',
        });
      }
    }
  }

  // 2. Photon Komoot Autocomplete (high accuracy for addresses, postcodes & places)
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    const resp = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&limit=6`, {
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (resp.ok) {
      const data = await resp.json();
      if (data && Array.isArray(data.features)) {
        for (const feat of data.features) {
          const props = feat.properties || {};
          const coords = feat.geometry?.coordinates; // [lng, lat]
          if (!coords || coords.length < 2) continue;

          const lat = coords[1];
          const lng = coords[0];

          const title = props.name || props.street || props.postcode || props.district || props.city || clean;

          const addressParts = [
            props.housenumber ? `${props.housenumber} ${props.street || ''}` : props.street,
            props.district || props.suburb,
            props.postcode,
            props.city || props.town || props.state,
            props.country,
          ].filter(Boolean);

          const fullAddress = addressParts.join(', ') || title;

          if (!seen.has(fullAddress)) {
            seen.add(fullAddress);
            let type: 'postcode' | 'landmark' | 'address' | 'city' = 'address';
            if (props.postcode && (clean.toLowerCase().includes(props.postcode.toLowerCase()) || props.postcode.toLowerCase().includes(clean.toLowerCase()))) {
              type = 'postcode';
            } else if (props.osm_value === 'city' || props.osm_value === 'town') {
              type = 'city';
            } else if (props.osm_key === 'tourism' || props.osm_key === 'amenity' || props.name) {
              type = 'landmark';
            }

            results.push({
              displayName: title,
              address: fullAddress,
              city: props.city || props.town,
              postcode: props.postcode,
              country: props.country,
              lat,
              lng,
              type,
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn('Photon autocomplete error:', err);
  }

  // 3. Fallback Nominatim Search
  if (results.length === 0) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(clean)}&limit=5&addressdetails=1`, {
        headers: { 'User-Agent': 'CommuteAssistant/1.0' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data)) {
          for (const item of data) {
            const lat = parseFloat(item.lat);
            const lng = parseFloat(item.lon);
            const addr = item.address || {};
            const postcode = addr.postcode;
            const fullAddress = item.display_name || clean;

            if (!isNaN(lat) && !isNaN(lng) && !seen.has(fullAddress)) {
              seen.add(fullAddress);
              results.push({
                displayName: item.name || addr.road || addr.postcode || fullAddress.split(',')[0],
                address: fullAddress,
                city: addr.city || addr.town || addr.village,
                postcode,
                country: addr.country,
                lat,
                lng,
                type: postcode && clean.toUpperCase().includes(postcode.toUpperCase()) ? 'postcode' : 'address',
              });
            }
          }
        }
      }
    } catch (e) {
      console.warn('Nominatim fallback error:', e);
    }
  }

  return results.slice(0, 6);
}

export function calculateHaversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLng = (lng2 - lng1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export async function fetchOSRMRoute(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
  profile: 'driving' | 'bike' | 'foot' = 'driving'
): Promise<{ distanceKm: number; durationMinutes: number } | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);
    const url = `https://router.project-osrm.org/route/v1/${profile}/${lng1},${lat1};${lng2},${lat2}?overview=false`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (resp.ok) {
      const data = await resp.json();
      if (data && data.routes && data.routes.length > 0) {
        const route = data.routes[0];
        const distanceKm = parseFloat((route.distance / 1000).toFixed(1));
        const durationMinutes = Math.max(1, Math.round(route.duration / 60));
        return { distanceKm, durationMinutes };
      }
    }
  } catch (e) {
    // Fail silently to use physics model fallback
  }
  return null;
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
}

function mapGoogleVehicleType(vehicleType?: string): RouteStep['vehicleType'] {
  const normalized = (vehicleType || '').toLowerCase();
  if (normalized.includes('bus')) return 'bus';
  if (normalized.includes('subway') || normalized.includes('metro') || normalized.includes('underground')) return 'subway';
  if (normalized.includes('train') || normalized.includes('rail') || normalized.includes('tram')) return 'train';
  return 'bus';
}

function mapGoogleDirectionSteps(steps: any[]): RouteStep[] {
  return steps.map((step) => {
    const transit = step.transit_details;
    if (transit) {
      const line = transit.line || {};
      const lineName = line.short_name || line.name || transit.trip_short_name || 'Transit service';
      const vehicleType = mapGoogleVehicleType(line.vehicle?.type || line.vehicle?.name);
      const departureStop = transit.departure_stop?.name;
      const arrivalStop = transit.arrival_stop?.name;
      const departureTime = transit.departure_time?.text;
      const arrivalTime = transit.arrival_time?.text;
      const headsign = transit.headsign ? ` toward ${transit.headsign}` : '';
      const stopText = transit.num_stops ? ` (${transit.num_stops} stops)` : '';

      return {
        instruction: `Take ${lineName}${headsign}${stopText}`,
        distance: step.distance?.text || '',
        duration: step.duration?.text || '',
        mode: 'transit',
        lineName,
        vehicleType,
        departureStop,
        arrivalStop,
        departureTime,
        arrivalTime,
      };
    }

    const travelMode = (step.travel_mode || '').toLowerCase();
    const mode: TransportMode =
      travelMode === 'walking'
        ? 'walking'
        : travelMode === 'bicycling'
        ? 'bicycling'
        : travelMode === 'transit'
        ? 'transit'
        : 'driving';

    return {
      instruction: stripHtml(step.html_instructions || `Continue by ${mode}`),
      distance: step.distance?.text || '',
      duration: step.duration?.text || '',
      mode,
      vehicleType: mode === 'walking' ? 'walk' : mode === 'bicycling' ? 'bike' : mode === 'driving' ? 'car' : undefined,
    };
  });
}

export function buildGoogleMapsDirectionsUrl(origin: string, destination: string, mode: TransportMode): string {
  const travelMode = mode === 'bicycling' ? 'bicycling' : mode === 'walking' ? 'walking' : mode === 'driving' ? 'driving' : 'transit';
  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: travelMode,
  });

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export async function fetchGoogleMapsRoute(
  origin: string,
  destination: string,
  mode: TransportMode,
  timing?: { type: 'departure' | 'arrival'; timeMs: number }
): Promise<{
  distanceKm: number;
  durationMinutes: number;
  trafficDelayMinutes?: number;
  fareText?: string;
  steps?: RouteStep[];
  googleMapsUrl?: string;
} | null> {
  const apiKey = process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_PLATFORM_KEY;
  if (!apiKey) return null;

  const gMode = mode === 'bicycling' ? 'bicycling' : mode === 'transit' ? 'transit' : mode === 'walking' ? 'walking' : 'driving';
  const googleMapsUrl = buildGoogleMapsDirectionsUrl(origin, destination, mode);
  const routeTimeSeconds = timing && timing.timeMs > Date.now() ? Math.floor(timing.timeMs / 1000) : null;
  const timeParam =
    routeTimeSeconds && mode === 'transit' && timing?.type === 'arrival'
      ? `arrival_time=${routeTimeSeconds}`
      : routeTimeSeconds && (mode === 'transit' || mode === 'driving')
      ? `departure_time=${routeTimeSeconds}`
      : 'departure_time=now';

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    const directionsUrl = `https://maps.googleapis.com/maps/api/directions/json?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}&mode=${gMode}&${timeParam}&alternatives=false&units=metric&key=${apiKey}`;
    const directionsResp = await fetch(directionsUrl, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (directionsResp.ok) {
      const data = await directionsResp.json();
      const route = data.routes?.[0];
      const leg = route?.legs?.[0];

      if (data.status === 'OK' && leg?.distance?.value && leg?.duration?.value) {
        const distanceKm = parseFloat((leg.distance.value / 1000).toFixed(1));
        const durationSec = leg.duration_in_traffic?.value || leg.duration.value;
        const baseDurationSec = leg.duration.value;
        const durationMinutes = Math.max(1, Math.round(durationSec / 60));
        const trafficDelayMinutes = Math.max(0, Math.round((durationSec - baseDurationSec) / 60));

        return {
          distanceKm,
          durationMinutes,
          trafficDelayMinutes,
          fareText: route.fare?.text,
          steps: mapGoogleDirectionSteps(leg.steps || []),
          googleMapsUrl,
        };
      }

      console.warn('Google Directions request was rejected:', data.error_message || data.status || 'Unknown API response');
    } else {
      console.warn(`Google Directions request failed with HTTP ${directionsResp.status}`);
    }
  } catch (err) {
    console.warn('Google Directions API fetch error or timeout:', err);
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    
    // Call Google Maps Distance Matrix API
    const url = `https://maps.googleapis.com/maps/api/distancematrix/json?origins=${encodeURIComponent(origin)}&destinations=${encodeURIComponent(destination)}&mode=${gMode}&${timeParam}&key=${apiKey}`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (resp.ok) {
      const data = await resp.json();
      if (data.status === 'OK' && data.rows?.[0]?.elements?.[0]?.status === 'OK') {
        const element = data.rows[0].elements[0];
        const distanceKm = parseFloat((element.distance.value / 1000).toFixed(1));
        
        // Use duration_in_traffic if available for driving
        const durationSec = element.duration_in_traffic?.value || element.duration.value;
        const baseDurationSec = element.duration.value;
        const durationMinutes = Math.max(1, Math.round(durationSec / 60));
        const trafficDelayMinutes = Math.max(0, Math.round((durationSec - baseDurationSec) / 60));

        return {
          distanceKm,
          durationMinutes,
          trafficDelayMinutes,
          fareText: element.fare?.text,
          googleMapsUrl,
        };
      }

      console.warn(
        'Google Maps route request was rejected:',
        data.error_message || data.status || data.rows?.[0]?.elements?.[0]?.status || 'Unknown API response'
      );
    } else {
      console.warn(`Google Maps route request failed with HTTP ${resp.status}`);
    }
  } catch (err) {
    console.warn('Google Maps API fetch error or timeout:', err);
  }
  return null;
}

export async function computeAccurateRouteOptions(
  originAddress: string,
  event: CalendarEvent,
  buffers: Record<TransportMode, number>,
  useEventArrivalTime: boolean = true
): Promise<Record<TransportMode, RouteOption>> {
  const eventStartTimeMs = new Date(event.startTime).getTime();
  const destAddress = event.parsedDestination || event.location;
  const scheduledArrival = useEventArrivalTime ? { type: 'arrival' as const, timeMs: eventStartTimeMs } : undefined;
  const scheduledDeparture = useEventArrivalTime ? { type: 'departure' as const, timeMs: eventStartTimeMs } : undefined;

  // 1. Geocode origin & destination in parallel to obtain precise coordinates
  const [originGeo, destGeo] = await Promise.all([
    geocodeLocation(originAddress),
    geocodeLocation(destAddress),
  ]);

  // 2. Check if Google Maps API key is provided for exact routes
  const [gDriving, gTransit, gBike, gWalk] = await Promise.all([
    fetchGoogleMapsRoute(originAddress, destAddress, 'driving', scheduledDeparture),
    fetchGoogleMapsRoute(originAddress, destAddress, 'transit', scheduledArrival),
    fetchGoogleMapsRoute(originAddress, destAddress, 'bicycling', scheduledDeparture),
    fetchGoogleMapsRoute(originAddress, destAddress, 'walking', scheduledDeparture),
  ]);

  // 3. Fetch OSRM real road routes for all modes in parallel if Google Maps is absent
  const [osrmDriving, osrmBike, osrmFoot] = await Promise.all([
    gDriving ? null : fetchOSRMRoute(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng, 'driving'),
    gBike ? null : fetchOSRMRoute(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng, 'bike'),
    gWalk ? null : fetchOSRMRoute(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng, 'foot'),
  ]);

  // Straight line distance
  const straightLineKm = calculateHaversineDistanceKm(originGeo.lat, originGeo.lng, destGeo.lat, destGeo.lng);

  // Actual road distances (km)
  const actualDriveKm = gDriving?.distanceKm
    ? gDriving.distanceKm
    : osrmDriving
    ? Math.max(0.1, osrmDriving.distanceKm)
    : Math.max(0.1, parseFloat((straightLineKm * 1.28).toFixed(1)));

  const actualBikeKm = gBike?.distanceKm
    ? gBike.distanceKm
    : osrmBike
    ? Math.max(0.1, osrmBike.distanceKm)
    : Math.max(0.1, parseFloat((straightLineKm * 1.15).toFixed(1)));

  const actualWalkKm = gWalk?.distanceKm
    ? gWalk.distanceKm
    : osrmFoot
    ? Math.max(0.1, osrmFoot.distanceKm)
    : Math.max(0.1, parseFloat((straightLineKm * 1.08).toFixed(1)));

  // Currency & Region Context
  const combinedLoc = `${originAddress} ${destAddress} ${originGeo.displayName || ''} ${destGeo.displayName || ''}`;
  const isLondon = /london|uk|canary wharf|shard|st pancras|kings cross|westminster|heathrow/i.test(combinedLoc);
  const isEurope = /paris|france|berlin|germany|amsterdam|dublin/i.test(combinedLoc);
  const isJapan = /tokyo|japan/i.test(combinedLoc);
  const currencySymbol = isLondon ? '£' : isEurope ? '€' : isJapan ? '¥' : '$';

  // --- 1. DRIVING CALCULATION ---
  let driveTotalMin = gDriving
    ? gDriving.durationMinutes
    : osrmDriving
    ? osrmDriving.durationMinutes
    : actualDriveKm < 5
    ? Math.round((actualDriveKm / 30) * 60) + 2
    : actualDriveKm < 35
    ? Math.round((actualDriveKm / 48) * 60) + 4
    : Math.round((actualDriveKm / 78) * 60) + 8;

  const startHour = new Date(event.startTime).getHours();
  const isRushHour = (startHour >= 7 && startHour <= 9) || (startHour >= 16 && startHour <= 19);
  const driveTrafficDelay = gDriving?.trafficDelayMinutes !== undefined
    ? gDriving.trafficDelayMinutes
    : isRushHour
    ? Math.max(2, Math.round(driveTotalMin * 0.28))
    : Math.max(0, Math.round(driveTotalMin * 0.08));

  if (!gDriving) {
    driveTotalMin += driveTrafficDelay;
  }
  driveTotalMin = Math.max(1, driveTotalMin);

  const driveBuffer = buffers.driving || 8;
  const driveLeaveByMs = eventStartTimeMs - (driveTotalMin + driveBuffer) * 60 * 1000;
  const driveEtaMs = driveLeaveByMs + (driveTotalMin + driveBuffer) * 60 * 1000;

  const fuelCost = (actualDriveKm * 0.16).toFixed(2);
  const parkingToll = actualDriveKm > 8 ? 6.0 : 0.0;
  const driveCostText = isLondon
    ? `£${(parseFloat(fuelCost) + 5.0).toFixed(2)} (Fuel & Parking)`
    : `${currencySymbol}${(parseFloat(fuelCost) + parkingToll).toFixed(2)} (Gas & Tolls)`;

  const drivingOption: RouteOption = {
    mode: 'driving',
    durationMinutes: driveTotalMin,
    distanceKm: actualDriveKm,
    costEstimate: driveCostText,
    co2Kg: parseFloat((actualDriveKm * 0.14).toFixed(2)),
    trafficDelayMinutes: driveTrafficDelay,
    trafficStatus: driveTrafficDelay > 10 ? 'heavy' : driveTrafficDelay > 3 ? 'moderate' : 'clear',
    leaveByTime: new Date(driveLeaveByMs).toISOString(),
    etaTime: new Date(driveEtaMs).toISOString(),
    bufferMinutes: driveBuffer,
    updatedAt: new Date().toISOString(),
    googleMapsUrl: gDriving?.googleMapsUrl || buildGoogleMapsDirectionsUrl(originAddress, destAddress, 'driving'),
    steps: gDriving?.steps?.length ? gDriving.steps : [
      {
        instruction: `Depart ${originAddress.split(',')[0]} via primary route`,
        distance: `${(actualDriveKm * 0.15).toFixed(1)} km`,
        duration: `${Math.max(1, Math.round(driveTotalMin * 0.15))} min`,
        mode: 'driving',
      },
      {
        instruction: `Continue on main road toward ${destAddress.split(',')[0]}`,
        distance: `${(actualDriveKm * 0.7).toFixed(1)} km`,
        duration: `${Math.max(1, Math.round(driveTotalMin * 0.7))} min`,
        mode: 'driving',
      },
      {
        instruction: `Arrive at destination & park vehicle at ${destAddress}`,
        distance: `${(actualDriveKm * 0.15).toFixed(1)} km`,
        duration: `${Math.max(1, Math.round(driveTotalMin * 0.15))} min`,
        mode: 'driving',
      },
    ],
  };

  // --- 2. TRANSIT CALCULATION ---
  let transitMinutes = gTransit
    ? gTransit.durationMinutes
    : actualDriveKm < 10
    ? Math.round((actualDriveKm / 22) * 60) + 6
    : actualDriveKm < 60
    ? Math.round((actualDriveKm / 36) * 60) + 10
    : Math.round((actualDriveKm / 70) * 60) + 15;

  transitMinutes = Math.max(3, transitMinutes);
  const transitDelay = gTransit ? 0 : isRushHour ? 3 : 0;
  const transitTotalMin = transitMinutes + transitDelay;
  const transitBuffer = buffers.transit || 8;
  const transitLeaveByMs = eventStartTimeMs - (transitTotalMin + transitBuffer) * 60 * 1000;
  const transitEtaMs = transitLeaveByMs + (transitTotalMin + transitBuffer) * 60 * 1000;

  const transitFare = actualDriveKm < 10 ? 2.75 : actualDriveKm < 50 ? 6.5 : 18.5;
  const transitCostText = isLondon
    ? `£${actualDriveKm < 10 ? '2.80' : '6.50'} (TfL Contactless)`
    : `${currencySymbol}${transitFare.toFixed(2)} (Transit Pass)`;

  const correctedTransitCostText = gTransit?.fareText
    ? `${gTransit.fareText} (Google fare)`
    : isLondon
    ? 'TfL fare varies by zones'
    : `${currencySymbol}${transitFare.toFixed(2)} est.`;

  const transitOption: RouteOption = {
    mode: 'transit',
    durationMinutes: transitTotalMin,
    distanceKm: gTransit ? gTransit.distanceKm : parseFloat((actualDriveKm * 1.05).toFixed(1)),
    costEstimate: correctedTransitCostText,
    co2Kg: parseFloat((actualDriveKm * 0.035).toFixed(2)),
    trafficDelayMinutes: transitDelay,
    trafficStatus: transitDelay > 0 ? 'moderate' : 'clear',
    leaveByTime: new Date(transitLeaveByMs).toISOString(),
    etaTime: new Date(transitEtaMs).toISOString(),
    bufferMinutes: transitBuffer,
    updatedAt: new Date().toISOString(),
    googleMapsUrl: gTransit?.googleMapsUrl || buildGoogleMapsDirectionsUrl(originAddress, destAddress, 'transit'),
    steps: gTransit?.steps?.length ? gTransit.steps : [
      {
        instruction: `Walk to nearest transit station`,
        distance: '0.2 km',
        duration: '3 min',
        mode: 'walking',
      },
      {
        instruction: `Board Metro / Bus line toward ${destAddress.split(',')[0]}`,
        distance: `${actualDriveKm.toFixed(1)} km`,
        duration: `${Math.max(1, transitTotalMin - 6)} min`,
        mode: 'transit',
      },
      {
        instruction: `Walk from station exit to destination`,
        distance: '0.1 km',
        duration: '3 min',
        mode: 'walking',
      },
    ],
  };

  // --- 3. BICYCLING CALCULATION ---
  const bikeTotalMin = gBike
    ? gBike.durationMinutes
    : osrmBike
    ? osrmBike.durationMinutes
    : Math.max(2, Math.round(actualBikeKm * 3.75));
  const bikeBuffer = buffers.bicycling || 5;
  const bikeLeaveByMs = eventStartTimeMs - (bikeTotalMin + bikeBuffer) * 60 * 1000;
  const bikeEtaMs = bikeLeaveByMs + (bikeTotalMin + bikeBuffer) * 60 * 1000;

  const bicyclingOption: RouteOption = {
    mode: 'bicycling',
    durationMinutes: bikeTotalMin,
    distanceKm: actualBikeKm,
    costEstimate: `${currencySymbol}0.00 (Personal Bicycle)`,
    co2Kg: 0.0,
    trafficDelayMinutes: 0,
    trafficStatus: 'clear',
    leaveByTime: new Date(bikeLeaveByMs).toISOString(),
    etaTime: new Date(bikeEtaMs).toISOString(),
    bufferMinutes: bikeBuffer,
    updatedAt: new Date().toISOString(),
    googleMapsUrl: gBike?.googleMapsUrl || buildGoogleMapsDirectionsUrl(originAddress, destAddress, 'bicycling'),
    steps: gBike?.steps?.length ? gBike.steps : [
      {
        instruction: `Unlock bicycle & follow dedicated bike path`,
        distance: `${actualBikeKm.toFixed(1)} km`,
        duration: `${bikeTotalMin} min`,
        mode: 'bicycling',
      },
    ],
  };

  // --- 4. WALKING CALCULATION ---
  const walkTotalMin = gWalk
    ? gWalk.durationMinutes
    : osrmFoot
    ? osrmFoot.durationMinutes
    : Math.max(1, Math.round(actualWalkKm * 12.5));
  const walkBuffer = buffers.walking || 2;
  const walkLeaveByMs = eventStartTimeMs - (walkTotalMin + walkBuffer) * 60 * 1000;
  const walkEtaMs = walkLeaveByMs + (walkTotalMin + walkBuffer) * 60 * 1000;

  const walkingOption: RouteOption = {
    mode: 'walking',
    durationMinutes: walkTotalMin,
    distanceKm: actualWalkKm,
    costEstimate: '$0.00 (Free & Zero Emissions)',
    co2Kg: 0.0,
    trafficDelayMinutes: 0,
    trafficStatus: 'clear',
    leaveByTime: new Date(walkLeaveByMs).toISOString(),
    etaTime: new Date(walkEtaMs).toISOString(),
    bufferMinutes: walkBuffer,
    updatedAt: new Date().toISOString(),
    googleMapsUrl: gWalk?.googleMapsUrl || buildGoogleMapsDirectionsUrl(originAddress, destAddress, 'walking'),
    steps: gWalk?.steps?.length ? gWalk.steps : [
      {
        instruction: `Walk along pedestrian path directly to ${destAddress}`,
        distance: `${actualWalkKm.toFixed(1)} km`,
        duration: `${walkTotalMin} min`,
        mode: 'walking',
      },
    ],
  };

  return {
    driving: drivingOption,
    transit: transitOption,
    bicycling: bicyclingOption,
    walking: walkingOption,
  };
}
