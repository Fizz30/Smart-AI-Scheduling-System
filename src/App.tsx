import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  Clock,
  Navigation,
  Sparkles,
  Zap,
  MapPin,
  Car,
  Bus,
  Bike,
  Footprints,
  Sliders,
  ChevronRight,
  RefreshCw,
  Bell,
  Database,
  Plus,
  ShieldAlert,
  Search,
  Calculator,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Leaf,
  DollarSign,
  Locate,
  Crosshair,
  Compass,
  Radio,
  X,
  ExternalLink,
} from 'lucide-react';
import {
  CalendarEvent,
  UserPreferences,
  CommuteNotification,
  TransportMode,
  RouteOption,
} from './types';
import { LocationAutocompleteInput } from './components/LocationAutocompleteInput';

import {
  fetchEvents,
  fetchPreferences,
  fetchNotifications,
  createEvent,
  updateEvent,
  deleteEvent,
  syncGoogleCalendar,
  updatePreferences,
  markNotificationRead,
  triggerTestNotification,
  calculateCommuteRoute,
} from './services/api';
import {
  createDepartureNotification,
  createEventAddedNotification,
  ensureDesktopNotificationPermission,
  getSelectedRoute,
  sendDesktopNotification,
} from './services/desktopNotifications';
import { defaultPreferences, LONDON_SAMPLE_EVENTS, SF_SAMPLE_EVENTS, initialNotifications } from './data/mockEvents';
import { Header } from './components/Header';
import { EventList } from './components/EventList';
import { ModeComparison } from './components/ModeComparison';
import { RouteMapVisualizer } from './components/RouteMapVisualizer';
import { AICommuteAdvisor } from './components/AICommuteAdvisor';
import { NotificationCenter } from './components/NotificationCenter';
import { EventModal } from './components/EventModal';
import { SettingsModal } from './components/SettingsModal';
import { DatabaseSchemaModal } from './components/DatabaseSchemaModal';

type NotificationToast = CommuteNotification & {
  toastId: string;
};

