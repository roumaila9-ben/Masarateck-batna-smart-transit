import {
  BlackSpotAlert,
  Bus,
  RouteData,
  Station,
  StationBusArrival,
} from '../types/transit';
import {
  calculateDistanceMeters,
  checkBlackSpotProximityAndDelay,
  isRouteOrLineActive,
} from './blackSpotProximity';

export interface RouteStopProjection {
  stationId: string;
  nameAr: string;
  progress: number;
}

export interface RouteGeometryEntry {
  routeId: string;
  lineCode: '03' | '04' | '08' | '09';
  totalDistanceMeters: number;
  stops: RouteStopProjection[];
}

export type RouteGeometryCache = Map<string, RouteGeometryEntry>;

/**
 * Interpolate geographic coordinates and compass heading (0-360 deg) along a polyline at progress [0..1].
 */
export function interpolateAlongPolyline(
  points: [number, number][],
  progress: number
): { coords: [number, number]; heading: number } {
  if (!points || points.length === 0) {
    return { coords: [35.5558, 6.1743], heading: 0 };
  }
  if (points.length === 1) {
    return { coords: points[0], heading: 0 };
  }

  const segmentLengths: number[] = [];
  let totalLength = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const lat1 = points[i][0];
    const lng1 = points[i][1];
    const lat2 = points[i + 1][0];
    const lng2 = points[i + 1][1];
    const dLat = lat2 - lat1;
    const dLng = (lng2 - lng1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
    const dist = Math.sqrt(dLat * dLat + dLng * dLng);
    segmentLengths.push(dist);
    totalLength += dist;
  }

  if (totalLength === 0) {
    return { coords: points[0], heading: 0 };
  }

  const clampedProgress = Math.max(0, Math.min(1, progress));
  const targetDist = clampedProgress * totalLength;
  let accumulated = 0;

  for (let i = 0; i < segmentLengths.length; i++) {
    const segLen = segmentLengths[i];
    if (accumulated + segLen >= targetDist || i === segmentLengths.length - 1) {
      const segFraction = segLen > 0 ? (targetDist - accumulated) / segLen : 0;
      const lat1 = points[i][0];
      const lng1 = points[i][1];
      const lat2 = points[i + 1][0];
      const lng2 = points[i + 1][1];

      const curLat = lat1 + segFraction * (lat2 - lat1);
      const curLng = lng1 + segFraction * (lng2 - lng1);

      const y = (lng2 - lng1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
      const x = lat2 - lat1;
      const heading = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;

      return {
        coords: [curLat, curLng],
        heading,
      };
    }
    accumulated += segLen;
  }

  return { coords: points[points.length - 1], heading: 0 };
}

export function computePolylineLengthMeters(points: [number, number][]): number {
  if (!points || points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += calculateDistanceMeters(points[i], points[i + 1]);
  }
  return total;
}

export function extractLineCodeFromRouteId(
  routeId: string
): '03' | '04' | '08' | '09' {
  if (routeId.includes('-03-')) return '03';
  if (routeId.includes('-04-')) return '04';
  if (routeId.includes('-08-')) return '08';
  return '09';
}

/**
 * Find the closest normalized progress [0..1] along a polyline for a given target coordinate.
 */
export function findClosestProgressOnPolyline(
  points: [number, number][],
  target: [number, number],
  minProgress = 0
): number {
  if (!points || points.length < 2) return 0;

  const cumDistances: number[] = [0];
  let totalDist = 0;
  for (let i = 0; i < points.length - 1; i++) {
    totalDist += calculateDistanceMeters(points[i], points[i + 1]);
    cumDistances.push(totalDist);
  }
  if (totalDist === 0) return 0;

  const cosLat = Math.cos((target[0] * Math.PI) / 180);
  let bestSqDist = Infinity;
  let bestProgress = minProgress;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const ax = a[1] * cosLat;
    const ay = a[0];
    const bx = b[1] * cosLat;
    const by = b[0];
    const px = target[1] * cosLat;
    const py = target[0];

    const vx = bx - ax;
    const vy = by - ay;
    const len2 = vx * vx + vy * vy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2)) : 0;

    const projX = ax + t * vx;
    const projY = ay + t * vy;
    const dx = px - projX;
    const dy = py - projY;
    const sqDist = dx * dx + dy * dy;

    const segDist = cumDistances[i + 1] - cumDistances[i];
    const candidateProg = (cumDistances[i] + t * segDist) / totalDist;

    if (candidateProg >= minProgress - 0.02 && sqDist < bestSqDist) {
      bestSqDist = sqDist;
      bestProgress = Math.max(0, Math.min(1, candidateProg));
    }
  }

  return bestProgress;
}

