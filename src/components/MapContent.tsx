import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Station, RouteData, BlackSpotAlert, Bus } from '../types/transit';
import {
  filterActiveBlackSpots,
  isRouteOrLineActive,
  isValidBatnaCoord,
} from '../utils/blackSpotProximity';
import { interpolateAlongPolyline } from '../utils/fleetSimulation';
import {
  Bus as BusIcon,
  FastForward,
  Clock,
} from 'lucide-react';

export interface MapContentProps {
  stations: Station[];
  routes: RouteData[];
  blackSpot: BlackSpotAlert;
  allBlackSpots: BlackSpotAlert[];
  buses?: Bus[];
  selectedStation: Station | null;
  selectedBus?: Bus | null;
  onSelectStation: (station: Station | null) => void;
  onSelectBus?: (bus: Bus | null) => void;
  onSelectBlackSpot?: (spot: BlackSpotAlert) => void;
  mapTheme?: 'dark' | 'light';
  visibleRoutes?: string[];
  showBlackSpotsLayer?: boolean;
  showStationsLayer?: boolean;
  showBusesLayer?: boolean;
  onToggleBlackSpotsLayer?: () => void;
  onOpenReliefModal?: () => void;
  // Interactive Dispatch & GPS Tracking Intervention Workflow
  isInterventionDispatched?: boolean;
  interventionRequest?: { spot: BlackSpotAlert; nonce: number } | null;
  onInterventionArrived?: (spot: BlackSpotAlert) => void;
  onInterventionProgress?: (status: 'idle' | 'en_route' | 'arrived', remainingSec: number) => void;
  focusSpotTrigger?: { spotId: string; coords: [number, number]; nonce: number } | null;
  focusBusTrigger?: { busId: string; coords: [number, number]; nonce: number } | null;
}

