import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import {
  CalendarEvent,
  UserPreferences,
  CommuteNotification,
  RouteOption,
  TransportMode,
  TrafficStatus,
  RouteStep,
} from './src/types.js';
import { defaultPreferences, getSampleEvents, initialNotifications } from './src/data/mockEvents.js';
import { computeAccurateRouteOptions, autocompleteLocations } from './src/services/accurateRoutingEngine.js';

// Match Vite's local-development env behavior for the Node/Express process.
// Existing process variables keep priority for deployed environments.
dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const app = express();
const PORT = 3000;

app.use(express.json());

// In-memory persistent database store
let eventsStore: CalendarEvent[] = [];
let preferencesStore: UserPreferences = { ...defaultPreferences };
let notificationsStore: CommuteNotification[] = [];

function getRoutingOrigin(): string {
  if (Number.isFinite(preferencesStore.originLat) && Number.isFinite(preferencesStore.originLng)) {
    return `${preferencesStore.originLat},${preferencesStore.originLng}`;
  }

  return preferencesStore.originAddress;
}

// Helper to compute route options for an event location
async function computeRouteOptionsForEvent(
  originAddress: string,
  event: CalendarEvent,
  buffers: Record<TransportMode, number>,
  useEventArrivalTime: boolean = true
): Promise<Record<TransportMode, RouteOption>> {
  return await computeAccurateRouteOptions(originAddress, event, buffers, useEventArrivalTime);
}

// Compute initial route options for default events
async function refreshAllEventRoutes() {
  const routingOrigin = getRoutingOrigin();
  const updatedEvents = await Promise.all(
    eventsStore.map(async (evt) => {
      try {
        const routeOptions = await computeAccurateRouteOptions(routingOrigin, evt, preferencesStore.buffers);
        return {
          ...evt,
          routeOptions,
        };
      } catch (err) {
        console.error(`Route refresh failed for event ${evt.id}:`, err);
        return evt;
      }
    })
  );
  eventsStore = updatedEvents;
}

async function attachRouteOptions(event: CalendarEvent): Promise<CalendarEvent> {
  try {
    const routeOptions = await computeRouteOptionsForEvent(getRoutingOrigin(), event, preferencesStore.buffers);
    return {
      ...event,
      routeOptions,
    };
  } catch (err) {
    console.error(`Route calculation failed for event ${event.id}:`, err);
    return {
      ...event,
    };
  }
}

// Initial calculation
refreshAllEventRoutes().catch((err) => console.error('Initial route refresh error:', err));

// --- API ROUTES ---

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// GET /api/location/autocomplete - Autocomplete suggestions for postcodes & addresses
app.get('/api/location/autocomplete', async (req, res) => {
  const query = (req.query.q as string) || '';
  try {
    const suggestions = await autocompleteLocations(query);
    res.json(suggestions);
  } catch (err) {
    console.error('Autocomplete API error:', err);
    res.json([]);
  }
});

// POST /api/route/calculate - Quick calculator endpoint
app.post('/api/route/calculate', async (req, res) => {
  const { origin, destination, mode, departureTime } = req.body;
  const orig = origin || preferencesStore.originAddress;
  const dest = destination || 'Salesforce Tower, San Francisco';
  const selectedMode: TransportMode = mode || 'transit';

  const now = departureTime ? new Date(departureTime).getTime() : Date.now();
  const dummyEvent: CalendarEvent = {
    id: 'calc-temp',
    title: `Commute to ${dest}`,
    location: dest,
    parsedDestination: dest,
    startTime: new Date(now + 60 * 60 * 1000).toISOString(),
    endTime: new Date(now + 120 * 60 * 1000).toISOString(),
    category: 'work',
    selectedMode,
  };

  const routes = await computeRouteOptionsForEvent(orig, dummyEvent, preferencesStore.buffers, false);
  res.json(routes[selectedMode]);
});

// GET /api/events - List events with calculated leave-by times
app.get('/api/events', async (req, res) => {
  await refreshAllEventRoutes();
  res.json(eventsStore);
});