/**
 * Precompute route distances and ordered stop projections once for fast tick and ETA calculation.
 */
export function buildRouteGeometryCache(
  routes: RouteData[],
  stations: Station[]
): RouteGeometryCache {
  const stationMap = new Map(stations.map((s) => [s.id, s]));
  const cache: RouteGeometryCache = new Map();

  for (const route of routes) {
    if (!isRouteOrLineActive(route.id) || route.id === 'route-relief-09') continue;
    const totalDistanceMeters = Math.max(1000, computePolylineLengthMeters(route.waypoints));
    const stops: RouteStopProjection[] = [];

    let monotonicFloor = 0;
    const routeStationIds = route.stations || [];
    for (let idx = 0; idx < routeStationIds.length; idx++) {
      const st = stationMap.get(routeStationIds[idx]);
      if (!st) continue;
      const prog = findClosestProgressOnPolyline(route.waypoints, st.coords, monotonicFloor);
      monotonicFloor = prog;
      stops.push({
        stationId: st.id,
        nameAr: st.nameAr,
        progress: prog,
      });
    }

    cache.set(route.id, {
      routeId: route.id,
      lineCode: extractLineCodeFromRouteId(route.id),
      totalDistanceMeters,
      stops,
    });
  }

  return cache;
}

const DRIVER_NAMES = [
  'كريم بوزيدي',
  'ياسين شاوش',
  'سفيان لعجال',
  'طارق بن صالح',
  'أمين معزوز',
  'نبيل قاسمي',
  'عادل زغدود',
  'مراد بوعزيز',
  'هشام دراجي',
  'وليد خزار',
  'سمير بركاني',
  'فيصل عمارة',
  'رضا بوقرة',
  'إسلام حملاوي',
  'بلال بن يحيى',
  'مصطفى شريف',
];

function resolveNextStop(
  routeEntry: RouteGeometryEntry | undefined,
  progress: number,
  speedKmH: number
): { stationId?: string; stationNameAr: string; etaMinutes: number } {
  if (!routeEntry || routeEntry.stops.length === 0) {
    return { stationNameAr: 'محور وسط مدينة باتنة', etaMinutes: 3 };
  }

  const upcoming =
    routeEntry.stops.find((s) => s.progress > progress) || routeEntry.stops[0];
  const remainingFrac =
    upcoming.progress >= progress
      ? upcoming.progress - progress
      : 1 - progress + upcoming.progress;
  const distMeters = remainingFrac * routeEntry.totalDistanceMeters;
  const effectiveSpeed = Math.max(12, speedKmH);
  const etaMinutes = Math.max(1, Math.round((distMeters / 1000 / effectiveSpeed) * 60));

  return {
    stationId: upcoming.stationId,
    stationNameAr: upcoming.nameAr,
    etaMinutes,
  };
}

/**
 * Create initial active ETUSB fleet (2 buses per directional active route = 16 buses across Lines 03, 04, 08, 09).
 */