// Format seconds into MM:SS format
function formatMmSs(totalSec: number): string {
  if (totalSec <= 0) return '00:00';
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// Realistic direct Batna corridors from Kechida Depot [35.5740, 6.1570] to each Black Spot
function getReliefWaypointsForSpot(spot: BlackSpotAlert): [number, number][] {
  const depot: [number, number] = [35.5740, 6.1570];
  const corridors: Record<string, [number, number][]> = {
    'bs-01-od-gare-arar': [depot, [35.5752, 6.168], spot.coords],
    'bs-02-od-hamla03-pole': [
      depot,
      [35.5625, 6.1475],
      [35.5495, 6.1355],
      [35.5385, 6.112],
      spot.coords,
    ],
    'bs-03-od-1650-aadl': [
      depot,
      [35.5625, 6.1475],
      [35.5495, 6.1355],
      [35.5385, 6.119],
      spot.coords,
    ],
    'bs-04-trf-rondpoint-1020': [
      depot,
      [35.5655, 6.1505],
      [35.5542, 6.1469],
      [35.545, 6.1375],
      spot.coords,
    ],
    'bs-05-trf-soldat-inconnu': [
      depot,
      [35.5675, 6.1635],
      [35.5615, 6.1695],
      spot.coords,
    ],
    'bs-06-trf-sonatrach': [depot, [35.5732, 6.1608], spot.coords],
    'bs-07-trf-hotel-brahimi': [depot, [35.567, 6.1525], [35.5605, 6.1495], spot.coords],
    'bs-08-obs-abdessamad-nezzar': [
      depot,
      [35.5675, 6.1635],
      [35.5595, 6.1695],
      spot.coords,
    ],
    'bs-09-obs-marche-kechida': [depot, [35.5655, 6.1568], [35.5595, 6.1566], spot.coords],
    'bs-10-obs-kaouda-nasr': [depot, [35.5665, 6.1575], [35.5595, 6.158], spot.coords],
  };

  if (corridors[spot.id]) {
    return corridors[spot.id];
  }

  return [
    depot,
    [(depot[0] + spot.coords[0]) / 2, (depot[1] + spot.coords[1]) / 2],
    spot.coords,
  ];
}

export const MapContent: React.FC<MapContentProps> = ({
  stations,
  routes,
  blackSpot,
  allBlackSpots,
  buses = [],
  selectedStation,
  selectedBus = null,
  onSelectStation,
  onSelectBus,
  onSelectBlackSpot,
  mapTheme = 'dark',
  visibleRoutes = ['route-03-outbound', 'route-03-return', 'route-04-outbound', 'route-04-return', 'route-08-outbound', 'route-08-return', 'route-09-outbound', 'route-09-return', 'route-relief-09'],
  showBlackSpotsLayer = true,
  showStationsLayer = true,
  showBusesLayer = true,
  onToggleBlackSpotsLayer,
  onOpenReliefModal,
  isInterventionDispatched = false,
  interventionRequest = null,
  onInterventionArrived,
  onInterventionProgress,
  focusSpotTrigger = null,
  focusBusTrigger = null,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const blackSpotMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const blackSpotCirclesRef = useRef<Map<string, L.Circle>>(new Map());
  const stationMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const busMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const busMetaSignatureRef = useRef<Map<string, string>>(new Map());
  const latestBusesMapRef = useRef<Map<string, Bus>>(new Map());
  const routePolylinesRef = useRef<Map<string, L.Polyline>>(new Map());

  // Stable references for smooth GPS-simulated relief bus animation
  const TOTAL_DURATION_SEC = 10; // Smooth 10-second live dispatch transit
  const interventionStartTimeRef = useRef<number | null>(null);
  const interventionCompletedRef = useRef<boolean>(false);
  const lastInterventionNonceRef = useRef<number | null>(null);
  const activeTargetSpotRef = useRef<BlackSpotAlert | null>(null);
  const interventionMarkerRef = useRef<L.Marker | null>(null);
  const interventionPolylineRef = useRef<L.Polyline | null>(null);
  const interventionIntervalRef = useRef<number | null>(null);
  const interventionTimersRef = useRef<number[]>([]);
  const fastForwardTriggerRef = useRef<(() => void) | null>(null);

  // Keep latest callbacks and props in refs so effect does not re-trigger or cancel on prop changes
  const onInterventionArrivedRef = useRef(onInterventionArrived);
  onInterventionArrivedRef.current = onInterventionArrived;
  const onInterventionProgressRef = useRef(onInterventionProgress);
  onInterventionProgressRef.current = onInterventionProgress;
  const onSelectBlackSpotRef = useRef(onSelectBlackSpot);
  onSelectBlackSpotRef.current = onSelectBlackSpot;
  const onSelectStationRef = useRef(onSelectStation);
  onSelectStationRef.current = onSelectStation;
  const onSelectBusRef = useRef(onSelectBus);
  onSelectBusRef.current = onSelectBus;
  const blackSpotRef = useRef(blackSpot);
  blackSpotRef.current = blackSpot;

  const [interventionStatus, setInterventionStatus] = useState<'idle' | 'en_route' | 'arrived'>('idle');
  const [interventionRemainingSec, setInterventionRemainingSec] = useState<number>(TOTAL_DURATION_SEC);
  const [interventionLiveSpeed, setInterventionLiveSpeed] = useState<number>(38);

  useEffect(() => {
    onInterventionProgressRef.current?.(interventionStatus, interventionRemainingSec);
  }, [interventionStatus, interventionRemainingSec]);

  // Cursor-following tooltip state & refs for route hover
  const routeTooltipRef = useRef<HTMLDivElement>(null);
  const lastHoverPointRef = useRef<{ x: number; y: number } | null>(null);
  const activeHoveredRouteIdRef = useRef<string | null>(null);
  const [hoveredRouteInfo, setHoveredRouteInfo] = useState<{
    code: string;
    nameAr: string;
    color: string;
  } | null>(null);

  const updateRouteTooltipPosition = useCallback((point: { x: number; y: number }) => {
    const el = routeTooltipRef.current;
    const container = mapContainerRef.current;
    if (!el) return;

    const containerWidth = container?.clientWidth || window.innerWidth;
    const tooltipWidth = el.offsetWidth || 220;
    const halfW = tooltipWidth / 2;
    const margin = 10;
    const clampedX = Math.max(halfW + margin, Math.min(containerWidth - halfW - margin, point.x));

    // Position 12px directly above the cursor (or 14px below if near top edge)
    const placeBelow = point.y < 48;
    const targetY = placeBelow ? point.y + 14 : point.y - 12;
    const verticalTranslate = placeBelow ? '0%' : '-100%';

    el.style.transform = `translate3d(${Math.round(clampedX)}px, ${Math.round(targetY)}px, 0) translate(-50%, ${verticalTranslate})`;
  }, []);

  useLayoutEffect(() => {
    if (hoveredRouteInfo && lastHoverPointRef.current) {
      updateRouteTooltipPosition(lastHoverPointRef.current);
    }
  }, [hoveredRouteInfo, updateRouteTooltipPosition]);

  // 1. Initialize Map View correctly for Batna
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [35.5558, 6.1743], // Batna Center coordinates
        zoom: 13,
        zoomControl: false,
        attributionControl: true, // Standard OpenStreetMap attribution enabled
      });

      // Explicit default view for Batna city
      map.setView([35.5558, 6.1743], 13);

      L.control.zoom({ position: 'topright' }).addTo(map);

      // Standard OpenStreetMap TileLayer with attribution enabled
      const osmTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        subdomains: 'abc',
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors | منصة مساراتك باتنة',
      }).addTo(map);

      tileLayerRef.current = osmTileLayer;
      mapInstanceRef.current = map;

      // Invalidate size immediately and repeatedly to ensure tiles load without black areas
      map.invalidateSize();
      requestAnimationFrame(() => map.invalidateSize());
      const t1 = setTimeout(() => map.invalidateSize(), 50);
      const t2 = setTimeout(() => map.invalidateSize(), 150);
      const t3 = setTimeout(() => map.invalidateSize(), 300);
      const t4 = setTimeout(() => map.invalidateSize(), 600);
      const t5 = setTimeout(() => map.invalidateSize(), 1000);

      const handleResize = () => {
        map.invalidateSize();
      };
      window.addEventListener('resize', handleResize);

      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          map.invalidateSize();
        });
        resizeObserver.observe(mapContainerRef.current);
      }

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
        clearTimeout(t4);
        clearTimeout(t5);
        window.removeEventListener('resize', handleResize);
        resizeObserver?.disconnect();
        map.remove();
        mapInstanceRef.current = null;
      };
    }
  }, []);

  // Render Transit Route Lines (Canvas remains clean without regular buses)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    routePolylinesRef.current.forEach((polyline) => map.removeLayer(polyline));
    routePolylinesRef.current.clear();
    activeHoveredRouteIdRef.current = null;
    setHoveredRouteInfo(null);

    const clearHoveredRoute = () => {
      activeHoveredRouteIdRef.current = null;
      lastHoverPointRef.current = null;
      setHoveredRouteInfo(null);
    };

    routes.forEach((route) => {
      // Exclude removed lines (01/07) and relief route (animated dynamically during intervention)
      if (!isRouteOrLineActive(route.id)) return;
      if (route.id === 'route-relief-09') return;
      if (!visibleRoutes.includes(route.id)) return;

      const isReturnRoute =
        route.id === 'route-03-return' ||
        route.id === 'route-04-return' ||
        route.id === 'route-08-return' ||
        route.id === 'route-09-return';
      const polyline = L.polyline(route.waypoints, {
        color: route.color,
        weight: 4,
        opacity: isReturnRoute ? 0.78 : 0.75,
        dashArray: isReturnRoute ? '8, 6' : undefined,
      }).addTo(map);

      polyline.on('mouseover', (e: L.LeafletMouseEvent) => {
        activeHoveredRouteIdRef.current = route.id;
        const point = { x: e.containerPoint.x, y: e.containerPoint.y };
        lastHoverPointRef.current = point;
        updateRouteTooltipPosition(point);
        setHoveredRouteInfo({
          code: route.code,
          nameAr: route.nameAr,
          color: route.color,
        });
      });

      polyline.on('mousemove', (e: L.LeafletMouseEvent) => {
        const point = { x: e.containerPoint.x, y: e.containerPoint.y };
        lastHoverPointRef.current = point;
        if (activeHoveredRouteIdRef.current !== route.id) {
          activeHoveredRouteIdRef.current = route.id;
          setHoveredRouteInfo({
            code: route.code,
            nameAr: route.nameAr,
            color: route.color,
          });
        }
        updateRouteTooltipPosition(point);
      });

      polyline.on('mouseout', () => {
        if (activeHoveredRouteIdRef.current === route.id) {
          clearHoveredRoute();
        }
      });

      routePolylinesRef.current.set(route.id, polyline);
    });

    map.on('dragstart zoomstart movestart mouseout', clearHoveredRoute);

    return () => {
      map.off('dragstart zoomstart movestart mouseout', clearHoveredRoute);
    };
  }, [routes, visibleRoutes, updateRouteTooltipPosition]);

  // Render Red (Black Spot) & Green (Mitigated) Station Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const uniqueMarkers = new Set(blackSpotMarkersRef.current.values());
    uniqueMarkers.forEach((marker) => map.removeLayer(marker));
    blackSpotMarkersRef.current.clear();

    const uniqueCircles = new Set(blackSpotCirclesRef.current.values());
    uniqueCircles.forEach((circle) => map.removeLayer(circle));
    blackSpotCirclesRef.current.clear();

    if (!showBlackSpotsLayer) {
      return;
    }

    const activeSpot = blackSpotRef.current;
    const deduplicatedSpots = filterActiveBlackSpots(allBlackSpots);

    // Helper: check if a black spot belongs to at least one currently visible bus line
    const isSpotVisibleForRoutes = (spot: BlackSpotAlert): boolean => {
      if (spot.id === activeSpot.id && isInterventionDispatched) {
        return true;
      }
      if (spot.busLines && spot.busLines.length > 0) {
        return spot.busLines.some(
          (ln) =>
            visibleRoutes.includes(`route-${ln}`) ||
            visibleRoutes.includes(`route-${ln}-outbound`) ||
            visibleRoutes.includes(`route-${ln}-return`)
        );
      }
      const matchedStation = stations.find(
        (s) => s.id === spot.stationId || s.id === spot.id
      );
      if (matchedStation) {
        const stationLines = matchedStation.routes.filter(
          (r) => r !== 'route-relief-09' && isRouteOrLineActive(r)
        );
        if (stationLines.length > 0) {
          return stationLines.some((r) => visibleRoutes.includes(r));
        }
      }
      return true;
    };

    deduplicatedSpots.forEach((spot) => {
      if (!isSpotVisibleForRoutes(spot)) {
        return;
      }

      const isPrimary = spot.id === activeSpot.id || spot.id === 'bs-08-obs-abdessamad-nezzar';
      const isSelectedSpot = spot.id === activeSpot.id;
      const currentRate = isSelectedSpot ? activeSpot.congestionRate : spot.congestionRate;
      const isMitigated = isSelectedSpot ? activeSpot.isMitigated : spot.isMitigated;

      const circleRadius = isPrimary || isSelectedSpot ? (isMitigated ? 120 : 340) : 220;
      const circle = L.circle(spot.coords, {
        color: isMitigated ? '#10B981' : '#ef4444',
        fillColor: isMitigated ? '#10B981' : '#ef4444',
        fillOpacity: isMitigated ? 0.14 : 0.24,
        radius: circleRadius,
        weight: isPrimary || isSelectedSpot ? 2 : 1.5,
        dashArray: isMitigated ? undefined : '5, 5',
      }).addTo(map);

      blackSpotCirclesRef.current.set(spot.id, circle);
      blackSpotCirclesRef.current.set(spot.stationId, circle);

      const markerHtml = `
        <div class="relative flex items-center justify-center cursor-pointer group">
          ${
            !isMitigated
              ? `
              <div class="absolute -inset-4 rounded-full bg-red-600/40 radar-ping-1 pointer-events-none"></div>
              <div class="absolute -inset-2 rounded-full bg-red-500/50 radar-ping-2 pointer-events-none"></div>
            `
              : `
              <div class="absolute -inset-3 rounded-full bg-emerald-500/25 pointer-events-none animate-pulse"></div>
            `
          }

          <div class="relative flex items-center justify-center w-10 h-10 rounded-2xl border-2 border-white text-white shadow-2xl transition-transform hover:scale-115 ${
            isMitigated
              ? 'bg-gradient-to-tr from-emerald-600 to-teal-500 shadow-emerald-600/60 ring-2 ring-emerald-400/50'
              : 'bg-gradient-to-tr from-red-600 via-red-500 to-orange-500 shadow-red-600/90 ring-2 ring-red-400/70'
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

          <!-- Top Black Spot Badge (Glowing) -->
          <div class="absolute -top-9 left-1/2 -translate-x-1/2 ${
            isMitigated
              ? 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 text-white border-emerald-200/90 shadow-[0_0_20px_rgba(16,185,129,0.75)] ring-2 ring-emerald-300/70'
              : 'bg-gradient-to-r from-red-950/95 via-rose-950/95 to-slate-950/95 text-rose-200 border-red-500/90 shadow-[0_0_18px_rgba(239,68,68,0.7)] ring-2 ring-red-500/60 animate-pulse'
          } border px-3 py-1 rounded-full text-[11px] font-black tracking-wide flex items-center gap-1.5 whitespace-nowrap pointer-events-none transition-all shadow-xl">
            ${
              isMitigated
                ? `<span class="inline-flex items-center justify-center w-4 h-4 rounded-full bg-white text-emerald-600 shrink-0 shadow-sm">
                    <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                  <span>تم معالجة النقطة السوداء</span>`
                : `<span class="w-2 h-2 rounded-full bg-red-400 animate-ping"></span>
                  <span>🔴 نقطة سوداء: ${spot.stationNameAr.split('/')[0].trim()} (${currentRate}%)</span>`
            }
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
        zIndexOffset: isPrimary ? 1600 : isSelectedSpot ? 1500 : 1300,
      }).addTo(map);

      const officialCodeMap: Record<string, string> = {
        '03': '053003',
        '04': '053004',
        '08': '053008',
        '09': '053009',
      };

      const lineBadgesHtml =
        spot.busLines && spot.busLines.length > 0
          ? spot.busLines
              .filter((ln) => isRouteOrLineActive(ln))
              .map((ln) => {
                const styleClass =
                  ln === '03'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : ln === '04'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                    : ln === '08'
                    ? 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/40'
                    : 'bg-pink-500/20 text-pink-300 border border-pink-500/40';
                const officialSuffix = officialCodeMap[ln] ? ` (${officialCodeMap[ln]})` : '';
                return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${styleClass}">الخط ${ln}${officialSuffix}</span>`;
              })
              .join('')
          : '';

      const directionBadgeHtml = spot.directionAr
        ? `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800/90 text-slate-300 border border-slate-700">${spot.directionAr}</span>`
        : '';

      const densityStatusAr = isMitigated
        ? 'طبيعي'
        : currentRate >= 85
        ? 'كثافة حرجة'
        : 'كثافة مرتفعة';

      const statusColorClass = isMitigated ? 'text-emerald-400' : 'text-red-400';

      const classificationReasonAr = spot.congestionTypeAr || 'ضغط المفترقات ومحاور الدوران وحركة المركبات';
      const delayMinutes = isMitigated ? 2 : spot.estimatedDelayMinutes;

      const popupHtml = `
        <div class="p-3 w-64 text-right font-['Cairo',sans-serif] text-slate-100" dir="rtl">
          <h4 class="font-bold text-sm text-white leading-snug">${spot.stationNameAr}</h4>
          <p class="text-xs text-slate-400 mt-1">${spot.stationNameFr || 'ولاية باتنة'}</p>
          ${
            lineBadgesHtml || directionBadgeHtml
              ? `<div class="mt-1.5 flex flex-wrap items-center gap-1">
                  ${lineBadgesHtml}
                  ${directionBadgeHtml}
                </div>`
              : ''
          }
          <div class="mt-1.5 text-[11px] font-bold text-amber-300">
            التصنيف: ${classificationReasonAr}
          </div>
          <div class="mt-1 text-xs ${statusColorClass} font-bold">
            الحالة: ${
              isMitigated
                ? `تم معالجة النقطة السوداء (${currentRate}% كثافة)`
                : `${densityStatusAr} · ${currentRate}% اكتظاظ · تأخير +${delayMinutes}د`
            }
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml, {
        maxWidth: 280,
        className: 'leaflet-custom-popup',
      });

      marker.on('click', () => {
        onSelectBlackSpotRef.current?.(spot);
      });

      blackSpotMarkersRef.current.set(spot.id, marker);
      blackSpotMarkersRef.current.set(spot.stationId, marker);
    });
  }, [allBlackSpots, showBlackSpotsLayer, visibleRoutes, isInterventionDispatched, stations]);

  // Update active Black Spot circle highlight without tearing down markers or closing open popups
  useEffect(() => {
    allBlackSpots.forEach((spot) => {
      const circle = blackSpotCirclesRef.current.get(spot.id);
      const marker = blackSpotMarkersRef.current.get(spot.id);
      const isSelectedSpot = spot.id === blackSpot.id;
      const isPrimary = isSelectedSpot || spot.id === 'bs-08-obs-abdessamad-nezzar';
      const isMitigated = isSelectedSpot ? blackSpot.isMitigated : spot.isMitigated;

      if (circle) {
        circle.setRadius(isPrimary || isSelectedSpot ? (isMitigated ? 120 : 340) : 220);
        circle.setStyle({ weight: isPrimary || isSelectedSpot ? 2 : 1.5 });
      }
      if (marker) {
        marker.setZIndexOffset(isSelectedSpot ? 1600 : isPrimary ? 1500 : 1300);
      }
    });
  }, [blackSpot.id, blackSpot.isMitigated, allBlackSpots]);

  // Render Ordinary Stations (Filtered by showStationsLayer & visibleRoutes)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    stationMarkersRef.current.forEach((marker) => map.removeLayer(marker));
    stationMarkersRef.current.clear();

    if (!showStationsLayer) {
      return;
    }

    const activeBlackSpotIds = new Set(
      allBlackSpots.map((b) => b.stationId).concat(allBlackSpots.map((b) => b.id))
    );

    stations.forEach((st) => {
      // Hide station marker if all of its active routes are currently unchecked
      const stationActiveRoutes = st.routes.filter(
        (r) => r !== 'route-relief-09' && isRouteOrLineActive(r)
      );
      if (
        stationActiveRoutes.length > 0 &&
        !stationActiveRoutes.some((r) => visibleRoutes.includes(r))
      ) {
        return;
      }

      if (showBlackSpotsLayer && activeBlackSpotIds.has(st.id)) {
        return;
      }

      const isSelected = selectedStation?.id === st.id;
      const isLine03Out = st.routes.includes('route-03-outbound');
      const isLine03Ret = st.routes.includes('route-03-return');
      const isLine04Out = st.routes.includes('route-04-outbound');
      const isLine04Ret = st.routes.includes('route-04-return');
      const isLine08Out = st.routes.includes('route-08-outbound');
      const isLine08Ret = st.routes.includes('route-08-return');
      const isLine09Out = st.routes.includes('route-09-outbound');
      const isLine09Ret = st.routes.includes('route-09-return');
      const isSplitDirectional =
        isLine03Out || isLine03Ret || isLine04Out || isLine04Ret || isLine08Out || isLine08Ret || isLine09Out || isLine09Ret;
      const totalStopsForLine = isLine03Out
        ? 22
        : isLine03Ret
        ? 25
        : isLine04Out
        ? 16
        : isLine04Ret
        ? 18
        : isLine09Out
        ? 20
        : isLine09Ret
        ? 18
        : 10;

      const borderColorClass = isSelected
        ? 'border-cyan-400 bg-cyan-950 text-cyan-300 scale-125 ring-2 ring-cyan-400/50 shadow-cyan-500/50'
        : isLine03Out
        ? 'border-red-500 text-red-400 shadow-md group-hover:border-white group-hover:scale-110'
        : isLine03Ret
        ? 'border-emerald-500 text-emerald-400 shadow-md group-hover:border-white group-hover:scale-110'
        : isLine04Out
        ? 'border-purple-500 text-purple-300 shadow-md group-hover:border-white group-hover:scale-110'
        : isLine04Ret
        ? 'border-sky-400 text-sky-300 shadow-md group-hover:border-white group-hover:scale-110'
        : isLine08Out
        ? 'border-yellow-400 text-yellow-300 shadow-md group-hover:border-white group-hover:scale-110'
        : isLine08Ret
        ? 'border-orange-500 text-orange-400 shadow-md group-hover:border-white group-hover:scale-110'
        : isLine09Out
        ? 'border-pink-500 text-pink-400 shadow-md group-hover:border-white group-hover:scale-110'
        : isLine09Ret
        ? 'border-blue-600 text-blue-400 shadow-md group-hover:border-white group-hover:scale-110'
        : 'border-slate-500 text-slate-300 shadow-md group-hover:border-white group-hover:scale-110';

      const markerHtml = `
        <div class="relative flex items-center justify-center cursor-pointer group">
          <div class="w-7 h-7 rounded-full bg-slate-900 border-2 ${borderColorClass} flex items-center justify-center text-[10px] font-bold shadow-lg transition-transform">
            <span>${st.stopOrder ?? '●'}</span>
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        html: markerHtml,
        className: 'station-icon',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });

      const marker = L.marker(st.coords, {
        icon: customIcon,
        zIndexOffset: isSelected ? 1000 : isSplitDirectional ? 650 : 500,
      }).addTo(map);

      const badgeColorClass = isLine03Out
        ? 'bg-red-500/20 text-red-300 border border-red-500/40'
        : isLine03Ret
        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
        : isLine04Out
        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
        : isLine04Ret
        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
        : isLine08Out
        ? 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/40'
        : isLine08Ret
        ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
        : isLine09Out
        ? 'bg-pink-500/20 text-pink-300 border border-pink-500/40'
        : 'bg-blue-600/20 text-blue-300 border border-blue-600/40';

      const statusTextColorClass = isLine03Out
        ? 'text-red-400'
        : isLine03Ret
        ? 'text-emerald-400'
        : isLine04Out
        ? 'text-purple-400'
        : isLine04Ret
        ? 'text-sky-400'
        : isLine08Out
        ? 'text-yellow-400'
        : isLine08Ret
        ? 'text-orange-400'
        : isLine09Ret
        ? 'text-blue-400'
        : 'text-pink-400';

      const directionBadgeHtml = st.directionAr
        ? `<div class="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${badgeColorClass}">${
            st.lineCode ? `الخط ${st.lineCode} • ` : ''
          }${st.directionAr}${
            st.stopOrder ? ` (محطة ${st.stopOrder}/${totalStopsForLine})` : ''
          }</div>`
        : '';

      marker.bindPopup(`
        <div class="p-3 w-64 text-right font-['Cairo',sans-serif] text-slate-100" dir="rtl">
          <h4 class="font-bold text-sm text-white leading-snug">${
            st.stopOrder ? `${st.stopOrder}. ${st.nameAr}` : st.nameAr
          }</h4>
          <p class="text-xs text-slate-400 mt-1">${st.nameFr || 'ولاية باتنة'}</p>
          ${directionBadgeHtml}
          <div class="mt-2 text-xs ${statusTextColorClass} font-bold">الحالة: نشطة (${st.congestionRate}% كثافة)</div>
        </div>
      `);

      marker.on('click', () => {
        onSelectStationRef.current(st);
      });

      stationMarkersRef.current.set(st.id, marker);
    });
  }, [stations, allBlackSpots, showBlackSpotsLayer, showStationsLayer, visibleRoutes]);

  // Render & smoothly animate live ETUSB buses across Lines 03, 04, 08, 09
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    latestBusesMapRef.current = new Map(buses.map((b) => [b.id, b]));

    const visibleBuses = showBusesLayer
      ? buses.filter(
          (b) =>
            isRouteOrLineActive(b.routeId) &&
            visibleRoutes.includes(b.routeId) &&
            isValidBatnaCoord(b.coords)
        )
      : [];
    const visibleBusIds = new Set(visibleBuses.map((b) => b.id));

    // Remove markers for buses no longer visible
    busMarkersRef.current.forEach((marker, busId) => {
      if (!visibleBusIds.has(busId)) {
        map.removeLayer(marker);
        busMarkersRef.current.delete(busId);
        busMetaSignatureRef.current.delete(busId);
      }
    });

    const buildBusIcon = (bus: Bus, isSelected: boolean) => {
      const hasAlert = Boolean(bus.proximityAlert);
      const busColor = bus.color || '#38BDF8';
      const lineBadge = bus.lineCode || '09';
      const ringClass = isSelected
        ? 'ring-3 ring-cyan-400 scale-115'
        : hasAlert
        ? 'ring-2 ring-amber-400'
        : 'ring-1 ring-white/30';

      const html = `
        <div class="relative flex items-center justify-center cursor-pointer group">
          ${
            hasAlert
              ? '<div class="absolute -inset-2 rounded-full bg-amber-500/35 animate-ping pointer-events-none"></div>'
              : ''
          }
          <div id="live-bus-heading-${bus.id}" class="absolute -top-2.5 left-1/2 w-3.5 h-3.5 text-white drop-shadow pointer-events-none transition-transform duration-300" style="transform: translateX(-50%) rotate(${Math.round(bus.heading)}deg);">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
            </svg>
          </div>
          <div class="relative flex items-center justify-center w-8 h-8 rounded-xl border-2 border-white text-white shadow-lg ${ringClass}" style="background-color: ${busColor};">
            <span class="text-[10px] font-black font-mono leading-none">${lineBadge}</span>
            ${
              hasAlert
                ? '<span class="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-red-600 border border-white flex items-center justify-center text-[8px] font-black">!</span>'
                : ''
            }
          </div>
        </div>
      `;

      return L.divIcon({
        html,
        className: 'live-bus-marker',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -18],
      });
    };

    const buildBusPopupHtml = (bus: Bus) => {
      const statusBadge =
        bus.status === 'delayed'
          ? '<span class="px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[10px] font-bold">تأخر بسبب نقطة سوداء</span>'
          : bus.status === 'crowded'
          ? '<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">مكتظة</span>'
          : '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold">سير منتظم</span>';

      const alertHtml = bus.proximityAlert
        ? `<div class="mt-2 p-2 rounded-lg bg-red-950/60 border border-red-700/50 text-[10px] text-amber-200 leading-relaxed">
            <strong>⚠️ اقتراب من نقطة سوداء:</strong> ${bus.proximityAlert.nameAr} (+${bus.proximityAlert.expectedDelayMinutes} د)
          </div>`
        : '';

      return `
        <div class="p-3 w-64 text-right font-['Cairo',sans-serif] text-slate-100" dir="rtl">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="font-black text-xs text-white font-mono">${bus.code}</span>
            ${statusBadge}
          </div>
          <div class="text-[11px] text-slate-300 font-bold truncate">${bus.routeNameAr}</div>
          <div class="grid grid-cols-2 gap-1.5 mt-2 text-[10px] font-mono">
            <div class="bg-slate-950/80 border border-slate-800 rounded-lg px-2 py-1">
              <span class="text-slate-400">السرعة:</span>
              <strong class="text-cyan-300 mr-1">${bus.speedKmH} كم/س</strong>
            </div>
            <div class="bg-slate-950/80 border border-slate-800 rounded-lg px-2 py-1">
              <span class="text-slate-400">الامتلاء:</span>
              <strong class="text-amber-300 mr-1">${bus.loadPercentage}%</strong>
            </div>
          </div>
          <div class="mt-2 text-[11px] text-slate-300">
            <span class="text-slate-400">المحطة القادمة:</span>
            <strong class="text-emerald-300">${bus.nextStationAr}</strong>
            ${bus.etaNextStationMinutes ? `<span class="font-mono text-amber-300"> (${bus.etaNextStationMinutes} د)</span>` : ''}
          </div>
          ${alertHtml}
        </div>
      `;
    };

    visibleBuses.forEach((bus) => {
      const isSelected = selectedBus?.id === bus.id;
      const sig = `${isSelected ? '1' : '0'}:${bus.proximityAlert ? '1' : '0'}:${bus.status}:${bus.color || ''}`;
      const existingMarker = busMarkersRef.current.get(bus.id);

      if (!existingMarker) {
        const marker = L.marker(bus.coords, {
          icon: buildBusIcon(bus, isSelected),
          zIndexOffset: isSelected ? 1900 : bus.proximityAlert ? 1450 : 1100,
        }).addTo(map);

        marker.bindPopup(buildBusPopupHtml(bus), {
          maxWidth: 280,
          className: 'leaflet-custom-popup',
        });

        marker.on('click', () => {
          const latest = latestBusesMapRef.current.get(bus.id) || bus;
          onSelectBusRef.current?.(latest);
        });

        busMarkersRef.current.set(bus.id, marker);
        busMetaSignatureRef.current.set(bus.id, sig);
      } else {
        existingMarker.setLatLng(bus.coords);
        existingMarker.setZIndexOffset(isSelected ? 1900 : bus.proximityAlert ? 1450 : 1100);

        const headingEl = document.getElementById(`live-bus-heading-${bus.id}`);
        if (headingEl) {
          headingEl.style.transform = `translateX(-50%) rotate(${Math.round(bus.heading)}deg)`;
        }

        if (busMetaSignatureRef.current.get(bus.id) !== sig) {
          existingMarker.setIcon(buildBusIcon(bus, isSelected));
          busMetaSignatureRef.current.set(bus.id, sig);
        }

        existingMarker.getPopup()?.setContent(buildBusPopupHtml(bus));
      }
    });
  }, [buses, showBusesLayer, visibleRoutes, selectedBus]);

  // Handle focus on a specific live bus
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !focusBusTrigger || !isValidBatnaCoord(focusBusTrigger.coords)) return;

    map.invalidateSize({ animate: false });
    const rafId = requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
      map.stop();
      map.flyTo(focusBusTrigger.coords, 15.5, {
        animate: true,
        duration: 0.8,
        easeLinearity: 0.25,
      });
    });

    const timer = setTimeout(() => {
      const marker = busMarkersRef.current.get(focusBusTrigger.busId);
      if (marker && !marker.isPopupOpen()) {
        marker.openPopup();
      }
    }, 650);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, [focusBusTrigger]);

  // 2 & 3. SMOOTH GPS-SIMULATED RELIEF BUS ANIMATION
  // - Spawns support bus marker R-09 when user clicks "تنفيذ التدخل".
  // - Smoothly animates along direct Batna corridors to the selected Black Spot.
  // - Upon arrival: turns the Black Spot into a clear green checkmark badge ("تم معالجة النقطة السوداء")
  //   and cleanly removes the temporary relief bus & path.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const cleanupInterventionLayers = () => {
      if (interventionIntervalRef.current) {
        clearInterval(interventionIntervalRef.current);
        interventionIntervalRef.current = null;
      }
      interventionTimersRef.current.forEach((t) => clearTimeout(t));
      interventionTimersRef.current = [];

      if (interventionMarkerRef.current) {
        map.removeLayer(interventionMarkerRef.current);
        interventionMarkerRef.current = null;
      }
      if (interventionPolylineRef.current) {
        map.removeLayer(interventionPolylineRef.current);
        interventionPolylineRef.current = null;
      }
    };

    // When reset or not dispatched: clean up layers and state
    if (!isInterventionDispatched) {
      cleanupInterventionLayers();
      interventionStartTimeRef.current = null;
      interventionCompletedRef.current = false;
      lastInterventionNonceRef.current = null;
      activeTargetSpotRef.current = null;
      fastForwardTriggerRef.current = null;
      setInterventionStatus('idle');
      setInterventionRemainingSec(TOTAL_DURATION_SEC);
      return;
    }

    const requestNonce = interventionRequest?.nonce ?? null;
    const isNewDispatch = requestNonce !== null && lastInterventionNonceRef.current !== requestNonce;

    if (isNewDispatch) {
      cleanupInterventionLayers();
      interventionStartTimeRef.current = Date.now();
      interventionCompletedRef.current = false;
      lastInterventionNonceRef.current = requestNonce;
    } else if (interventionCompletedRef.current) {
      return;
    }

    if (!interventionStartTimeRef.current) {
      interventionStartTimeRef.current = Date.now();
    }

    const targetSpot = interventionRequest?.spot || blackSpotRef.current;
    activeTargetSpotRef.current = targetSpot;
    setInterventionStatus('en_route');

    const interventionWaypoints = getReliefWaypointsForSpot(targetSpot);

    // Ensure route polyline is rendered
    if (!interventionPolylineRef.current) {
      const polyline = L.polyline(interventionWaypoints, {
        color: '#F97316',
        weight: 5,
        opacity: 0.9,
        dashArray: '8, 8',
      }).addTo(map);
      interventionPolylineRef.current = polyline;

      map.invalidateSize({ animate: false });
      requestAnimationFrame(() => {
        map.invalidateSize({ animate: false });
        map.stop();
        map.fitBounds(L.latLngBounds(interventionWaypoints), {
          padding: [70, 70],
          maxZoom: 15,
        });
      });
    }

    // Ensure marker is created at current progress position
    const elapsedAtInit = Date.now() - interventionStartTimeRef.current;
    const initialProgress = Math.min(1.0, elapsedAtInit / (TOTAL_DURATION_SEC * 1000));
    const initPos = interpolateAlongPolyline(interventionWaypoints, initialProgress);

    if (!interventionMarkerRef.current) {
      const markerHtml = `
        <div id="intervention-bus-wrapper" class="relative flex items-center justify-center cursor-pointer group" style="transition: opacity 0.9s ease-out;">
          <!-- Pulsing radar wave -->
          <div class="absolute -inset-4 rounded-full pointer-events-none animate-ping opacity-75 bg-orange-500"></div>
          <div class="absolute -inset-2 rounded-full pointer-events-none opacity-60 bg-amber-400"></div>

          <!-- Bus Icon Shield -->
          <div class="relative flex items-center justify-center w-12 h-12 rounded-2xl border-2 border-white text-white shadow-2xl bg-gradient-to-tr from-amber-600 via-orange-600 to-red-600 shadow-orange-600/90 ring-4 ring-orange-400/60">
            <svg class="w-6 h-6 drop-shadow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M8 6v6"></path>
              <path d="M15 6v6"></path>
              <path d="M2 12h19.6"></path>
              <path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.2 6 18.2 6H5.8c-1 0-1.9.8-2.2 1.8l-1.4 5c-.1.4-.2.8-.2 1.2 0 .4.1.8.2 1.2.3 1.1.8 2.8.8 2.8h3"></path>
              <circle cx="7" cy="18" r="2"></circle>
              <path d="M9 18h5"></path>
              <circle cx="16" cy="18" r="2"></circle>
            </svg>
            <span class="absolute -bottom-1 -right-1 px-1 py-0.2 rounded font-black text-[9px] bg-slate-950 text-amber-300 border border-amber-500 shadow font-mono">
              R-09
            </span>
          </div>

          <!-- Direction Arrow -->
          <div id="intervention-bus-heading" class="absolute -top-2.5 left-1/2 -translate-x-1/2 w-4 h-4 text-white drop-shadow pointer-events-none transition-transform duration-150" style="transform: translateX(-50%) rotate(${initPos.heading}deg);">
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
            </svg>
          </div>

          <!-- Live Status Pill -->
          <div id="intervention-bus-status-pill" class="absolute -top-8 left-1/2 -translate-x-1/2 bg-slate-950/95 text-amber-200 border border-orange-500/90 px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wide shadow-xl flex items-center gap-1.5 whitespace-nowrap pointer-events-none transition-all">
            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span id="intervention-bus-pill-text">🚌 حافلة الإسناد R-09 متجهة نحو النقطة السوداء...</span>
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        html: markerHtml,
        className: 'intervention-bus-custom-marker',
        iconSize: [48, 48],
        iconAnchor: [24, 24],
        popupAnchor: [0, -26],
      });

      const marker = L.marker(initPos.coords, {
        icon: customIcon,
        zIndexOffset: 3000,
      }).addTo(map);

      interventionMarkerRef.current = marker;
    }

    // Arrival Completion Handler
    const handleArrivalSequence = () => {
      if (interventionCompletedRef.current) return;
      interventionCompletedRef.current = true;

      if (interventionIntervalRef.current) {
        clearInterval(interventionIntervalRef.current);
        interventionIntervalRef.current = null;
      }
      setInterventionStatus('arrived');
      setInterventionRemainingSec(0);

      const resolvedSpot = activeTargetSpotRef.current || targetSpot;

      // 1. Position accurately at destination Black Spot
      const destCoords = interventionWaypoints[interventionWaypoints.length - 1];
      if (interventionMarkerRef.current) {
        interventionMarkerRef.current.setLatLng(destCoords);
      }

      // 2. Update pill to clear green confirmation
      const pillContainer = document.getElementById('intervention-bus-status-pill');
      if (pillContainer) {
        pillContainer.className =
          'absolute -top-8 left-1/2 -translate-x-1/2 bg-emerald-600 text-white border border-emerald-200 px-3 py-0.5 rounded-full text-[10px] font-black tracking-wide shadow-xl flex items-center gap-1.5 whitespace-nowrap pointer-events-none transition-all';
      }
      const pillText = document.getElementById('intervention-bus-pill-text');
      if (pillText) {
        pillText.innerHTML = '✓ وصلت حافلة الإسناد — تم معالجة النقطة السوداء';
      }

      // 3. Trigger Arrival Callback immediately: turns Black Spot into glowing green badge + toast
      onInterventionArrivedRef.current?.(resolvedSpot);

      // 4. Center gently on the resolved Black Spot
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo(destCoords, Math.max(mapInstanceRef.current.getZoom(), 15), {
          animate: true,
          duration: 0.65,
        });
      }

      // 5. Smoothly fade out and remove support bus marker from map so green Black Spot badge shines clearly
      const t1 = window.setTimeout(() => {
        const wrapper = document.getElementById('intervention-bus-wrapper');
        if (wrapper) {
          wrapper.style.opacity = '0';
        }

        const t2 = window.setTimeout(() => {
          if (interventionMarkerRef.current && mapInstanceRef.current) {
            mapInstanceRef.current.removeLayer(interventionMarkerRef.current);
            interventionMarkerRef.current = null;
          }
          if (interventionPolylineRef.current && mapInstanceRef.current) {
            mapInstanceRef.current.removeLayer(interventionPolylineRef.current);
            interventionPolylineRef.current = null;
          }
          setInterventionStatus('idle');
        }, 1000);

        interventionTimersRef.current.push(t2);
      }, 2200);

      interventionTimersRef.current.push(t1);
    };

    fastForwardTriggerRef.current = () => {
      interventionStartTimeRef.current = Date.now() - TOTAL_DURATION_SEC * 1000;
      handleArrivalSequence();
    };

    if (interventionIntervalRef.current) {
      return;
    }

    // Smooth 20 FPS time-based background animation
    const stepMs = 50;
    const totalDurationMs = TOTAL_DURATION_SEC * 1000;

    interventionIntervalRef.current = window.setInterval(() => {
      if (interventionCompletedRef.current) {
        if (interventionIntervalRef.current) {
          clearInterval(interventionIntervalRef.current);
          interventionIntervalRef.current = null;
        }
        return;
      }

      const startTime = interventionStartTimeRef.current;
      if (!startTime) return;

      const elapsedMs = Date.now() - startTime;
      const progress = Math.min(1.0, elapsedMs / totalDurationMs);

      if (progress >= 1.0) {
        handleArrivalSequence();
        return;
      }

      const { coords, heading } = interpolateAlongPolyline(interventionWaypoints, progress);
      if (interventionMarkerRef.current) {
        interventionMarkerRef.current.setLatLng(coords);
      }

      const headingEl = document.getElementById('intervention-bus-heading');
      if (headingEl) {
        headingEl.style.transform = `translateX(-50%) rotate(${heading}deg)`;
      }

      const remainingSec = Math.max(1, Math.ceil((totalDurationMs - elapsedMs) / 1000));
      const speed = Math.round(42 + Math.sin(progress * Math.PI * 3) * 4);
      setInterventionRemainingSec(remainingSec);
      setInterventionLiveSpeed(speed);

      const pillText = document.getElementById('intervention-bus-pill-text');
      if (pillText) {
        pillText.innerHTML = `🚌 حافلة الإسناد R-09 • ${speed} كم/س • وصول خلال ${remainingSec} ث`;
      }
    }, stepMs);
  }, [isInterventionDispatched, interventionRequest]);

  // Handle selectedStation camera fly-to & open popup
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedStation || !isValidBatnaCoord(selectedStation.coords)) return;

    map.invalidateSize({ animate: false });
    const rafId = requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
      map.stop();
      map.flyTo(selectedStation.coords, 15, {
        animate: true,
        duration: 0.85,
        easeLinearity: 0.25,
      });
    });

    const timer = setTimeout(() => {
      const spotMarker =
        blackSpotMarkersRef.current.get(selectedStation.id) ||
        blackSpotMarkersRef.current.get(`bs-${selectedStation.id}`);
      if (spotMarker) {
        spotMarker.openPopup();
      } else {
        const stMarker = stationMarkersRef.current.get(selectedStation.id);
        if (stMarker) {
          stMarker.openPopup();
        }
      }
    }, 500);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, [selectedStation]);

  // Handle direct focus on any Black Spot (Lines 03, 04, 08, 09 BETUR)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !focusSpotTrigger || !isValidBatnaCoord(focusSpotTrigger.coords)) return;

    map.invalidateSize({ animate: false });
    const rafId = requestAnimationFrame(() => {
      map.invalidateSize({ animate: false });
      map.stop();
      map.flyTo(focusSpotTrigger.coords, 16, {
        animate: true,
        duration: 0.85,
        easeLinearity: 0.25,
      });
    });

    const openPopupForSpot = () => {
      const spotMarker = blackSpotMarkersRef.current.get(focusSpotTrigger.spotId);
      if (spotMarker && !spotMarker.isPopupOpen()) {
        spotMarker.openPopup();
      }
    };

    map.once('moveend', openPopupForSpot);
    const timer = setTimeout(openPopupForSpot, 900);

    return () => {
      cancelAnimationFrame(rafId);
      map.off('moveend', openPopupForSpot);
      clearTimeout(timer);
    };
  }, [focusSpotTrigger]);

  return (
    <div
      className="relative w-full overflow-hidden"
      style={{ height: 'calc(100vh - 120px)', minHeight: '500px', width: '100%' }}
    >
      <style>{`
        .leaflet-marker-icon.intervention-bus-custom-marker {
          transition: transform 0.05s linear;
          will-change: transform;
        }
        .leaflet-marker-icon.live-bus-marker {
          transition: transform 0.85s linear;
          will-change: transform;
        }
        #mapcontent-leaflet-map {
          height: 100% !important;
          width: 100% !important;
          min-height: 500px !important;
        }
        .leaflet-overlay-pane svg path {
          transition: stroke-opacity 0.22s ease, fill-opacity 0.22s ease;
        }
        .leaflet-marker-icon.black-spot-icon,
        .leaflet-marker-icon.station-icon {
          animation: mapMarkerFadeIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes mapMarkerFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
      `}</style>

      {/* Leaflet Interactive Street Map Container (Batna) */}
      <div
        ref={mapContainerRef}
        id="mapcontent-leaflet-map"
        style={{ height: '100%', minHeight: '500px', width: '100%' }}
        className="w-full z-0"
        onMouseLeave={() => {
          activeHoveredRouteIdRef.current = null;
          lastHoverPointRef.current = null;
          setHoveredRouteInfo(null);
        }}
      />

      {/* Cursor-following Route Line Tooltip (follows mouse directly with 12px offset) */}
      <div
        ref={routeTooltipRef}
        className={`pointer-events-none absolute left-0 top-0 z-10 select-none ${
          hoveredRouteInfo ? 'opacity-100 visible' : 'opacity-0 invisible'
        }`}
        style={{ willChange: 'transform' }}
      >
        {hoveredRouteInfo && (
          <div
            className="flex items-center gap-2 bg-slate-900/95 text-slate-100 border border-slate-700/90 rounded-lg px-2.5 py-1 shadow-xl backdrop-blur-sm text-xs font-bold font-['Cairo',sans-serif] whitespace-nowrap"
            dir="rtl"
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
              style={{ backgroundColor: hoveredRouteInfo.color }}
            />
            <span>
              {hoveredRouteInfo.code} — {hoveredRouteInfo.nameAr}
            </span>
          </div>
        )}
      </div>

      {/* Clean Floating Status (Top Right, beside zoom control): Persistent 2-Minute Intervention GPS Tracker Widget */}
      {interventionStatus !== 'idle' && (
        <div className="absolute top-4 right-16 z-20 font-['Cairo',sans-serif] animate-fadeIn" dir="rtl">
          <div className="flex items-center gap-3 bg-slate-900/95 border border-orange-500/80 rounded-2xl px-4 py-2.5 shadow-2xl backdrop-blur-md">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-orange-500"></span>
            </span>

            <div className="flex flex-col">
              <div className="flex items-center gap-1.5 text-xs font-black text-white">
                <BusIcon className="w-4 h-4 text-orange-400" />
                <span>
                  {interventionStatus === 'en_route'
                    ? 'حافلة التدخل R-09 متجهة نحو النقطة السوداء'
                    : 'تم وصول حافلة الدعم ومعالجة النقطة السوداء!'}
                </span>
              </div>

              {interventionStatus === 'en_route' && (
                <div className="flex items-center gap-2 text-[11px] text-slate-300 font-mono mt-0.5">
                  <span className="text-amber-400 font-bold flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-400" />
                    الوقت المتبقي: {formatMmSs(interventionRemainingSec)}
                  </span>
                  <span className="text-slate-500">•</span>
                  <span className="text-cyan-400 font-sans font-bold">
                    السرعة: {interventionLiveSpeed} كم/س
                  </span>
                </div>
              )}
            </div>

            {/* Fast-forward Skip Button for testing / presentations */}
            {interventionStatus === 'en_route' && (
              <button
                onClick={() => fastForwardTriggerRef.current?.()}
                className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-orange-950/80 hover:bg-orange-900 border border-orange-500/50 text-orange-200 text-[11px] font-bold transition-all shadow-sm cursor-pointer ml-1"
                title="تخطي والوصول فوراً للمحطة"
              >
                <FastForward className="w-3 h-3 text-orange-400" />
                <span>تسريع</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MapContent;
