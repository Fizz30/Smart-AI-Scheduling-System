import { CalendarEvent, CommuteNotification, RouteOption, TransportMode } from '../types';

const APP_NOTIFICATION_TITLE = 'Smart Commute Assistant';

export function formatMinutesUntil(targetIso: string): string {
  const diffMs = new Date(targetIso).getTime() - Date.now();
  const totalMinutes = Math.max(0, Math.round(diffMs / 60000));

  if (totalMinutes < 1) return 'less than 1 minute';
  if (totalMinutes < 60) return `${totalMinutes} minute${totalMinutes === 1 ? '' : 's'}`;

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (minutes === 0) return `${hours} hour${hours === 1 ? '' : 's'}`;

  return `${hours} hour${hours === 1 ? '' : 's'} ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

export function getSelectedRoute(event: CalendarEvent): { mode: TransportMode; route?: RouteOption } {
  const mode = event.selectedMode || event.recommendedMode || 'transit';
  return { mode, route: event.routeOptions?.[mode] };
}

export async function ensureDesktopNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;

  const permission = await Notification.requestPermission();
  return permission === 'granted';
}

export function sendDesktopNotification(body: string): void {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  new Notification(APP_NOTIFICATION_TITLE, {
    body,
    tag: `smart-commute-${Date.now()}`,
  });
}

export function createEventAddedNotification(event: CalendarEvent, mode: TransportMode): CommuteNotification {
  return {
    id: `notif-added-${event.id}-${Date.now()}`,
    eventId: event.id,
    eventTitle: event.title,
    type: 'heads_up',
    message: `Your next schedule is in ${formatMinutesUntil(event.startTime)}: "${event.title}".`,
    timestamp: new Date().toISOString(),
    read: false,
    mode,
    leaveByTime: event.routeOptions?.[mode]?.leaveByTime || event.startTime,
  };
}

export function createDepartureNotification(
  event: CalendarEvent,
  mode: TransportMode,
  route: RouteOption
): CommuteNotification {
  const leaveTime = new Date(route.leaveByTime).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return {
    id: `notif-depart-${event.id}-${Date.now()}`,
    eventId: event.id,
    eventTitle: event.title,
    type: 'leave_now',
    message: `Time to depart. Leave by ${leaveTime} via ${mode} for "${event.title}".`,
    timestamp: new Date().toISOString(),
    read: false,
    mode,
    leaveByTime: route.leaveByTime,
    deltaMinutes: route.trafficDelayMinutes,
  };
}