export function createInitialFleet(
  routes: RouteData[],
  stations: Station[],
  blackSpots: BlackSpotAlert[],
  cache?: RouteGeometryCache
): Bus[] {
  const geomCache = cache ?? buildRouteGeometryCache(routes, stations);
  const regularRoutes = routes.filter(
    (r) => isRouteOrLineActive(r.id) && r.id !== 'route-relief-09' && r.waypoints.length >= 2
  );

  const fleet: Bus[] = [];
  let driverIdx = 0;

  regularRoutes.forEach((route, routeIndex) => {
    const lineCode = extractLineCodeFromRouteId(route.id);
    const isReturn = route.id.endsWith('-return');
    const dirSuffix = isReturn ? 'R' : 'A';
    const routeEntry = geomCache.get(route.id);

    const startProgresses = isReturn ? [0.22, 0.72] : [0.1, 0.58];

    startProgresses.forEach((progress, slotIdx) => {
      const busSeq = slotIdx + 1;
      const busCode = `BUS-${lineCode}${dirSuffix}-${busSeq}`;
      const plateSeq = 104 + routeIndex * 7 + slotIdx * 3;
      const plateNumber = `00${plateSeq}-124-05`;
      const capacity = lineCode === '03' || lineCode === '09' ? 90 : 80;
      const loadPercentage = 42 + ((routeIndex * 13 + slotIdx * 19) % 46);
      const passengersCount = Math.round((capacity * loadPercentage) / 100);

      const { coords, heading } = interpolateAlongPolyline(route.waypoints, progress);
      const proximity = checkBlackSpotProximityAndDelay({
        currentCoords: coords,
        busLine: lineCode,
        blackSpots,
      });

      const baseSpeed = proximity.closestAlert
        ? proximity.closestAlert.status === 'inside_zone'
          ? 14
          : 22
        : 31 + ((routeIndex + slotIdx) % 5);

      const nextStop = resolveNextStop(routeEntry, progress, baseSpeed);
      const status: Bus['status'] = proximity.closestAlert
        ? 'delayed'
        : loadPercentage >= 80
        ? 'crowded'
        : 'normal';

      fleet.push({
        id: `bus-${lineCode}-${isReturn ? 'ret' : 'out'}-${busSeq}`,
        code: busCode,
        plateNumber,
        routeId: route.id,
        routeNameAr: `${route.code} — ${route.nameAr}`,
        lineCode,
        color: route.color,
        coords,
        heading,
        progress,
        speedKmH: baseSpeed,
        capacity,
        passengersCount,
        loadPercentage,
        status,
        driverNameAr: DRIVER_NAMES[driverIdx++ % DRIVER_NAMES.length],
        nextStationId: nextStop.stationId,
        nextStationAr: nextStop.stationNameAr,
        etaNextStationMinutes: nextStop.etaMinutes,
        proximityAlert: proximity.closestAlert,
        iotTelemetry: {
          gpsAccuracyMeters: 2 + ((routeIndex + slotIdx) % 3),
          rfidValidatorOk: true,
          fuelLevelPercentage: 64 + ((routeIndex * 9 + slotIdx * 11) % 32),
          telematicsLatencyMs: 22 + ((routeIndex * 5 + slotIdx * 7) % 18),
        },
      });
    });
  });

  return fleet;
}

/**
 * Advance every active bus by `deltaSeconds` along its route polyline and re-evaluate black-spot proximity.
 */
export function advanceFleetTick(
  buses: Bus[],
  routes: RouteData[],
  blackSpots: BlackSpotAlert[],
  cache: RouteGeometryCache,
  deltaSeconds: number,
  isRushHourBoosted: boolean
): Bus[] {
  const routeMap = new Map(routes.map((r) => [r.id, r]));

  return buses.map((bus, idx) => {
    const route = routeMap.get(bus.routeId);
    const routeEntry = cache.get(bus.routeId);
    if (!route || !routeEntry || route.waypoints.length < 2) {
      return bus;
    }

    // Visual simulation speed multiplier (x6 real urban speed so movement is clearly observable on map)
    const visualFactor = 6;
    const currentSpeedKmH = Math.max(10, bus.speedKmH);
    const metersMoved = (currentSpeedKmH / 3.6) * deltaSeconds * visualFactor;
    const deltaProg = metersMoved / routeEntry.totalDistanceMeters;
    const nextProgress = ((bus.progress ?? 0) + deltaProg) % 1;

    const { coords, heading } = interpolateAlongPolyline(route.waypoints, nextProgress);
    const lineCode = bus.lineCode ?? extractLineCodeFromRouteId(bus.routeId);

    const proximity = checkBlackSpotProximityAndDelay({
      currentCoords: coords,
      busLine: lineCode,
      blackSpots,
      forcePeakHour: isRushHourBoosted ? true : undefined,
    });

    const targetSpeed = proximity.closestAlert
      ? proximity.closestAlert.status === 'inside_zone'
        ? 13 + (idx % 3)
        : 21 + (idx % 4)
      : isRushHourBoosted
      ? 26 + (idx % 5)
      : 32 + (idx % 6);

    // Smooth passenger load variation during peak vs normal hours
    const baseLoad = bus.loadPercentage;
    const nextLoad = Math.max(
      25,
      Math.min(
        96,
        isRushHourBoosted && baseLoad < 78 ? baseLoad + 1 : !isRushHourBoosted && baseLoad > 82 ? baseLoad - 1 : baseLoad
      )
    );
    const nextPassengers = Math.round((bus.capacity * nextLoad) / 100);
    const nextStop = resolveNextStop(routeEntry, nextProgress, targetSpeed);

    const nextStatus: Bus['status'] = proximity.closestAlert
      ? 'delayed'
      : nextLoad >= 80
      ? 'crowded'
      : 'normal';

    return {
      ...bus,
      coords,
      heading,
      progress: nextProgress,
      speedKmH: targetSpeed,
      loadPercentage: nextLoad,
      passengersCount: nextPassengers,
      status: nextStatus,
      nextStationId: nextStop.stationId,
      nextStationAr: nextStop.stationNameAr,
      etaNextStationMinutes: nextStop.etaMinutes,
      proximityAlert: proximity.closestAlert,
      iotTelemetry: {
        ...bus.iotTelemetry,
        telematicsLatencyMs: 20 + ((bus.iotTelemetry.telematicsLatencyMs + idx + 3) % 24),
      },
    };
  });
}

