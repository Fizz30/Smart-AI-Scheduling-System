import {
  CalendarEvent,
  UserPreferences,
  CommuteNotification,
  AICommuteAdvice,
  SystemSchema,
  TransportMode,
  RouteOption,
} from '../types';

function buildGoogleMapsDirectionsUrl(origin: string, destination: string, mode: TransportMode): string {
  const travelMode = mode === 'bicycling' ? 'bicycling' : mode === 'walking' ? 'walking' : mode === 'driving' ? 'driving' : 'transit';
  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: travelMode,
  });

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export async function calculateCommuteRoute(
  origin: string,
  destination: string,
  mode: TransportMode,
  departureTime?: string
): Promise<RouteOption> {
  try {
    const res = await fetch('/api/route/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin, destination, mode, departureTime }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('API calculate error, using fallback:', err);
  }

  // Fallback estimation calculation
  const now = new Date();
  const dur = mode === 'driving' ? 24 : mode === 'transit' ? 18 : mode === 'bicycling' ? 32 : 55;
  const buffer = mode === 'transit' ? 10 : mode === 'driving' ? 8 : mode === 'bicycling' ? 5 : 2;
  const leaveTime = new Date(now.getTime() + 15 * 60 * 1000);
  const etaTime = new Date(leaveTime.getTime() + (dur + buffer) * 60 * 1000);
  const routeText = `${origin} ${destination}`;
  const isLondonRoute = /london|uk|greater london|tfL|postcode|e1|ec|wc|n1|se1|sw1/i.test(routeText);
  const fallbackCost =
    mode === 'transit'
      ? isLondonRoute
        ? 'TfL fare varies by zones'
        : 'Transit fare unavailable'
      : mode === 'driving'
      ? 'Fuel/parking estimate unavailable'
      : 'Free';

  return {
    mode,
    durationMinutes: dur,
    distanceKm: mode === 'walking' ? 3.8 : 8.5,
    costEstimate: fallbackCost,
    co2Kg: mode === 'driving' ? 2.4 : mode === 'transit' ? 0.3 : 0,
    trafficDelayMinutes: mode === 'driving' ? 6 : 0,
    trafficStatus: mode === 'driving' ? 'moderate' : 'clear',
    leaveByTime: leaveTime.toISOString(),
    etaTime: etaTime.toISOString(),
    bufferMinutes: buffer,
    googleMapsUrl: buildGoogleMapsDirectionsUrl(origin, destination, mode),
    steps: [
      {
        instruction: `Depart from ${origin} via ${mode}`,
        distance: '0.2 km',
        duration: '2 mins',
        mode,
      },
      {
        instruction: `Head towards ${destination}`,
        distance: '8.1 km',
        duration: `${dur - 4} mins`,
        mode,
      },
      {
        instruction: `Arrive at ${destination}`,
        distance: '0.2 km',
        duration: '2 mins',
        mode,
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchEvents(): Promise<CalendarEvent[]> {
  try {
    const res = await fetch('/api/events');
    if (!res.ok) throw new Error('Failed to fetch events');
    return await res.json();
  } catch (err) {
    console.warn('API error fetching events:', err);
    return [];
  }
}

export async function createEvent(eventData: Partial<CalendarEvent>): Promise<CalendarEvent> {
  const res = await fetch('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(eventData),
  });
  if (!res.ok) throw new Error('Failed to create event');
  return await res.json();
}

export async function updateEvent(id: string, eventData: Partial<CalendarEvent>): Promise<CalendarEvent> {
  const res = await fetch(`/api/events/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(eventData),
  });
  if (!res.ok) throw new Error('Failed to update event');
  return await res.json();
}

export async function deleteEvent(id: string): Promise<{ success: boolean }> {
  const res = await fetch(`/api/events/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error('Failed to delete event');
  return await res.json();
}

export async function syncGoogleCalendar(): Promise<{ count: number; events: CalendarEvent[] }> {
  const res = await fetch('/api/events/sync', { method: 'POST' });
  if (!res.ok) throw new Error('Calendar sync failed');
  return await res.json();
}

export async function fetchPreferences(): Promise<UserPreferences> {
  try {
    const res = await fetch('/api/preferences');
    if (!res.ok) throw new Error('Failed to fetch preferences');
    return await res.json();
  } catch (err) {
    console.warn('API error fetching preferences:', err);
    throw err;
  }
}

export async function updatePreferences(prefs: Partial<UserPreferences>): Promise<UserPreferences> {
  const res = await fetch('/api/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(prefs),
  });
  if (!res.ok) throw new Error('Failed to update preferences');
  return await res.json();
}

export async function fetchNotifications(): Promise<CommuteNotification[]> {
  try {
    const res = await fetch('/api/notifications');
    if (!res.ok) throw new Error('Failed to fetch notifications');
    return await res.json();
  } catch (err) {
    console.warn('API error fetching notifications:', err);
    return [];
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  await fetch('/api/notifications/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
}

export async function triggerTestNotification(): Promise<CommuteNotification> {
  const res = await fetch('/api/notifications/trigger-test', {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Failed to trigger test alert');
  const data = await res.json();
  return data.notification;
}

export async function getAIRecommendation(eventId: string, mode?: TransportMode): Promise<AICommuteAdvice> {
  const res = await fetch('/api/ai/recommendation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventId, mode }),
  });
  if (!res.ok) throw new Error('Failed to fetch AI recommendation');
  return await res.json();
}

export async function askAIChat(userMessage: string): Promise<string> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userMessage }),
  });
  if (!res.ok) throw new Error('Failed to chat with AI');
  const data = await res.json();
  return data.reply;
}

export async function fetchDatabaseSchema(): Promise<SystemSchema> {
  const res = await fetch('/api/schema');
  if (!res.ok) throw new Error('Failed to fetch schema');
  return await res.json();
}
