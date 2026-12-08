import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { Station, RouteData, BlackSpotAlert } from '../types/transit';
import { AlertTriangle, Eye, EyeOff, Layers } from 'lucide-react';

interface BatnaMapProps {
  stations: Station[];
  routes: RouteData[];
  blackSpot: BlackSpotAlert;
  allBlackSpots: BlackSpotAlert[];
  selectedStation: Station | null;
  onSelectStation: (station: Station | null) => void;
  onSelectBlackSpot?: (spot: BlackSpotAlert) => void;
  mapTheme: 'dark' | 'light';
  visibleRoutes: string[];
  showBlackSpotsLayer?: boolean;
  onToggleBlackSpotsLayer?: () => void;
}

export const BatnaMap: React.FC<BatnaMapProps> = ({
  stations,
  routes,
  blackSpot,
  allBlackSpots,
  selectedStation,
  onSelectStation,
  onSelectBlackSpot,
  mapTheme,
  visibleRoutes,
  showBlackSpotsLayer = true,
  onToggleBlackSpotsLayer,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const stationMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const blackSpotMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const routePolylinesRef = useRef<Map<string, L.Polyline>>(new Map());
  const blackSpotCirclesRef = useRef<Map<string, L.Circle>>(new Map());

  // Initialize Clean, Stable Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [35.5558, 6.1743], // Batna Center exact coordinates
        zoom: 13,                   // Zoom level: 13
        zoomControl: false,
        attributionControl: false,
      });

      L.control.zoom({ position: 'topleft' }).addTo(map);

      L.control
        .attribution({ position: 'bottomleft', prefix: false })
        .addAttribution(
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors | منصة مساراتك باتنة'
        )
        .addTo(map);

      // Reliable OpenStreetMap tiles layer
      const osmTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        subdomains: 'abc',
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);

      tileLayerRef.current = osmTileLayer;
      mapInstanceRef.current = map;

      // Force recalculate dimensions on mount
      map.invalidateSize();
      const t1 = setTimeout(() => map.invalidateSize(), 50);
      const t2 = setTimeout(() => map.invalidateSize(), 150);
      const t3 = setTimeout(() => map.invalidateSize(), 300);
      const t4 = setTimeout(() => map.invalidateSize(), 600);

      const handleResize = () => {
        map.invalidateSize();
      };
      window.addEventListener('resize', handleResize);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        clearTimeout(t4);
        window.removeEventListener('resize', handleResize);
      };
    }
  }, []);

  // Ensure OpenStreetMap tiles are used reliably
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const tileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

    const newTileLayer = L.tileLayer(tileUrl, {
      maxZoom: 19,
      subdomains: 'abc',
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    tileLayerRef.current = newTileLayer;
    map.invalidateSize();
  }, [mapTheme]);

  // Render Clean Transit Route Lines
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Clear old polylines
    routePolylinesRef.current.forEach((polyline) => map.removeLayer(polyline));
    routePolylinesRef.current.clear();

    routes.forEach((route) => {
      if (!visibleRoutes.includes(route.id)) return;

      const isInterventionLine = route.id === 'route-relief-09';

      const polyline = L.polyline(route.waypoints, {
        color: route.color,
        weight: isInterventionLine ? 5 : 4,
        opacity: isInterventionLine ? 0.9 : 0.7,
        dashArray: isInterventionLine ? '6, 6' : undefined,
      }).addTo(map);

      polyline.bindTooltip(
        `<div class="text-xs font-bold font-['Cairo'] text-right" dir="rtl">
          ${route.nameAr}
        </div>`,
        { sticky: true, className: 'leaflet-custom-tooltip' }
      );

      routePolylinesRef.current.set(route.id, polyline);
    });
  }, [routes, visibleRoutes]);

  // Render Distinct Clickable Red Pulsing Markers & Popups for Black Spots in Batna
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // Clear old markers & circles cleanly
    const uniqueMarkers = new Set(blackSpotMarkersRef.current.values());
    uniqueMarkers.forEach((marker) => map.removeLayer(marker));
    blackSpotMarkersRef.current.clear();

    const uniqueCircles = new Set(blackSpotCirclesRef.current.values());
    uniqueCircles.forEach((circle) => map.removeLayer(circle));
    blackSpotCirclesRef.current.clear();

    // If layer toggle is turned off, do not render markers
    if (!showBlackSpotsLayer) {
      return;
    }

    allBlackSpots.forEach((spot) => {
      const isPrimary = spot.id === blackSpot.id;
      const currentRate = isPrimary ? blackSpot.congestionRate : spot.congestionRate;
      const isMitigated = isPrimary ? blackSpot.isMitigated : spot.isMitigated;

      // Draw coverage zone circle around critical black spots
      const circleRadius = isPrimary ? (isMitigated ? 120 : 340) : 220;
      const circle = L.circle(spot.coords, {
        color: isMitigated ? '#10B981' : '#ef4444',
        fillColor: isMitigated ? '#10B981' : '#ef4444',
        fillOpacity: isMitigated ? 0.1 : 0.22,
        radius: circleRadius,
        weight: isPrimary ? 2 : 1.5,
        dashArray: isMitigated ? undefined : '5, 5',
      }).addTo(map);

      blackSpotCirclesRef.current.set(spot.id, circle);
      blackSpotCirclesRef.current.set(spot.stationId, circle);

      // Distinct Red Pulsing Icon
      const markerHtml = `
        <div class="relative flex items-center justify-center cursor-pointer group">
          ${
            !isMitigated
              ? `
              <div class="absolute -inset-4 rounded-full bg-red-600/35 radar-ping-1 pointer-events-none"></div>
              <div class="absolute -inset-2 rounded-full bg-red-500/40 radar-ping-2 pointer-events-none"></div>
            `
              : ''
          }

          <div class="relative flex items-center justify-center w-10 h-10 rounded-2xl border-2 border-white text-white shadow-xl transition-transform hover:scale-115 ${
            isMitigated
              ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 shadow-emerald-600/60 ring-2 ring-emerald-400/50'
              : 'bg-gradient-to-tr from-red-600 via-red-500 to-orange-500 shadow-red-600/80 ring-2 ring-red-400/60'
          }">
            ${
              isMitigated
                ? `<svg class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7" />
                   </svg>`
                : `<svg class="w-5 h-5 drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                   </svg>`
            }
          </div>

          <!-- Top Pill Label -->
          <div class="absolute -top-7 left-1/2 -translate-x-1/2 ${
            isMitigated
              ? 'bg-emerald-950/95 text-emerald-200 border-emerald-500/80'
              : 'bg-red-950/95 text-red-100 border-red-500/90 shadow-md shadow-red-950/80'
          } border px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wide shadow-lg flex items-center gap-1.5 whitespace-nowrap pointer-events-none transition-all">
            <span class="w-2 h-2 rounded-full ${
              isMitigated ? 'bg-emerald-400' : 'bg-red-400 animate-ping'
            }"></span>
            <span>${
              isMitigated
                ? `تم التدخل: ${spot.stationNameAr.replace('محطة ', '')}`
                : `نقطة سوداء: ${spot.stationNameAr.replace('محطة ', '')} (${currentRate}%)`
            }</span>
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        html: markerHtml,
        className: 'black-spot-icon',
        iconSize: [40, 40],
        iconAnchor: [20, 20],
        popupAnchor: [0, -22],
      });

      const marker = L.marker(spot.coords, {
        icon: customIcon,
        zIndexOffset: isPrimary ? 1500 : 1200,
      }).addTo(map);

      // Detailed Interactive Popup Card on Click & Hover
      const popupHtml = `
        <div class="p-4 w-72 sm:w-80 text-right font-['Cairo',sans-serif] text-slate-100 select-none" dir="rtl">
          <!-- Header: Status indicator & Timestamp -->
          <div class="flex items-center justify-between border-b border-slate-800 pb-2 mb-2.5">
            <div class="flex items-center gap-1.5">
              <span class="w-2.5 h-2.5 rounded-full ${
                isMitigated ? 'bg-emerald-400' : 'bg-red-500 animate-ping'
              }"></span>
              <span class="text-[10px] font-black tracking-wider px-2 py-0.5 rounded-md ${
                isMitigated
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-red-500/20 text-red-300 border border-red-500/40'
              }">
                ${isMitigated ? 'تم التدخل بنجاح' : 'نقطة سوداء نشطة (Black Spot)'}
              </span>
            </div>
            <span class="text-[10px] text-slate-400 font-mono">${spot.detectedTimeAr || 'الآن'}</span>
          </div>

          <!-- Location Name (اسم المنطقة) -->
          <div class="flex items-start gap-2.5 mb-3">
            <div class="p-1.5 rounded-xl ${
              isMitigated ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
            } shrink-0 mt-0.5">
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <div>
              <h4 class="text-sm font-black text-white leading-tight">
                ${spot.stationNameAr}
              </h4>
              <div class="text-[11px] text-slate-400 font-sans mt-0.5">
                ${spot.stationNameFr}
              </div>
            </div>
          </div>

          <!-- Congestion Level (مستوى الازدحام) & Real-time Delay (تأخير الحافلات) -->
          <div class="grid grid-cols-2 gap-2 mb-3">
            <div class="p-2.5 rounded-xl ${
              isMitigated
                ? 'bg-emerald-950/40 border border-emerald-800/40'
                : 'bg-red-950/60 border border-red-800/60'
            }">
              <div class="text-[10px] text-slate-400 font-semibold mb-0.5">مستوى الازدحام:</div>
              <div class="text-xs font-black font-mono ${
                isMitigated ? 'text-emerald-400' : 'text-red-400'
              }">
                ${
                  isMitigated
                    ? 'طبيعي (22%)'
                    : spot.congestionLevelLabelAr ||
                      `${currentRate > 75 ? 'حرج' : 'عالي'} (${currentRate}%)`
                }
              </div>
            </div>

            <div class="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
              <div class="text-[10px] text-slate-400 font-semibold mb-0.5">تأخير الحافلات:</div>
              <div class="text-xs font-black font-mono ${
                isMitigated ? 'text-emerald-400' : 'text-amber-400'
              }">
                ${isMitigated ? '+2 دقيقة' : `+${spot.estimatedDelayMinutes} دقيقة`}
              </div>
            </div>
          </div>

          <!-- Real-time IoT Status (حالة أجهزة الاستشعار) -->
          <div class="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-1.5 text-[10px] mb-3">
            <div class="flex items-center justify-between">
              <span class="text-slate-400 flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                عداد الركاب (IoT APC):
              </span>
              <span class="font-mono text-emerald-400 font-bold">~${
                isMitigated ? 24 : spot.waitingPassengers
              } مسافر</span>
            </div>

            <div class="flex items-center justify-between">
              <span class="text-slate-400 flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                كاميرات الكثافة (CCTV):
              </span>
              <span class="font-mono text-slate-300 font-semibold">1080p متصل</span>
            </div>

            <div class="flex items-center justify-between text-slate-400">
              <span>شبكة LoRaWAN الذكية:</span>
              <span class="font-mono text-slate-300">
                ${spot.iotStatus?.loraSignal || 94}% إشارة (${spot.iotStatus?.latencyMs || 28}ms)
              </span>
            </div>
          </div>

          <!-- Root cause / Quick note -->
          <p class="text-[10px] text-slate-300 leading-relaxed mb-3 pr-1 border-r-2 ${
            isMitigated ? 'border-emerald-500' : 'border-red-500'
          }">
            ${isMitigated ? spot.alertSubtitleAr : spot.rootCauseAr}
          </p>

          <!-- Action Prompt / Button -->
          <div class="text-[10px] text-center font-bold ${
            isMitigated
              ? 'text-emerald-300 bg-emerald-950/40 border border-emerald-800/40'
              : 'text-amber-300 bg-amber-950/40 border border-amber-800/40'
          } py-1.5 px-2 rounded-xl">
            ${
              isMitigated
                ? '✅ تم تفريغ الاكتظاظ واستقرار تدفق الحافلات'
                : '⚡ انقر للتحديد والاطلاع على التوصية الذكية'
            }
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml, {
        maxWidth: 340,
        className: 'black-spot-popup',
        autoPan: true,
      });

      // Hover opens popup
      marker.on('mouseover', () => {
        marker.openPopup();
      });

      // Click opens popup and selects as primary alert
      marker.on('click', () => {
        if (onSelectBlackSpot) {
          onSelectBlackSpot(spot);
        }
        const correspondingStation = stations.find((s) => s.id === spot.stationId);
        if (correspondingStation) onSelectStation(correspondingStation);
      });

      blackSpotMarkersRef.current.set(spot.id, marker);
      blackSpotMarkersRef.current.set(spot.stationId, marker);
    });
  }, [allBlackSpots, blackSpot, stations, onSelectStation, onSelectBlackSpot, showBlackSpotsLayer]);

  // Render Clean Static Station Markers with Live Congestion Stats
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    stationMarkersRef.current.forEach((marker) => map.removeLayer(marker));
    stationMarkersRef.current.clear();

    stations.forEach((station) => {
      // If black spots layer is visible and this station is an active black spot, don't duplicate
      const isBlackSpot =
        station.isBlackSpot || allBlackSpots.some((b) => b.stationId === station.id && !b.isMitigated);
      if (showBlackSpotsLayer && isBlackSpot) return;

      const isSelected = selectedStation?.id === station.id;

      const stationHtml = `
        <div class="relative flex items-center justify-center cursor-pointer group">
          <div class="relative flex items-center justify-center w-8 h-8 rounded-full border-2 transition-all shadow-md ${
            isSelected
              ? 'bg-emerald-500 border-white text-white scale-110 shadow-emerald-500/50'
              : 'bg-slate-900 border-emerald-400 text-emerald-300 hover:border-white'
          }">
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
          </div>
          <div class="absolute top-9 left-1/2 -translate-x-1/2 bg-slate-950/90 text-white text-[11px] font-semibold px-2 py-0.5 rounded-lg shadow whitespace-nowrap border border-slate-700 pointer-events-none">
            ${station.nameAr.replace('محطة ', '')}
            <span class="mr-1 text-[10px] font-mono font-bold ${
              station.congestionRate > 60
                ? 'text-red-400'
                : station.congestionRate > 30
                ? 'text-amber-400'
                : 'text-emerald-400'
            }">(${station.waitingPassengers} راكب | ${station.congestionRate}%)</span>
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        html: stationHtml,
        className: 'station-div-icon',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      const marker = L.marker(station.coords, { icon: customIcon }).addTo(map);
      marker.on('click', () => {
        onSelectStation(station);
      });
      stationMarkersRef.current.set(station.id, marker);
    });
  }, [stations, allBlackSpots, selectedStation, onSelectStation, showBlackSpotsLayer]);

  // Smoothly fly and focus map on the selected station coordinates
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedStation) return;

    // Center and zoom into the focused station coordinates
    map.flyTo(selectedStation.coords, 15.5, {
      animate: true,
      duration: 1.2,
    });

    // Automatically trigger popup display for the focused station or black spot
    const timer = setTimeout(() => {
      const spotMarker =
        blackSpotMarkersRef.current.get(selectedStation.id) ||
        blackSpotMarkersRef.current.get(`bs-${selectedStation.id}`);
      if (spotMarker) {
        spotMarker.openPopup();
      } else {
        const stMarker = stationMarkersRef.current.get(selectedStation.id);
        if (stMarker) {
          stMarker.openPopup?.();
        }
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [selectedStation]);

  return (
    <div
      className="relative w-full overflow-hidden"
      style={{ height: 'calc(100vh - 120px)', minHeight: '100%', width: '100%' }}
    >
      <div
        ref={mapContainerRef}
        id="batna-leaflet-map"
        style={{ height: '100%', minHeight: 'calc(100vh - 120px)', width: '100%' }}
        className="w-full z-0"
      />

      {/* Quick Floating Layer Toggle directly on Map Canvas for convenient presentations */}
      {onToggleBlackSpotsLayer && (
        <div className="absolute top-4 left-16 z-20 font-['Cairo',sans-serif]" dir="rtl">
          <button
            onClick={onToggleBlackSpotsLayer}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl border text-xs font-black shadow-xl backdrop-blur-md transition-all cursor-pointer ${
              showBlackSpotsLayer
                ? 'bg-slate-900/90 border-red-500/80 text-red-200 hover:bg-slate-800 ring-1 ring-red-500/30'
                : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
            title="إظهار / إخفاء طبقة النقاط السوداء على خريطة باتنة"
          >
            {showBlackSpotsLayer ? (
              <>
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
                </span>
                <Eye className="w-4 h-4 text-red-400" />
                <span>طبقة النقاط السوداء (مفعّلة)</span>
              </>
            ) : (
              <>
                <EyeOff className="w-4 h-4 text-slate-400" />
                <span>طبقة النقاط السوداء (مخفية)</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};

export { MapContent } from './MapContent';