/**
 * Compute sorted upcoming bus ETAs for a selected Station or Black Spot, accounting for black-spot delays.
 */
export function computeStationBusArrivals(params: {
  station: Station | null;
  blackSpot: BlackSpotAlert | null;
  buses: Bus[];
  routes: RouteData[];
  cache: RouteGeometryCache;
  isPeak: boolean;
}): StationBusArrival[] {
  const { station, blackSpot, buses, routes, cache, isPeak } = params;
  if (!station && !blackSpot) return [];

  const routeMap = new Map(routes.map((r) => [r.id, r]));
  const targetLines = new Set<string>(blackSpot?.busLines || []);
  const targetRouteIds = new Set<string>(station?.routes || []);

  // Also infer line codes from station routes
  for (const rId of targetRouteIds) {
    if (rId !== 'route-relief-09' && isRouteOrLineActive(rId)) {
      targetLines.add(extractLineCodeFromRouteId(rId));
    }
  }

  const targetCoords = station?.coords || blackSpot?.coords;
  if (!targetCoords) return [];

  const arrivals: StationBusArrival[] = [];

  for (const bus of buses) {
    const busLine = bus.lineCode ?? extractLineCodeFromRouteId(bus.routeId);
    const matchesRoute = targetRouteIds.size > 0 && targetRouteIds.has(bus.routeId);
    const matchesBlackSpotLine =
      blackSpot !== null && targetLines.size > 0 && targetLines.has(busLine);

    if (!matchesRoute && !matchesBlackSpotLine) continue;

    const route = routeMap.get(bus.routeId);
    const routeEntry = cache.get(bus.routeId);
    if (!route || !routeEntry) continue;

    const exactStop = station
      ? routeEntry.stops.find((s) => s.stationId === station.id)
      : undefined;
    const targetProgress =
      exactStop?.progress ?? findClosestProgressOnPolyline(route.waypoints, targetCoords);

    const busProg = bus.progress ?? 0;
    const remainingFrac =
      targetProgress >= busProg
        ? targetProgress - busProg
        : 1 - busProg + targetProgress;

    const distanceMeters = Math.round(remainingFrac * routeEntry.totalDistanceMeters);
    const travelSpeed = Math.max(14, bus.speedKmH);
    const baseTravelMin = (distanceMeters / 1000 / travelSpeed) * 60;

    // Add expected black spot delay if bus currently faces an active black spot or station itself is unmitigated
    const spotDelayMin =
      bus.proximityAlert?.expectedDelayMinutes ??
      (blackSpot && !blackSpot.isMitigated
        ? Math.round(blackSpot.estimatedDelayMinutes * (isPeak ? 0.5 : 0.3))
        : 0);

    const etaMinutes = Math.max(1, Math.round(baseTravelMin + spotDelayMin));

    arrivals.push({
      busId: bus.id,
      busCode: bus.code,
      lineCode: busLine,
      routeId: bus.routeId,
      routeNameAr: route.code,
      color: route.color,
      etaMinutes,
      distanceMeters,
      loadPercentage: bus.loadPercentage,
      status: bus.status,
      delayMinutes: spotDelayMin,
      hasBlackSpotDelay: Boolean(bus.proximityAlert || (blackSpot && !blackSpot.isMitigated)),
    });
  }

  return arrivals.sort((a, b) => a.etaMinutes - b.etaMinutes).slice(0, 4);
}
