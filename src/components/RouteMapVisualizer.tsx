import React, { useState } from 'react';
import {
  X,
  MapPin,
  Navigation,
  Car,
  Bus,
  Bike,
  Footprints,
  Layers,
  ZoomIn,
  ZoomOut,
  Compass,
} from 'lucide-react';
import { CalendarEvent, TransportMode } from '../types';

interface RouteMapVisualizerProps {
  event: CalendarEvent;
  originAddress: string;
  onClose: () => void;
}

export const RouteMapVisualizer: React.FC<RouteMapVisualizerProps> = ({ event, originAddress, onClose }) => {
  const [activeMode, setActiveMode] = useState<TransportMode>(event.selectedMode || 'transit');
  const [showTrafficLayer, setShowTrafficLayer] = useState<boolean>(true);

  const route = event.routeOptions?.[activeMode];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 shrink-0">
          <div>
            <div className="flex items-center space-x-2">
              <Navigation className="w-5 h-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-white">Route Map Visualizer</h2>
            </div>
            <p className="text-xs text-slate-400">
              {event.title} • {event.parsedDestination || event.location}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode & Layer Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-800/80 p-2 rounded-xl border border-slate-700/80 shrink-0">
          <div className="flex items-center space-x-1">
            {(['driving', 'transit', 'bicycling', 'walking'] as TransportMode[]).map((mode) => (
              <button
                key={mode}
                onClick={() => setActiveMode(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize flex items-center space-x-1.5 transition ${
                  activeMode === mode
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700'
                }`}
              >
                {mode === 'driving' && <Car className="w-3.5 h-3.5" />}
                {mode === 'transit' && <Bus className="w-3.5 h-3.5" />}
                {mode === 'bicycling' && <Bike className="w-3.5 h-3.5" />}
                {mode === 'walking' && <Footprints className="w-3.5 h-3.5" />}
                <span>{mode}</span>
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowTrafficLayer(!showTrafficLayer)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center space-x-1.5 border transition ${
              showTrafficLayer
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-slate-700 text-slate-400 border-slate-600'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Traffic Overlay {showTrafficLayer ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        {/* Canvas / SVG Map Area */}
        <div className="relative bg-slate-950 border border-slate-800 rounded-xl h-80 sm:h-96 w-full overflow-hidden flex items-center justify-center shadow-inner group">
          {/* Stylized Dark Grid Map Canvas */}
          <svg className="absolute inset-0 w-full h-full text-slate-800/40" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <pattern id="gridPattern" width="30" height="30" patternUnits="userSpaceOnUse">
                <path d="M 30 0 L 0 0 0 30" fill="none" stroke="currentColor" strokeWidth="0.5" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#gridPattern)" />

            {/* Stylized Roads / Highways */}
            <path d="M 50 180 Q 200 120 400 220 T 750 150" fill="none" stroke="#334155" strokeWidth="12" />
            <path d="M 120 300 Q 300 200 550 280 T 800 80" fill="none" stroke="#1e293b" strokeWidth="8" />

            {/* Active Route Path */}
            {activeMode === 'driving' && (
              <>
                <path
                  d="M 100 250 C 220 180, 380 300, 680 140"
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                {showTrafficLayer && (
                  /* Red Traffic Delay Highlight Segment */
                  <path
                    d="M 320 220 C 380 300, 480 230, 520 200"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="8"
                    strokeDasharray="6,4"
                    className="animate-pulse"
                  />
                )}
              </>
            )}

            {activeMode === 'transit' && (
              <path
                d="M 100 250 L 250 250 L 450 180 L 680 140"
                fill="none"
                stroke="#a855f7"
                strokeWidth="5"
                strokeDasharray="10,6"
                strokeLinecap="round"
              />
            )}

            {activeMode === 'bicycling' && (
              <path
                d="M 100 250 Q 200 280 400 220 T 680 140"
                fill="none"
                stroke="#10b981"
                strokeWidth="5"
                strokeLinecap="round"
              />
            )}

            {activeMode === 'walking' && (
              <path
                d="M 100 250 L 300 210 L 500 190 L 680 140"
                fill="none"
                stroke="#64748b"
                strokeWidth="4"
                strokeDasharray="4,4"
              />
            )}

            {/* Waypoint Markers */}
            {/* Origin Pin */}
            <g transform="translate(100, 250)">
              <circle r="14" fill="#3b82f6" fillOpacity="0.2" className="animate-ping" />
              <circle r="8" fill="#3b82f6" stroke="#ffffff" strokeWidth="2" />
              <text x="14" y="4" fill="#93c5fd" fontSize="11" fontWeight="bold">
                Origin ({originAddress.split(',')[0]})
              </text>
            </g>

            {/* Intermediate Stop for Transit */}
            {activeMode === 'transit' && (
              <g transform="translate(350, 215)">
                <circle r="6" fill="#a855f7" stroke="#ffffff" strokeWidth="1.5" />
                <text x="10" y="-8" fill="#e9d5ff" fontSize="10">
                  {route?.steps?.find((s) => s.lineName)?.lineName || 'Transit Interchange'}
                </text>
              </g>
            )}

            {/* Traffic Hazard Marker */}
            {showTrafficLayer && route && route.trafficDelayMinutes > 0 && (
              <g transform="translate(420, 210)">
                <rect x="-12" y="-12" width="24" height="24" rx="6" fill="#ef4444" fillOpacity="0.9" />
                <text x="-4" y="4" fill="#ffffff" fontSize="12" fontWeight="bold">
                  !
                </text>
                <text x="-35" y="26" fill="#fca5a5" fontSize="10" fontWeight="bold">
                  +{route.trafficDelayMinutes}m Congestion
                </text>
              </g>
            )}

            {/* Destination Pin */}
            <g transform="translate(680, 140)">
              <circle r="18" fill="#ec4899" fillOpacity="0.2" className="animate-ping" />
              <circle r="10" fill="#ec4899" stroke="#ffffff" strokeWidth="2.5" />
              <text x="-40" y="-18" fill="#fbcfe8" fontSize="12" fontWeight="extrabold">
                📍 {event.parsedDestination || event.title}
              </text>
            </g>
          </svg>

          {/* Map Overlay Controls */}
          <div className="absolute top-3 left-3 bg-slate-900/90 border border-slate-800 rounded-lg p-2 text-xs text-slate-300 space-y-1 shadow-lg">
            <div className="flex items-center space-x-1 font-bold text-white">
              <Compass className="w-3.5 h-3.5 text-indigo-400" />
              <span>Active Commute Route Corridor</span>
            </div>
            {route && (
              <p className="text-[11px] text-slate-400">
                Duration: <strong className="text-slate-100">{route.durationMinutes} min</strong> • Distance:{' '}
                <strong className="text-slate-100">{route.distanceKm} km</strong>
              </p>
            )}
          </div>
        </div>

        {/* Turn-by-Turn Steps List */}
        {route && (
          <div className="bg-slate-800/80 rounded-xl p-4 border border-slate-700/80 space-y-2 overflow-y-auto max-h-36 shrink-0">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              {activeMode.toUpperCase()} Navigation Itinerary:
            </h4>
            <div className="space-y-1.5 text-xs text-slate-200">
              {route.steps.map((st, i) => (
                <div key={i} className="flex items-start space-x-2">
                  <span className="bg-slate-700 text-indigo-300 font-mono text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 mt-0.5">
                    Step {i + 1}
                  </span>
                  <div>
                    <p className="font-medium">{st.instruction}</p>
                    <span className="text-[11px] text-slate-400">
                      {st.distance} ({st.duration})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
