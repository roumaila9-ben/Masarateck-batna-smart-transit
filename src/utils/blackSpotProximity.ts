import {
  BeturLevelOfService,
  BlackSpotAlert,
  BlackSpotJsonRecord,
  CongestionType,
  ProximityAlertItem,
  ProximityCheckResult,
  RouteData,
} from '../types/transit';

/**
 * قائمة الخطوط الملغاة والمستثناة صراحةً من نظام مساراتك (الخطوط 01، 07، 10)
 */
export const EXCLUDED_BUS_LINES = [
  '01',
  '07',
  '10',
  '053001',
  '053007',
  '053010',
  'route-01',
  'route-07',
  'route-10',
] as const;

const EXCLUDED_SET = new Set<string>(EXCLUDED_BUS_LINES);

/**
 * دالة التحقق مما إذا كان المسار أو الخط نشطاً ومسموحاً بعرضه ومعالجته
 */
export function isRouteOrLineActive(lineOrRouteId?: string): boolean {
  if (!lineOrRouteId) return true;
  return !EXCLUDED_SET.has(lineOrRouteId.trim());
}

/**
 * دالة تصفية المسارات لاستبعاد الخطوط الملغاة (01، 07، 10) بشكل كامل قبل العرض أو المعالجة
 */
export function filterActiveRoutes(routes: RouteData[]): RouteData[] {
  return routes.filter((route) => isRouteOrLineActive(route.id));
}

const BATNA_BOUNDS = {
  minLat: 35.48,
  maxLat: 35.63,
  minLng: 6.05,
  maxLng: 6.25,
};

export function isValidBatnaCoord(coords?: [number, number]): boolean {
  if (!coords || !Array.isArray(coords) || coords.length !== 2) return false;
  const [lat, lng] = coords;
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= BATNA_BOUNDS.minLat &&
    lat <= BATNA_BOUNDS.maxLat &&
    lng >= BATNA_BOUNDS.minLng &&
    lng <= BATNA_BOUNDS.maxLng
  );
}

/**
 * دالة تصفية النقاط السوداء لاستبعاد أي نقطة مرتبطة بالخطوط الملغاة أو مكررة أو خارج حدود مدينة باتنة
 */
export function filterActiveBlackSpots<
  T extends Pick<BlackSpotAlert, 'busLines' | 'officialLineCode'> & {
    id?: string;
    coords?: [number, number];
  }
>(spots: T[]): T[] {
  const seenIds = new Set<string>();
  return spots.filter((spot) => {
    if (spot.id) {
      if (seenIds.has(spot.id)) return false;
      seenIds.add(spot.id);
    }
    if (spot.coords && !isValidBatnaCoord(spot.coords)) {
      return false;
    }
    if (spot.officialLineCode && !isRouteOrLineActive(spot.officialLineCode)) {
      return false;
    }
    if (spot.busLines && spot.busLines.length > 0) {
      return spot.busLines.some((ln) => isRouteOrLineActive(ln));
    }
    return true;
  });
}

/**
 * حساب المسافة الجغرافية بالمتر باستخدام صيغة Haversine
 */