// POST /api/events - Create new event
app.post('/api/events', async (req, res) => {
  const { title, location, parsedDestination, startTime, endTime, category, notes, selectedMode } = req.body;

  if (!title || !location || !startTime || !endTime) {
    return res.status(400).json({ error: 'Missing required fields: title, location, startTime, endTime' });
  }

  const newEvt: CalendarEvent = {
    id: `evt-${Date.now()}`,
    title,
    location,
    parsedDestination: parsedDestination || location,
    startTime,
    endTime,
    category: category || 'work',
    notes: notes || '',
    isSynced: false,
    selectedMode: selectedMode || 'transit',
    recommendedMode: selectedMode || 'transit',
    color: category === 'health' ? '#ec4899' : category === 'social' ? '#10b981' : '#3b82f6',
  };

  const eventWithRoutes = await attachRouteOptions(newEvt);
  eventsStore.unshift(eventWithRoutes);

  res.status(201).json(eventWithRoutes);
});

// PUT /api/events/:id - Update event
app.put('/api/events/:id', async (req, res) => {
  const { id } = req.params;
  const index = eventsStore.findIndex((e) => e.id === id);

  if (index === -1) {
    return res.status(404).json({ error: 'Event not found' });
  }

  const updatedEvt = {
    ...eventsStore[index],
    ...req.body,
  };

  const eventWithRoutes = await attachRouteOptions(updatedEvt);
  eventsStore[index] = eventWithRoutes;

  res.json(eventWithRoutes);
});

// DELETE /api/events/:id
app.delete('/api/events/:id', (req, res) => {
  const { id } = req.params;
  eventsStore = eventsStore.filter((e) => e.id !== id);
  res.json({ success: true, id });
});

// POST /api/events/sync - Refresh Google Calendar sync
app.post('/api/events/sync', async (req, res) => {
  await refreshAllEventRoutes();

  // Add a sync notification
  const syncNotif: CommuteNotification = {
    id: `notif-sync-${Date.now()}`,
    eventId: eventsStore[0]?.id || 'evt-none',
    eventTitle: 'Google Calendar Sync',
    type: 'live_update',
    message: `Calendar refreshed (${eventsStore.length} schedules synced).`,
    timestamp: new Date().toISOString(),
    read: false,
    mode: 'transit',
    leaveByTime: eventsStore[0]?.routeOptions?.transit.leaveByTime || new Date().toISOString(),
  };
  notificationsStore.unshift(syncNotif);

  res.json({ success: true, count: eventsStore.length, events: eventsStore });
});

// GET /api/preferences
app.get('/api/preferences', (req, res) => {
  res.json(preferencesStore);
});

// PUT /api/preferences
app.put('/api/preferences', async (req, res) => {
  preferencesStore = {
    ...preferencesStore,
    ...req.body,
  };
  await refreshAllEventRoutes();
  res.json(preferencesStore);
});

// GET /api/notifications
app.get('/api/notifications', (req, res) => {
  res.json(notificationsStore);
});

// POST /api/notifications/read
app.post('/api/notifications/read', (req, res) => {
  const { id } = req.body;
  if (id === 'all') {
    notificationsStore = notificationsStore.map((n) => ({ ...n, read: true }));
  } else {
    notificationsStore = notificationsStore.map((n) => (n.id === id ? { ...n, read: true } : n));
  }
  res.json({ success: true, notifications: notificationsStore });
});

// POST /api/notifications/trigger-test
app.post('/api/notifications/trigger-test', async (req, res) => {
  const nextEvent = eventsStore[0] || getSampleEvents()[0];
  const mode: TransportMode = nextEvent.selectedMode || 'transit';
  const routes = await computeRouteOptionsForEvent(getRoutingOrigin(), nextEvent, preferencesStore.buffers);
  const route = nextEvent.routeOptions?.[mode] || routes[mode];

  const testNotif: CommuteNotification = {
    id: `notif-test-${Date.now()}`,
    eventId: nextEvent.id,
    eventTitle: nextEvent.title,
    type: 'leave_now',
    message: `🚨 LEAVE NOW! Leave by ${new Date(route.leaveByTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} via ${mode.toUpperCase()} for "${nextEvent.title}". Traffic status: ${route.trafficStatus}.`,
    timestamp: new Date().toISOString(),
    read: false,
    mode: mode,
    leaveByTime: route.leaveByTime,
    deltaMinutes: route.trafficDelayMinutes,
  };

  notificationsStore.unshift(testNotif);
  res.json({ success: true, notification: testNotif });
});