export default function App() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [preferences, setPreferences] = useState<UserPreferences>(defaultPreferences);
  const [notifications, setNotifications] = useState<CommuteNotification[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  // Region switcher state
  const [activeRegion, setActiveRegion] = useState<'london' | 'sf' | 'paris' | 'tokyo'>('london');

  // Quick Calculator State - Defaults to London UK
  const [calcDestination, setCalcDestination] = useState<string>('One Canada Square, Canary Wharf, London E14 5AB, UK');
  const [calcMode, setCalcMode] = useState<TransportMode>('transit');
  const [calcOrigin, setCalcOrigin] = useState<string>("King's Cross St. Pancras Station, Euston Rd, London N1 9AL, UK");
  const [calcResult, setCalcResult] = useState<RouteOption | null>(null);
  const [isCalculating, setIsCalculating] = useState<boolean>(false);

  // Geolocation Current Position State
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isCurrentLocationUsed, setIsCurrentLocationUsed] = useState<boolean>(false);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);

  // Modals & Panels State
  const [isNotificationOpen, setIsNotificationOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isSchemaOpen, setIsSchemaOpen] = useState<boolean>(false);
  const [isEventModalOpen, setIsEventModalOpen] = useState<boolean>(false);
  const [eventToEdit, setEventToEdit] = useState<CalendarEvent | null>(null);

  const [modeCompareEvent, setModeCompareEvent] = useState<CalendarEvent | null>(null);
  const [mapVisualizerEvent, setMapVisualizerEvent] = useState<CalendarEvent | null>(null);
  const [aiAdviceEvent, setAiAdviceEvent] = useState<CalendarEvent | null>(null);
  const [notificationToasts, setNotificationToasts] = useState<NotificationToast[]>([]);
  const scheduledDepartureTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const sentDepartureNotifications = useRef<Set<string>>(new Set());

  const showNotificationToast = (notification: CommuteNotification) => {
    const toastId = `toast-${notification.id}-${Date.now()}`;
    setNotificationToasts((prev) => [{ ...notification, toastId }, ...prev].slice(0, 3));

    window.setTimeout(() => {
      setNotificationToasts((prev) => prev.filter((toast) => toast.toastId !== toastId));
    }, notification.type === 'leave_now' ? 9000 : 6500);
  };

  const publishNotification = (notification: CommuteNotification) => {
    setNotifications((prev) => [notification, ...prev]);
    showNotificationToast(notification);
    sendDesktopNotification(notification.message);
  };

  // Initial Load
  useEffect(() => {
    async function init() {
      setLoading(true);
      try {
        const [evts, prefs, notifs] = await Promise.all([
          fetchEvents(),
          fetchPreferences().catch(() => defaultPreferences),
          fetchNotifications(),
        ]);
        setEvents(evts);
        setPreferences(prefs || defaultPreferences);
        if (prefs?.originAddress) setCalcOrigin(prefs.originAddress);
        setNotifications(notifs);
      } catch (err) {
        console.error('Initialization error:', err);
        setEvents([]);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  // Switch City / Region Handler
  const handleSwitchRegion = async (region: 'london' | 'sf' | 'paris' | 'tokyo') => {
    setActiveRegion(region);
    let newOrigin = '';
    let newDest = '';

    if (region === 'london') {
      newOrigin = "King's Cross St. Pancras Station, Euston Rd, London N1 9AL, UK";
      newDest = 'One Canada Square, Canary Wharf, London E14 5AB, UK';
    } else if (region === 'sf') {
      newOrigin = '100 Howard St, San Francisco, CA 94105';
      newDest = 'Salesforce Tower, 415 Mission St, San Francisco, CA';
    } else if (region === 'paris') {
      newOrigin = 'Gare du Nord, 18 Rue de Dunkerque, 75010 Paris, France';
      newDest = 'Grande Arche, La Défense, 92800 Puteaux, France';
    } else if (region === 'tokyo') {
      newOrigin = 'Shinjuku Station, 3 Chome Shinjuku, Tokyo 160-0022, Japan';
      newDest = 'Shibuya Sky, 2 Chome-24-12 Shibuya, Tokyo, Japan';
    }

    setCalcOrigin(newOrigin);
    setCalcDestination(newDest);

    // Update preferences origin
    handleSavePreferences({ originAddress: newOrigin });

    // Recalculate route
    setIsCalculating(true);
    try {
      const route = await calculateCommuteRoute(newOrigin, newDest, calcMode, new Date().toISOString());
      setCalcResult(route);
    } catch (err) {
      console.error('Error switching region route calculation:', err);
    } finally {
      setIsCalculating(false);
    }
  };

  // Quick Calculator Action
  const handleCalculateCommute = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!calcDestination.trim()) return;

    const routingOrigin =
      isCurrentLocationUsed && gpsCoords
        ? `${gpsCoords.lat},${gpsCoords.lng}`
        : calcOrigin || preferences.originAddress;

    setIsCalculating(true);
    try {
      const route = await calculateCommuteRoute(
        routingOrigin,
        calcDestination,
        calcMode,
        new Date().toISOString()
      );
      setCalcResult(route);
    } catch (err) {
      console.error('Calculation error:', err);
    } finally {
      setIsCalculating(false);
    }
  };

  // Geolocation Current Position Handler
  const handleLocateCurrentPosition = async () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        setGpsCoords({ lat: latitude, lng: longitude, accuracy });

        let formattedLocation = `📍 GPS Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`;

        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 3000);
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`,
            { signal: controller.signal }
          );
          clearTimeout(timeoutId);

          if (response.ok) {
            const data = await response.json();
            if (data && data.display_name) {
              const addr = data.address || {};
              const placeName = addr.road || addr.suburb || addr.neighbourhood || addr.amenity || addr.building;
              const city = addr.city || addr.town || addr.village || addr.state || addr.country;
              if (placeName && city) {
                formattedLocation = `📍 ${placeName}, ${city} (Current GPS)`;
              } else {
                formattedLocation = `📍 ${data.display_name.split(',').slice(0, 3).join(',')} (Current GPS)`;
              }
            }
          }
        } catch (e) {
          console.warn('Reverse geocoding timeout or error, using coordinate string:', e);
        }

        setCalcOrigin(formattedLocation);
        setIsCurrentLocationUsed(true);
        setIsLocating(false);

        // Update preferences
        handleSavePreferences({
          originAddress: formattedLocation,
          originLat: latitude,
          originLng: longitude,
        });

        // Trigger route calculation immediately
        setIsCalculating(true);
        try {
          const route = await calculateCommuteRoute(
            `${latitude},${longitude}`,
            calcDestination,
            calcMode,
            new Date().toISOString()
          );
          setCalcResult(route);
        } catch (err) {
          console.error('Calculation error after GPS locate:', err);
        } finally {
          setIsCalculating(false);
        }
      },
      (error) => {
        setIsLocating(false);
        console.warn('Geolocation error:', error);
        let msg = 'Unable to acquire GPS location.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = 'GPS access denied by browser permissions. You can type an origin manually or use city presets.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg = 'GPS position unavailable. Check device location services.';
        } else if (error.code === error.TIMEOUT) {
          msg = 'GPS location request timed out. Please try again.';
        }
        setLocationError(msg);
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 5000,
      }
    );
  };

  // Run initial calculation on load
  useEffect(() => {
    handleCalculateCommute();
  }, []);

  // Schedule browser desktop reminders when the user should depart for upcoming events.
  useEffect(() => {
    scheduledDepartureTimers.current.forEach((timer) => clearTimeout(timer));
    scheduledDepartureTimers.current.clear();

    events.forEach((event) => {
      const { mode, route } = getSelectedRoute(event);
      if (!route) return;

      const leaveByMs = new Date(route.leaveByTime).getTime();
      const delayMs = leaveByMs - Date.now();
      const notificationKey = `${event.id}-${route.leaveByTime}`;

      if (delayMs <= 0 || sentDepartureNotifications.current.has(notificationKey)) return;

      const timer = setTimeout(() => {
        const notification = createDepartureNotification(event, mode, route);
        sentDepartureNotifications.current.add(notificationKey);
        publishNotification(notification);
      }, delayMs);

      scheduledDepartureTimers.current.set(notificationKey, timer);
    });

    return () => {
      scheduledDepartureTimers.current.forEach((timer) => clearTimeout(timer));
      scheduledDepartureTimers.current.clear();
    };
  }, [events]);

  // Handlers
  const handleSyncCalendar = async () => {
    setIsSyncing(true);
    try {
      const res = await syncGoogleCalendar();
      setEvents(res.events);
      const freshNotifs = await fetchNotifications();
      setNotifications(freshNotifs);
    } catch (err) {
      console.error('Sync error:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSaveEvent = async (eventData: Partial<CalendarEvent>) => {
    try {
      if (eventData.id) {
        const updated = await updateEvent(eventData.id, eventData);
        setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      } else {
        const created = await createEvent(eventData);
        setEvents((prev) => [created, ...prev]);
        const { mode } = getSelectedRoute(created);
        const notification = createEventAddedNotification(created, mode);
        ensureDesktopNotificationPermission().catch((err) => {
          console.warn('Desktop notification permission skipped:', err);
        });
        publishNotification(notification);
      }
    } catch (err) {
      console.error('Error saving event:', err);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      await deleteEvent(id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      console.error('Error deleting event:', err);
      setEvents((prev) => prev.filter((e) => e.id !== id));
    }
  };

  const handleDuplicateEvent = async (evtToDup: CalendarEvent) => {
    try {
      const nextDayStart = new Date(new Date(evtToDup.startTime).getTime() + 24 * 60 * 60 * 1000).toISOString();
      const nextDayEnd = new Date(new Date(evtToDup.endTime).getTime() + 24 * 60 * 60 * 1000).toISOString();

      const dupData: Partial<CalendarEvent> = {
        title: `${evtToDup.title} (Copy)`,
        location: evtToDup.location,
        parsedDestination: evtToDup.parsedDestination || evtToDup.location,
        startTime: nextDayStart,
        endTime: nextDayEnd,
        category: evtToDup.category,
        selectedMode: evtToDup.selectedMode,
        notes: evtToDup.notes,
      };
      const created = await createEvent(dupData);
      setEvents((prev) => [created, ...prev]);
      const { mode } = getSelectedRoute(created);
      const notification = createEventAddedNotification(created, mode);
      ensureDesktopNotificationPermission().catch((err) => {
        console.warn('Desktop notification permission skipped:', err);
      });
      publishNotification(notification);
    } catch (err) {
      console.error('Error duplicating event:', err);
    }
  };

  const handleModeChange = async (eventId: string, mode: TransportMode) => {
    setEvents((prev) =>
      prev.map((evt) => (evt.id === eventId ? { ...evt, selectedMode: mode } : evt))
    );
    try {
      await updateEvent(eventId, { selectedMode: mode });
    } catch (err) {
      console.error('Error updating selected mode:', err);
    }
  };

  const handleSavePreferences = async (updatedPrefs: Partial<UserPreferences>) => {
    try {
      const saved = await updatePreferences(updatedPrefs);
      setPreferences(saved);
      if (saved.originAddress) setCalcOrigin(saved.originAddress);
      const reloadedEvents = await fetchEvents();
      setEvents(reloadedEvents);
    } catch (err) {
      console.error('Error saving preferences:', err);
    }
  };

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    if (id === 'all') {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } else {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    }
  };

  const handleTriggerTestAlert = async () => {
    try {
      const notif = await triggerTestNotification();
      publishNotification(notif);
    } catch (err) {
      console.error('Test notification error:', err);
    }
  };

  // Find next priority event
  const nextEvent = events[0];
  const nextMode: TransportMode = nextEvent?.selectedMode || 'transit';
  const nextRoute = nextEvent?.routeOptions?.[nextMode];
  const nextLocationText = `${preferences.originAddress} ${nextEvent?.location || ''} ${nextEvent?.parsedDestination || ''}`;
  const transitServiceLabel = /london|greater london|uk|canary wharf|shard|st pancras|king'?s cross|westminster|heathrow/i.test(nextLocationText)
    ? 'TfL Public Transport'
    : activeRegion === 'sf'
    ? 'Bay Area Transit'
    : 'Public Transport';

  const calcMinsToLeave = (leaveByIso?: string) => {
    if (!leaveByIso) return 0;
    const diff = new Date(leaveByIso).getTime() - Date.now();
    return Math.max(0, Math.round(diff / (1000 * 60)));
  };

  const nextMinsToLeave = nextRoute ? calcMinsToLeave(nextRoute.leaveByTime) : 18;
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-[#0F172A] text-slate-100 font-sans selection:bg-cyan-500 selection:text-slate-900 flex flex-col">
      {/* App Header */}
      <Header
        notifications={notifications}
        unreadCount={unreadCount}
        onOpenNotifications={() => setIsNotificationOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenSchema={() => setIsSchemaOpen(true)}
        onOpenAddEvent={() => {
          setEventToEdit(null);
          setIsEventModalOpen(true);
        }}
        onSyncCalendar={handleSyncCalendar}
        isSyncing={isSyncing}
        nextLeaveSummary={
          nextEvent && nextRoute
            ? {
                title: nextEvent.title,
                mode: nextMode,
                leaveByTime: nextRoute.leaveByTime,
                duration: nextRoute.durationMinutes,
              }
            : undefined
        }
      />

      {/* Main Dashboard Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        
        {/* 1. MAIN COMMUTE CALCULATOR BAR (Required Feature) */}
        <section className="bg-slate-800/50 border border-slate-700/60 rounded-3xl p-6 sm:p-8 shadow-2xl backdrop-blur-md relative overflow-visible">
          <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
            <Calculator className="w-48 h-48 text-cyan-400" />
          </div>

          <div className="relative z-10 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-700/50 pb-4">
              <div>
                <span className="inline-flex items-center px-3 py-1 bg-cyan-500/10 text-cyan-400 text-xs font-bold uppercase tracking-widest rounded-full border border-cyan-500/20 mb-1">
                  <Zap className="w-3.5 h-3.5 mr-1" /> Global Commute Calculator
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  Instant Travel Time & Leave-By Route Calculator
                </h2>
              </div>

              {/* Quick Region Selector Pills */}
              <div className="flex items-center space-x-1.5 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-700/80 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSwitchRegion('london')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 ${
                    activeRegion === 'london'
                      ? 'bg-cyan-500 text-slate-900 shadow-md shadow-cyan-500/20'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span>🇬🇧 London, UK</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchRegion('sf')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 ${
                    activeRegion === 'sf'
                      ? 'bg-cyan-500 text-slate-900 shadow-md shadow-cyan-500/20'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span>🇺🇸 San Francisco</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchRegion('paris')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 ${
                    activeRegion === 'paris'
                      ? 'bg-cyan-500 text-slate-900 shadow-md shadow-cyan-500/20'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span>🇫🇷 Paris</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchRegion('tokyo')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 ${
                    activeRegion === 'tokyo'
                      ? 'bg-cyan-500 text-slate-900 shadow-md shadow-cyan-500/20'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span>🇯🇵 Tokyo</span>
                </button>
              </div>
            </div>

            {/* Geolocation Alert or GPS Active Banner */}
            {locationError && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3.5 flex items-start space-x-3 text-xs text-amber-300">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="font-semibold">{locationError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setLocationError(null)}
                  className="text-amber-400 hover:text-white font-bold text-xs"
                >
                  Dismiss
                </button>
              </div>
            )}

            {isCurrentLocationUsed && gpsCoords && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-3 flex items-center justify-between text-xs text-emerald-300">
                <div className="flex items-center space-x-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                  </span>
                  <span className="font-bold">Live GPS Location Active:</span>
                  <span className="font-mono text-[11px] text-slate-300">
                    {gpsCoords.lat.toFixed(5)}, {gpsCoords.lng.toFixed(5)}
                    {gpsCoords.accuracy ? ` (±${Math.round(gpsCoords.accuracy)}m)` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLocateCurrentPosition}
                  disabled={isLocating}
                  className="text-emerald-400 hover:text-white font-bold flex items-center space-x-1 underline decoration-dotted"
                >
                  <RefreshCw className={`w-3 h-3 ${isLocating ? 'animate-spin' : ''}`} />
                  <span>Re-sync GPS</span>
                </button>
              </div>
            )}

            {/* Input Form Controls */}
            <form onSubmit={handleCalculateCommute} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Departure Origin Input with GPS Locate Me Feature */}
                <div className="space-y-1.5 relative z-30">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center">
                      <Navigation className="w-3.5 h-3.5 text-cyan-400 mr-1.5" /> Departure Origin
                    </label>
                    <button
                      type="button"
                      onClick={handleLocateCurrentPosition}
                      disabled={isLocating}
                      className="text-xs font-bold text-cyan-400 hover:text-cyan-300 flex items-center space-x-1 bg-cyan-500/10 hover:bg-cyan-500/20 px-2.5 py-0.5 rounded-lg border border-cyan-500/30 transition active:scale-95 disabled:opacity-50"
                    >
                      {isLocating ? (
                        <>
                          <RefreshCw className="w-3 h-3 animate-spin text-cyan-400" />
                          <span>Locating...</span>
                        </>
                      ) : (
                        <>
                          <Locate className="w-3 h-3 text-cyan-400" />
                          <span>Locate Me (GPS)</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="relative flex items-center">
                    <LocationAutocompleteInput
                      value={calcOrigin}
                      required
                      onChange={(val) => {
                        setCalcOrigin(val);
                        setIsCurrentLocationUsed(false);
                      }}
                      onSelectSuggestion={(sug) => {
                        setCalcOrigin(sug.address);
                        setIsCurrentLocationUsed(false);
                        setGpsCoords(null);
                      }}
                      placeholder="Type origin, postcode (e.g. SW1A 1AA, 90210), or click GPS..."
                      inputClassName="py-2.5 text-sm rounded-2xl pr-20"
                    />
                    <button
                      type="button"
                      onClick={handleLocateCurrentPosition}
                      disabled={isLocating}
                      title="Acquire current position using device GPS"
                      className="absolute right-2 top-1.5 bg-slate-800 hover:bg-cyan-500 hover:text-slate-900 text-cyan-400 px-2.5 py-1 rounded-xl text-xs font-bold transition flex items-center space-x-1 border border-slate-700 z-10"
                    >
                      <Crosshair className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">GPS</span>
                    </button>
                  </div>
                </div>

                {/* 2. Destination Input Field */}
                <div className="space-y-1.5 relative z-30">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center">
                    <MapPin className="w-3.5 h-3.5 text-cyan-400 mr-1.5" /> Destination Address / Postcode
                  </label>
                  <LocationAutocompleteInput
                    value={calcDestination}
                    required
                    onChange={setCalcDestination}
                    onSelectSuggestion={(sug) => setCalcDestination(sug.address)}
                    placeholder="Enter postcode (e.g. EC1A 1BB), landmark, or full address..."
                    inputClassName="py-2.5 text-sm rounded-2xl"
                  />
                </div>
              </div>

              {/* Row 2: Transport Mode & Calculate Action */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                {/* Commute Mode Selector */}
                <div className="md:col-span-8 space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center">
                    <Sliders className="w-3.5 h-3.5 text-cyan-400 mr-1.5" /> Transport Mode
                  </label>
                  <div className="grid grid-cols-4 gap-2 bg-slate-900/80 p-1.5 rounded-2xl border border-slate-700">
                    <button
                      type="button"
                      onClick={() => setCalcMode('transit')}
                      className={`py-2 px-2 rounded-xl text-xs font-bold flex flex-col sm:flex-row items-center justify-center space-x-1 transition ${
                        calcMode === 'transit'
                          ? 'bg-cyan-500 text-slate-900 shadow-lg shadow-cyan-500/20'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <Bus className="w-4 h-4 mb-0.5 sm:mb-0" />
                      <span>Transit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCalcMode('driving')}
                      className={`py-2 px-2 rounded-xl text-xs font-bold flex flex-col sm:flex-row items-center justify-center space-x-1 transition ${
                        calcMode === 'driving'
                          ? 'bg-cyan-500 text-slate-900 shadow-lg shadow-cyan-500/20'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <Car className="w-4 h-4 mb-0.5 sm:mb-0" />
                      <span>Drive</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCalcMode('bicycling')}
                      className={`py-2 px-2 rounded-xl text-xs font-bold flex flex-col sm:flex-row items-center justify-center space-x-1 transition ${
                        calcMode === 'bicycling'
                          ? 'bg-cyan-500 text-slate-900 shadow-lg shadow-cyan-500/20'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <Bike className="w-4 h-4 mb-0.5 sm:mb-0" />
                      <span>Bike</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCalcMode('walking')}
                      className={`py-2 px-2 rounded-xl text-xs font-bold flex flex-col sm:flex-row items-center justify-center space-x-1 transition ${
                        calcMode === 'walking'
                          ? 'bg-cyan-500 text-slate-900 shadow-lg shadow-cyan-500/20'
                          : 'text-slate-400 hover:text-white hover:bg-slate-800'
                      }`}
                    >
                      <Footprints className="w-4 h-4 mb-0.5 sm:mb-0" />
                      <span>Walk</span>
                    </button>
                  </div>
                </div>

                {/* Calculate Button */}
                <div className="md:col-span-4">
                  <button
                    type="submit"
                    disabled={isCalculating || !calcDestination.trim()}
                    className="w-full bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-700 text-slate-900 font-extrabold py-3 px-4 rounded-2xl transition flex items-center justify-center space-x-2 shadow-lg shadow-cyan-500/25 active:scale-95"
                  >
                    {isCalculating ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Computing...</span>
                      </>
                    ) : (
                      <>
                        <Calculator className="w-4 h-4" />
                        <span>Calculate Travel Time</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* Calculated Results Banner */}
            {calcResult && (
              <div className="bg-slate-900/90 border border-cyan-500/30 rounded-2xl p-5 mt-4 space-y-3 animate-in fade-in duration-300">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2">
                    <span className="p-2 bg-cyan-500/20 text-cyan-400 rounded-xl">
                      <CheckCircle2 className="w-5 h-5" />
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-white uppercase tracking-wider">
                        Route Calculation Complete
                      </h4>
                      <p className="text-xs text-slate-400">
                        {calcOrigin} <ArrowRight className="w-3 h-3 inline mx-1 text-cyan-400" /> {calcDestination}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2 text-xs font-mono">
                    <span className="bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 px-3 py-1 rounded-full font-bold">
                      Leave By: {new Date(calcResult.leaveByTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span className="bg-slate-800 text-slate-300 px-3 py-1 rounded-full">
                      ETA: {new Date(calcResult.etaTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {calcResult.googleMapsUrl && (
                      <a
                        href={calcResult.googleMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="bg-cyan-500 text-slate-900 hover:bg-cyan-400 px-3 py-1 rounded-full font-bold flex items-center gap-1 transition"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Google Maps
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
                  <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/80">
                    <p className="text-[10px] text-slate-400 uppercase font-bold mb-0.5">Travel Duration</p>
                    <p className="text-lg font-black text-cyan-400">{calcResult.durationMinutes} mins</p>
                  </div>

                  <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/80">
                    <p className="text-[10px] text-slate-400 uppercase font-bold mb-0.5">Distance</p>
                    <p className="text-lg font-black text-white">{calcResult.distanceKm} km</p>
                  </div>

                  <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/80">
                    <p className="text-[10px] text-slate-400 uppercase font-bold mb-0.5 flex items-center">
                      <Leaf className="w-3 h-3 text-emerald-400 mr-1" /> CO₂ Footprint
                    </p>
                    <p className="text-lg font-black text-emerald-400">{calcResult.co2Kg} kg</p>
                  </div>

                  <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/80">
                    <p className="text-[10px] text-slate-400 uppercase font-bold mb-0.5 flex items-center">
                      <DollarSign className="w-3 h-3 text-amber-400 mr-1" /> Cost Estimate
                    </p>
                    <p className="text-lg font-black text-amber-300">{calcResult.costEstimate}</p>
                  </div>
                </div>

                {calcResult.steps.some((step) => step.lineName || step.departureTime || step.arrivalTime) && (
                  <div className="border-t border-slate-800 pt-3 space-y-2">
                    <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
                      Live transit service details
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {calcResult.steps
                        .filter((step) => step.lineName || step.departureTime || step.arrivalTime)
                        .map((step, idx) => (
                          <div
                            key={`${step.lineName || step.instruction}-${idx}`}
                            className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-black text-cyan-300 text-sm">
                                {step.vehicleType === 'bus' ? 'Bus' : step.vehicleType === 'subway' ? 'Tube' : 'Transit'} {step.lineName || ''}
                              </span>
                              <span className="text-slate-400 font-mono">{step.duration}</span>
                            </div>
                            <p className="text-slate-200 mt-1 leading-relaxed">{step.instruction}</p>
                            <div className="grid grid-cols-2 gap-2 mt-2 text-[11px] text-slate-400">
                              <span>
                                From: <strong className="text-slate-200">{step.departureStop || 'Nearest stop'}</strong>
                              </span>
                              <span>
                                Depart: <strong className="text-slate-200">{step.departureTime || '--'}</strong>
                              </span>
                              <span>
                                To: <strong className="text-slate-200">{step.arrivalStop || 'Destination stop'}</strong>
                              </span>
                              <span>
                                Arrive: <strong className="text-slate-200">{step.arrivalTime || '--'}</strong>
                              </span>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 2. TOP HERO SECTION: Next Priority Event Spotlight & Quick Mode Comparison */}
        {nextEvent && nextRoute && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Col (5 cols): Next Priority Event Spotlight Card */}
            <div className="lg:col-span-5 bg-slate-800/40 rounded-3xl p-6 sm:p-8 border border-slate-700/50 flex flex-col justify-between relative overflow-hidden shadow-2xl backdrop-blur-sm">
              <div className="absolute top-0 right-0 p-6 opacity-10 pointer-events-none">
                <Navigation className="w-36 h-36 text-cyan-400" />
              </div>

              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="inline-block px-3 py-1 bg-cyan-500/10 text-cyan-400 text-xs font-bold uppercase tracking-widest rounded-full border border-cyan-500/20">
                    NEXT PRIORITY EVENT
                  </span>
                  <span className="text-xs font-mono text-slate-400 bg-slate-800/80 px-2.5 py-1 rounded-full border border-slate-700">
                    {new Date(nextEvent.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>

                <div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
                    {nextEvent.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 flex items-center gap-1.5 mt-1 font-medium">
                    <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>{nextEvent.parsedDestination || nextEvent.location}</span>
                  </p>
                </div>

                {/* Leave-By Spotlight Big Badge */}
                <div className="bg-slate-900/80 rounded-2xl p-5 border border-cyan-500/30 shadow-inner flex items-center justify-between">
                  <div>
                    <div className="text-5xl font-black text-cyan-400 tracking-tight">
                      {nextMinsToLeave}
                      <span className="text-xl font-normal text-slate-400 ml-1.5">min</span>
                    </div>
                    <p className="text-xs text-slate-300 font-bold uppercase tracking-wider mt-1">
                      Until Leave-By Deadline ({new Date(nextRoute.leaveByTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                    </p>
                  </div>
                  <button
                    onClick={() => setAiAdviceEvent(nextEvent)}
                    className="p-3 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 rounded-xl border border-cyan-500/40 transition flex flex-col items-center justify-center shrink-0"
                    title="Get Gemini AI Advice"
                  >
                    <Sparkles className="w-5 h-5 mb-1 text-cyan-400" />
                    <span className="text-[10px] font-bold">AI Advice</span>
                  </button>
                </div>

                {/* Key Metrics Trio */}
                <div className="grid grid-cols-3 gap-3 pt-2">
                  <div className="p-3 bg-slate-800/80 rounded-xl border border-slate-700/80">
                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-0.5">Event Start</p>
                    <p className="text-base font-bold text-white font-mono">
                      {new Date(nextEvent.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-800/80 rounded-xl border border-slate-700/80">
                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-0.5">Travel Duration</p>
                    <p className="text-base font-bold text-emerald-400 font-mono">
                      {nextRoute.durationMinutes}m
                    </p>
                  </div>
                  <div className="p-3 bg-slate-800/80 rounded-xl border border-slate-700/80">
                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-0.5">Safety Buffer</p>
                    <p className="text-base font-bold text-cyan-300 font-mono">
                      +{nextRoute.bufferMinutes}m
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Col (7 cols): Optimal vs Alternative Mode Cards */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 h-full">
                {/* Card 1: Optimal Transit Mode */}
                <div className="bg-cyan-500 text-slate-900 rounded-3xl p-6 flex flex-col justify-between shadow-xl shadow-cyan-500/10">
                  <div className="flex justify-between items-start">
                    <div className="p-2.5 bg-slate-900/15 rounded-xl">
                      <Bus className="w-6 h-6 text-slate-900" />
                    </div>
                    <span className="text-[11px] font-black uppercase bg-slate-900/15 text-slate-900 px-2.5 py-1 rounded-full">
                      Optimal Choice
                    </span>
                  </div>
                  <div className="mt-6">
                    <p className="text-xs font-bold uppercase tracking-widest mb-1 opacity-80">
                      Transit Mode
                    </p>
                    <h3 className="text-2xl font-bold mb-3 capitalize italic">
                      {nextMode === 'transit' ? transitServiceLabel : `${nextMode} Mode`}
                    </h3>
                    <div className="flex items-end gap-2">
                      <span className="text-4xl font-black">{nextRoute.durationMinutes}</span>
                      <span className="text-lg font-bold mb-1">mins ({nextRoute.distanceKm} km)</span>
                    </div>
                  </div>
                </div>

                {/* Card 2: Driving Alternative Mode */}
                {nextEvent.routeOptions?.driving && (
                  <div
                    onClick={() => handleModeChange(nextEvent.id, 'driving')}
                    className="bg-slate-800/40 border border-slate-700/50 rounded-3xl p-6 flex flex-col justify-between hover:bg-slate-800/60 transition cursor-pointer"
                  >
                    <div className="flex justify-between items-start">
                      <div className="p-2.5 bg-slate-700/50 rounded-xl text-slate-400">
                        <Car className="w-6 h-6" />
                      </div>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-tight px-2 py-1 rounded-full ${
                          nextEvent.routeOptions.driving.trafficDelayMinutes > 5
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {nextEvent.routeOptions.driving.trafficDelayMinutes > 0
                          ? `+${nextEvent.routeOptions.driving.trafficDelayMinutes}m Traffic`
                          : 'Clear Road'}
                      </span>
                    </div>
                    <div className="mt-6">
                      <p className="text-xs font-bold uppercase tracking-widest mb-1 text-slate-500">
                        Driving Mode
                      </p>
                      <h3 className="text-2xl font-bold mb-3 italic text-slate-200">Personal Vehicle</h3>
                      <div className="flex items-end gap-2">
                        <span className="text-4xl font-black text-slate-300">
                          {nextEvent.routeOptions.driving.durationMinutes}
                        </span>
                        <span className="text-lg font-bold text-slate-500 mb-1">mins</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Actions Row */}
              <div className="bg-slate-800/30 border border-slate-700/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-400 font-medium">
                  Departure Origin: <strong className="text-slate-200 font-mono">{preferences.originAddress}</strong>
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setModeCompareEvent(nextEvent)}
                    className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-semibold transition flex items-center space-x-1"
                  >
                    <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Mode Trade-offs</span>
                  </button>
                  <button
                    onClick={() => setMapVisualizerEvent(nextEvent)}
                    className="px-3.5 py-1.5 bg-cyan-600/30 hover:bg-cyan-600/50 text-cyan-200 border border-cyan-500/40 rounded-xl font-semibold transition flex items-center space-x-1"
                  >
                    <Navigation className="w-3.5 h-3.5 text-cyan-300" />
                    <span>View Map Corridor</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 3. CALENDAR EVENTS & DAILY TRAJECTORY SECTION */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white uppercase tracking-[0.2em]">
                Daily Trajectory & Scheduled Events
              </h2>
              <p className="text-xs text-slate-400">
                Live leave-by calculations updated continuously with Google Maps Directions & Traffic data
              </p>
            </div>
            <button
              onClick={() => {
                setEventToEdit(null);
                setIsEventModalOpen(true);
              }}
              className="px-3.5 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-900 font-bold rounded-xl text-xs flex items-center space-x-1 shadow-md shadow-cyan-500/20 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add Event</span>
            </button>
          </div>

          {/* Event List Component */}
          <EventList
            events={events}
            preferences={preferences}
            onSelectEvent={(evt) => setModeCompareEvent(evt)}
            onOpenModeCompare={(evt) => setModeCompareEvent(evt)}
            onOpenMap={(evt) => setMapVisualizerEvent(evt)}
            onOpenAIAdvice={(evt) => setAiAdviceEvent(evt)}
            onEditEvent={(evt) => {
              setEventToEdit(evt);
              setIsEventModalOpen(true);
            }}
            onDeleteEvent={handleDeleteEvent}
            onDuplicateEvent={handleDuplicateEvent}
            onModeChange={handleModeChange}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onAddEventClick={() => {
              setEventToEdit(null);
              setIsEventModalOpen(true);
            }}
          />
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-900/60 py-6 mt-12 text-center text-xs text-slate-500 space-y-1">
        <p className="font-semibold text-slate-400">Smart Commute Assistant • Geometric Balance Engine</p>
        <p>Google OAuth Sync • Maps Directions API • Web Push Engine • Gemini 3.6 Flash Intelligence</p>
      </footer>

      {/* OVERLAY MODALS & DRAWERS */}
      {isNotificationOpen && (
        <NotificationCenter
          notifications={notifications}
          onClose={() => setIsNotificationOpen(false)}
          onMarkRead={handleMarkRead}
          onTriggerTestAlert={handleTriggerTestAlert}
        />
      )}

      {isSettingsOpen && (
        <SettingsModal
          preferences={preferences}
          onClose={() => setIsSettingsOpen(false)}
          onSave={handleSavePreferences}
        />
      )}

      {isSchemaOpen && <DatabaseSchemaModal onClose={() => setIsSchemaOpen(false)} />}

      {isEventModalOpen && (
        <EventModal
          eventToEdit={eventToEdit}
          onClose={() => {
            setIsEventModalOpen(false);
            setEventToEdit(null);
          }}
          onSave={handleSaveEvent}
        />
      )}

      {modeCompareEvent && (
        <ModeComparison
          event={modeCompareEvent}
          onClose={() => setModeCompareEvent(null)}
          onSelectMode={(mode) => {
            handleModeChange(modeCompareEvent.id, mode);
            setModeCompareEvent(null);
          }}
        />
      )}

      {mapVisualizerEvent && (
        <RouteMapVisualizer
          event={mapVisualizerEvent}
          originAddress={preferences.originAddress}
          onClose={() => setMapVisualizerEvent(null)}
        />
      )}

      {aiAdviceEvent && (
        <AICommuteAdvisor event={aiAdviceEvent} onClose={() => setAiAdviceEvent(null)} />
      )}

      {notificationToasts.length > 0 && (
        <div className="fixed top-5 right-5 z-[70] w-[min(92vw,380px)] space-y-3 pointer-events-none">
          {notificationToasts.map((toast) => (
            <div
              key={toast.toastId}
              className={`pointer-events-auto rounded-2xl border p-4 shadow-2xl backdrop-blur-md animate-in slide-in-from-right-5 fade-in duration-300 ${
                toast.type === 'leave_now'
                  ? 'bg-red-950/95 border-red-400/60 text-red-50'
                  : 'bg-slate-900/95 border-cyan-400/50 text-slate-100'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`mt-0.5 rounded-xl p-2 ${
                    toast.type === 'leave_now'
                      ? 'bg-red-500/20 text-red-300'
                      : 'bg-cyan-500/20 text-cyan-300'
                  }`}
                >
                  {toast.type === 'leave_now' ? <AlertTriangle className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold leading-tight">{toast.eventTitle}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-200">{toast.message}</p>
                  <p className="mt-2 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    {new Date(toast.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotificationToasts((prev) => prev.filter((item) => item.toastId !== toast.toastId))}
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
                  title="Dismiss notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