export function calculateDistanceMeters(
  coordA: [number, number],
  coordB: [number, number]
): number {
  const R = 6371000; // نصف قطر الأرض بالمتر
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const [lat1, lon1] = coordA;
  const [lat2, lon2] = coordB;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * التحقق مما إذا كان التوقيت الحالي ضمن ساعات الذروة في مدينة باتنة
 * (الصباح: 07:00-09:00 | منتصف النهار: 11:30-13:30 | المساء: 16:00-18:30)
 */
export function isPeakTrafficTime(date: Date = new Date()): boolean {
  const minutes = date.getHours() * 60 + date.getMinutes();
  const morningPeak = minutes >= 7 * 60 && minutes <= 9 * 60;
  const middayPeak = minutes >= 11 * 60 + 30 && minutes <= 13 * 60 + 30;
  const eveningPeak = minutes >= 16 * 60 && minutes <= 18 * 60 + 30;
  return morningPeak || middayPeak || eveningPeak;
}

/**
 * معامل نوع الاختناق لحساب التأخير الزمني الإضافي وفق منهجية BETUR
 */
function getCongestionTypeDelayFactor(type: CongestionType = 'motor_traffic_junction'): number {
  switch (type) {
    case 'motor_traffic_junction':
      return 1.22;
    case 'corridor_parking_pedestrian':
      return 1.18;
    case 'passenger_od_pressure':
      return 1.15;
    default:
      return 1.0;
  }
}

export interface CheckProximityParams {
  currentCoords: [number, number];
  busLine?: '03' | '04' | '08' | '09' | 'all';
  blackSpots: (BlackSpotJsonRecord | BlackSpotAlert)[];
  forcePeakHour?: boolean;
  defaultRadiusMeters?: number;
}

/**
 * دالة نظام "مساراتك" لتنبيه السائق أو المستخدم عند الاقتراب من نقطة سوداء
 * واقتراح المسار البديل + حساب التأخير الزمني المتوقع في الرحلة وفق معايير BETUR
 * (تستثني الخطوط الملغاة 01، 07، 10 وتعمل حصرياً على الخطوط المعتمدة: 03، 04، 08، 09).
 */
export function checkBlackSpotProximityAndDelay({
  currentCoords,
  busLine = 'all',
  blackSpots,
  forcePeakHour,
  defaultRadiusMeters = 320,
}: CheckProximityParams): ProximityCheckResult {
  const isPeak = forcePeakHour ?? isPeakTrafficTime();
  const peakMultiplier = isPeak ? 1.25 : 0.7;

  const activeSpots = filterActiveBlackSpots(blackSpots);
  const alerts: ProximityAlertItem[] = [];

  for (const spot of activeSpots) {
    // تخطي النقاط المعالجة إذا كانت من نوع BlackSpotAlert
    if ('isMitigated' in spot && spot.isMitigated) {
      continue;
    }

    const spotLines = (spot.busLines || []).filter((ln) => isRouteOrLineActive(ln));
    if (busLine !== 'all' && spotLines.length > 0 && !spotLines.includes(busLine)) {
      continue;
    }

    const distanceMeters = calculateDistanceMeters(currentCoords, spot.coords);
    const radius = spot.alertRadiusMeters ?? defaultRadiusMeters;

    if (distanceMeters <= radius) {
      const baseRate =
        'peakCongestionRate' in spot
          ? spot.peakCongestionRate
          : spot.congestionRate;
      const effectiveRate = Math.min(
        99,
        Math.round(isPeak ? baseRate : baseRate * 0.72)
      );

      const cType: CongestionType = spot.congestionType ?? 'motor_traffic_junction';
      const cTypeAr = spot.congestionTypeAr ?? 'ضغط المفترقات والمحاور والمركبات';
      const beturCode = spot.beturCode;
      const beturCategoryAr = spot.beturCategoryAr;
      const levelOfService: BeturLevelOfService | undefined = spot.levelOfService;

      const baseDelay = spot.estimatedDelayMinutes || 10;
      const expectedDelayMinutes = Math.max(
        3,
        Math.round(baseDelay * peakMultiplier * getCongestionTypeDelayFactor(cType))
      );

      const status = distanceMeters <= Math.round(radius * 0.45) ? 'inside_zone' : 'approaching';
      const nameAr = 'nameAr' in spot ? spot.nameAr : spot.stationNameAr;
      const altRoute =
        spot.alternativeRouteAr ||
        'استخدم المسار الالتفافي الموازي لتخفيف زمن الانتظار وتجنب بؤرة الاختناق.';

      const beturTag = beturCode
        ? ` [${beturCode}${levelOfService ? ` • ${levelOfService}` : ''}]`
        : '';

      const driverAlertAr =
        status === 'inside_zone'
          ? `🚨 تنبيه للسائق${beturTag}: أنت داخل نطاق النقطة السوداء "${nameAr}" (${cTypeAr}). التأخير المتوقع: +${expectedDelayMinutes} د. التوجيه البديل: ${altRoute}`
          : `⚠️ تنبيه اقتراب (${distanceMeters}م)${beturTag}: تقترب الحافلة من "${nameAr}" (شدة الازدحام ${effectiveRate}%). المسار البديل المقترح: ${altRoute}`;

      const passengerAlertAr = `⏱️ تنبيه مساراتك للركاب: ازدحام متوقع (${effectiveRate}%${
        levelOfService ? ` - مستوى خدمة ${levelOfService}` : ''
      }) عند "${nameAr}" قد يضيف +${expectedDelayMinutes} دقيقة لرحلتك${
        spotLines.length ? ` على الخط (${spotLines.join(' / ')})` : ''
      }.`;

      alerts.push({
        blackSpotId: spot.id,
        nameAr,
        distanceMeters,
        alertRadiusMeters: radius,
        status,
        busLines: spotLines,
        congestionType: cType,
        congestionTypeAr: cTypeAr,
        beturCode,
        beturCategoryAr,
        levelOfService,
        effectiveCongestionRate: effectiveRate,
        expectedDelayMinutes,
        alternativeRouteAr: altRoute,
        driverAlertAr,
        passengerAlertAr,
      });
    }
  }

  alerts.sort((a, b) => a.distanceMeters - b.distanceMeters);

  const totalExpectedDelayMinutes = alerts.reduce(
    (sum, item) => sum + item.expectedDelayMinutes,
    0
  );

  return {
    hasAlert: alerts.length > 0,
    isPeakHour: isPeak,
    totalExpectedDelayMinutes,
    closestAlert: alerts.length > 0 ? alerts[0] : null,
    alerts,
  };
}

/**
 * حساب إجمالي التأخير الزمني المتوقع ومؤشر مستوى الخدمة BETUR لرحلة كاملة على الخطوط النشطة (03 / 04 / 08 / 09)
 */
export function estimateLineTotalDelay(
  lineCode: '03' | '04' | '08' | '09',
  blackSpots: (BlackSpotJsonRecord | BlackSpotAlert)[],
  isPeak: boolean = true
): {
  spotsCount: number;
  estimatedTotalDelayMinutes: number;
  averagePeakSeverity: number;
  beturCorridorLos: BeturLevelOfService;
} {
  const lineSpots = filterActiveBlackSpots(blackSpots).filter((s) => {
    if ('isMitigated' in s && s.isMitigated) return false;
    return (s.busLines || []).includes(lineCode);
  });

  if (lineSpots.length === 0) {
    return {
      spotsCount: 0,
      estimatedTotalDelayMinutes: 0,
      averagePeakSeverity: 0,
      beturCorridorLos: 'LOS D',
    };
  }

  const multiplier = isPeak ? 1.0 : 0.6;
  const totalDelay = Math.round(
    lineSpots.reduce((acc, s) => acc + (s.estimatedDelayMinutes || 10) * multiplier, 0)
  );
  const avgSeverity = Math.round(
    lineSpots.reduce(
      (acc, s) => acc + ('peakCongestionRate' in s ? s.peakCongestionRate : s.congestionRate),
      0
    ) / lineSpots.length
  );

  const beturCorridorLos: BeturLevelOfService =
    avgSeverity >= 86 ? 'LOS F' : avgSeverity >= 78 ? 'LOS E' : 'LOS D';

  return {
    spotsCount: lineSpots.length,
    estimatedTotalDelayMinutes: totalDelay,
    averagePeakSeverity: avgSeverity,
    beturCorridorLos,
  };
}