// POST /api/ai/recommendation - Get Gemini AI Commute Recommendation
app.post('/api/ai/recommendation', async (req, res) => {
  const { eventId, mode } = req.body;
  const evt = eventsStore.find((e) => e.id === eventId) || eventsStore[0];

  if (!evt) {
    return res.status(404).json({ error: 'Event not found' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    // Graceful fallback response if API key is not configured
    return res.json({
      eventTitle: evt.title,
      recommendedMode: 'transit',
      leaveByTime: evt.routeOptions?.transit.leaveByTime || new Date().toISOString(),
      reasoning: 'Public transit is recommended for Downtown SF due to high parking costs ($38-$45) and heavy Mission St congestion. Bus 38R provides a direct 18-min connection.',
      trafficWarning: 'Moderate congestion expected near Embarcadero exit (+5 min delay).',
      weatherImpact: 'Clear skies (68°F), ideal for walking or bicycling.',
      alternativeOption: 'Walking takes only 22 minutes along scenic Embarcadero.',
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const routesSummary = JSON.stringify(evt.routeOptions, null, 2);
    const prompt = `You are a Smart Commute AI Assistant. Analyze this event and routing options to provide concise, actionable commute advice.
Event: "${evt.title}" at "${evt.location}" starting at ${evt.startTime}.
Origin: "${preferencesStore.originAddress}".
Routing Options:
${routesSummary}

Respond strictly in valid JSON format matching this structure:
{
  "eventTitle": "${evt.title}",
  "recommendedMode": "driving" | "transit" | "bicycling" | "walking",
  "leaveByTime": "ISO string",
  "reasoning": "1-2 sentences on why this mode is optimal",
  "trafficWarning": "brief traffic/delay warning",
  "weatherImpact": "brief weather impact statement",
  "alternativeOption": "brief alternative mode suggestion"
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text || '';
    const parsed = JSON.parse(text);
    res.json(parsed);
  } catch (error) {
    console.error('Gemini AI error:', error);
    res.json({
      eventTitle: evt.title,
      recommendedMode: evt.selectedMode || 'transit',
      leaveByTime: evt.routeOptions?.transit.leaveByTime || new Date().toISOString(),
      reasoning: 'Transit is recommended to avoid SF parking fees and traffic spikes on Hwy 101.',
      trafficWarning: 'Traffic is moderate around Downtown.',
      weatherImpact: 'Pleasant weather for transit or biking.',
      alternativeOption: 'Bicycling takes 18 min with zero carbon emissions.',
    });
  }
});

// POST /api/ai/chat - AI Commute Advisor Chat Endpoint
app.post('/api/ai/chat', async (req, res) => {
  const { userMessage } = req.body;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.json({
      reply: `I'm your Smart Commute Assistant! Based on your schedule today, you have ${eventsStore.length} upcoming events. For your next event "${eventsStore[0]?.title}", taking Public Transit with a 10-minute buffer gives you the best leave-by window at ${eventsStore[0]?.routeOptions?.transit ? new Date(eventsStore[0].routeOptions.transit.leaveByTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '11:45 AM'}.`,
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const context = `Context: User origin is "${preferencesStore.originAddress}". Buffer settings: ${JSON.stringify(preferencesStore.buffers)}. Upcoming events count: ${eventsStore.length}. Next event: "${eventsStore[0]?.title}" at "${eventsStore[0]?.location}".`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: `${context}\n\nUser Question: ${userMessage}\n\nProvide a helpful, friendly, and concise commute advice response.`,
    });

    res.json({ reply: response.text || 'I analyzed your commute options and recommend checking your live leave-by countdown!' });
  } catch (error) {
    res.json({ reply: 'I analyzed your commute options and recommend keeping a 10-minute transit buffer during rush hour.' });
  }
});

// GET /api/schema - PostgreSQL Schema & Architecture Spec
app.get('/api/schema', (req, res) => {
  res.json({
    tables: [
      {
        name: 'users',
        description: 'User profile, OAuth tokens, and home/work default origin locations',
        sql: `CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  full_name VARCHAR(255),
  google_refresh_token TEXT,
  origin_address TEXT NOT NULL,
  origin_lat DECIMAL(9,6),
  origin_lng DECIMAL(9,6),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);`,
      },
      {
        name: 'calendar_events',
        description: 'Synced calendar events, locations, and user selected travel mode',
        sql: `CREATE TABLE calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  google_event_id VARCHAR(255),
  title VARCHAR(255) NOT NULL,
  location TEXT NOT NULL,
  parsed_destination TEXT,
  lat DECIMAL(9,6),
  lng DECIMAL(9,6),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  category VARCHAR(50) DEFAULT 'work',
  selected_mode VARCHAR(20) DEFAULT 'transit',
  is_synced BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);`,
      },
      {
        name: 'route_estimates',
        description: 'Cached multi-mode Directions & Distance Matrix travel metrics per event',
        sql: `CREATE TABLE route_estimates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID REFERENCES calendar_events(id) ON DELETE CASCADE,
  mode VARCHAR(20) NOT NULL, -- driving | transit | bicycling | walking
  duration_minutes INT NOT NULL,
  distance_km DECIMAL(6,2) NOT NULL,
  traffic_delay_minutes INT DEFAULT 0,
  traffic_status VARCHAR(20) DEFAULT 'clear',
  leave_by_time TIMESTAMPTZ NOT NULL,
  eta_time TIMESTAMPTZ NOT NULL,
  buffer_minutes INT NOT NULL,
  cost_estimate VARCHAR(50),
  co2_kg DECIMAL(5,2),
  steps_json JSONB,
  computed_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_event_mode UNIQUE (event_id, mode)
);`,
      },
      {
        name: 'notifications_sent',
        description: 'Audit log of debounced alerts sent to prevent duplicate push spam',
        sql: `CREATE TABLE notifications_sent (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  event_id UUID REFERENCES calendar_events(id) ON DELETE CASCADE,
  notification_type VARCHAR(30) NOT NULL, -- heads_up | leave_now | live_update | delay_warning
  message TEXT NOT NULL,
  mode VARCHAR(20) NOT NULL,
  leave_by_time TIMESTAMPTZ NOT NULL,
  delta_minutes INT DEFAULT 0,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  read BOOLEAN DEFAULT false
);`,
      },
      {
        name: 'user_preferences',
        description: 'Per-mode buffer minutes, quiet hours, and notification thresholds',
        sql: `CREATE TABLE user_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  driving_buffer_min INT DEFAULT 8,
  transit_buffer_min INT DEFAULT 10,
  bicycling_buffer_min INT DEFAULT 5,
  walking_buffer_min INT DEFAULT 2,
  quiet_hours_enabled BOOLEAN DEFAULT true,
  quiet_hours_start TIME DEFAULT '22:00',
  quiet_hours_end TIME DEFAULT '07:00',
  heads_up_min INT DEFAULT 60,
  debounce_delta_min INT DEFAULT 2,
  poll_interval_min INT DEFAULT 5
);`,
      },
    ],
    architecture: {
      syncEngine: 'Google Calendar API Push Notifications (watch channels) with polling fallback every 5 minutes.',
      routeEngine: 'Cron job (node-cron / Cloud Scheduler) recomputes Google Maps Distance Matrix & Directions API for events within 6 hours.',
      notificationEngine: 'Web Push API engine with 2-minute delta debouncing to prevent spamming users.',
    },
  });
});

// Setup Vite development server or production static serving
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api')) {
        return next();
      }
      try {
        const indexPath = path.join(process.cwd(), 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Commute Assistant server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
