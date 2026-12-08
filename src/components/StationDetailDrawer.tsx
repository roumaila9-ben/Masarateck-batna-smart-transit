import React from 'react';
import {
  X,
  Users,
  Activity,
  Radio,
  Camera,
  Bus as BusIcon,
  ArrowLeft,
  MapPin,
  Building2,
  Car,
  Waypoints,
  OctagonAlert,
  Route,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import {
  Station,
  Bus,
  BlackSpotAlert,
  CongestionType,
  BeturLevelOfService,
  StationBusArrival,
} from '../types/transit';
import { isRouteOrLineActive } from '../utils/blackSpotProximity';

interface StationDetailDrawerProps {
  station: Station | null;
  blackSpot?: BlackSpotAlert | null;
  bus: Bus | null;
  arrivals?: StationBusArrival[];
  onClose: () => void;
  onOpenReliefModal: () => void;
  onLocateStation?: (stationId: string) => void;
  onSelectBus?: (busId: string) => void;
  onFocusBlackSpot?: (spotId: string) => void;
}

interface CongestionMeta {
  type: CongestionType;
  shortLabelAr: string;
  titleAr: string;
  descriptionAr: string;
  icon: React.ComponentType<{ className?: string }>;
  containerClass: string;
  iconWrapClass: string;
  badgeTextClass: string;
}

const CONGESTION_META_MAP: Record<CongestionType, CongestionMeta> = {
  passenger_od_pressure: {
    type: 'passenger_od_pressure',
    shortLabelAr: 'تكدس الركاب',
    titleAr: 'تكدس الركاب وكثافة الصعود والنزول وضغط المنطلق/الوجهة',
    descriptionAr:
      'تكدس مرتفع للركاب وكثافة الصعود والنزول مع ضغط المنطلق/الوجهة على خطوط النقل العمومي',
    icon: Users,
    containerClass: 'bg-red-950/35 border-red-500/45',
    iconWrapClass: 'bg-red-500/20 text-red-300 border-red-500/40',
    badgeTextClass: 'text-red-300',
  },
  motor_traffic_junction: {
    type: 'motor_traffic_junction',
    shortLabelAr: 'ضغط المفترقات',
    titleAr: 'ضغط المفترقات ومحاور الدوران وحركة المركبات',
    descriptionAr:
      'ضغط المركبات ذات المحرك وكثافة الحركة عند المفترقات الرئيسية ومحاور الدوران وعلى رواق الخط',
    icon: Car,
    containerClass: 'bg-amber-950/35 border-amber-500/45',
    iconWrapClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    badgeTextClass: 'text-amber-300',
  },
  corridor_parking_pedestrian: {
    type: 'corridor_parking_pedestrian',
    shortLabelAr: 'إعاقة الرواق',
    titleAr: 'ركن المركبات وتنقل الراجلين على الرواق',
    descriptionAr:
      'إعاقة الرواق بسبب ركن المركبات العشوائي أو المزدوج وكثافة تنقل الراجلين على المسار',
    icon: OctagonAlert,
    containerClass: 'bg-orange-950/35 border-orange-500/45',
    iconWrapClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    badgeTextClass: 'text-orange-300',
  },
};

function getLosDetails(los?: BeturLevelOfService): {
  label: string;
  descAr: string;
  colorClass: string;
} {
  switch (los) {
    case 'LOS F':
      return {
        label: 'LOS F',
        descAr: 'تشبع كامل واختناق حرج',
        colorClass: 'text-red-400',
      };
    case 'LOS E':
      return {
        label: 'LOS E',
        descAr: 'تدفق غير مستقر وتأخر مرتفع',
        colorClass: 'text-orange-400',
      };
    case 'LOS D':
      return {
        label: 'LOS D',
        descAr: 'كثافة مرتفعة واقتراب من التشبع',
        colorClass: 'text-amber-300',
      };
    default:
      return {
        label: 'LOS E',
        descAr: 'نقطة ضغط حضري مرصودة',
        colorClass: 'text-orange-400',
      };
  }
}

export const StationDetailDrawer: React.FC<StationDetailDrawerProps> = ({
  station,
  blackSpot = null,
  bus,
  arrivals = [],
  onClose,
  onOpenReliefModal,
  onLocateStation,
  onSelectBus,
  onFocusBlackSpot,
}) => {
  if (!station && !blackSpot && !bus) return null;

  const isSpotContext = Boolean(blackSpot || station?.isBlackSpot);
  const displayNameAr =
    station?.nameAr || blackSpot?.stationNameAr || `${bus?.code} (${bus?.plateNumber})`;
  const targetFocusId = blackSpot?.id || station?.id || '';
  const congestionRate = blackSpot?.congestionRate ?? station?.congestionRate ?? 0;
  const waitingPassengers =
    blackSpot?.waitingPassengers ?? station?.waitingPassengers ?? 0;
  const isMitigated = Boolean(blackSpot?.isMitigated);

  const activeCongestionType: CongestionType =
    blackSpot?.congestionType || 'motor_traffic_junction';
  const activeCongestionMeta = CONGESTION_META_MAP[activeCongestionType];
  const ActiveCongestionIcon = activeCongestionMeta.icon;
  const losInfo = getLosDetails(blackSpot?.levelOfService);

  const apcOnline = station?.iotSensors.apcOnline ?? blackSpot?.iotStatus?.apcOnline ?? true;
  const cameraOnline =
    station?.iotSensors.cameraOnline ?? blackSpot?.iotStatus?.cameraOnline ?? true;
  const loraSignal =
    station?.iotSensors.loraGatewaySignal ?? blackSpot?.iotStatus?.loraSignal ?? 94;

  const activeRouteIds = (station?.routes || []).filter((rId) => isRouteOrLineActive(rId));
  const busLineNumbers = (blackSpot?.busLines || []).filter((ln) => isRouteOrLineActive(ln));

  const coreTypeIndicators: CongestionType[] = [
    'passenger_od_pressure',
    'motor_traffic_junction',
    'corridor_parking_pedestrian',
  ];

  return (
    <div
      className="fixed top-20 right-4 w-96 max-w-[calc(100vw-2rem)] max-h-[calc(100vh-6rem)] z-40 bg-slate-900/95 border border-slate-700/80 rounded-3xl shadow-2xl backdrop-blur-xl font-['Cairo',sans-serif] text-slate-100 flex flex-col overflow-hidden animate-slideInRight"
      dir="rtl"
    >
      {/* Header */}
      <div className="px-5 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between shrink-0 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
              isSpotContext && !isMitigated
                ? 'bg-red-500/20 text-red-400 border-red-500/35'
                : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
            }`}
          >
            {station || blackSpot ? (
              <BusIcon className="w-4 h-4" />
            ) : (
              <Activity className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400 font-bold tracking-wide truncate">
              {blackSpot
                ? 'نقطة سوداء مرصودة · معايير BETUR'
                : station?.lineCode === '053003' ||
                  station?.lineCode === '053004' ||
                  station?.lineCode === '053008' ||
                  station?.lineCode === '053009'
                ? `الخط ${
                    station.lineCode === '053003'
                      ? '03 (053003)'
                      : station.lineCode === '053004'
                      ? '04 (053004)'
                      : station.lineCode === '053008'
                      ? '08 (053008)'
                      : '09 (053009)'
                  } · ${station.directionAr || 'مسار رسمي'}`
                : station
                ? 'بيانات المحطة الحية (IoT Station)'
                : 'بيانات الحافلة اللحظية (IoT Telematics)'}
            </div>
            <h3 className="text-sm font-black text-white truncate">
              {displayNameAr}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(station || blackSpot) && (
            <button
              type="button"
              onClick={() => {
                if (onLocateStation && targetFocusId) onLocateStation(targetFocusId);
                onClose();
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
              title="تحديد الموقع على الخريطة الحية وإغلاق النافذة"
            >
              <MapPin className="w-3 h-3 text-amber-400" />
              <span>تحديد بالخريطة</span>
            </button>
          )}
          {bus && onSelectBus && (
            <button
              type="button"
              onClick={() => onSelectBus(bus.id)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
              title="تتبع الحافلة على الخريطة الحية"
            >
              <MapPin className="w-3 h-3 text-cyan-400" />
              <span>تتبع بالخريطة</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="إغلاق النافذة"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Body for Station / Black Spot with overflow-y-auto */}
      {(station || blackSpot) && (
        <div className="p-5 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
          {/* Station / Black Spot Status Banner */}
          <div
            className={`p-3.5 rounded-2xl border ${
              isSpotContext && !isMitigated
                ? 'bg-red-950/40 border-red-700/50 text-red-200'
                : 'bg-emerald-950/30 border-emerald-800/40 text-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between font-bold">
              <span>
                {isMitigated
                  ? 'تم معالجة النقطة السوداء'
                  : isSpotContext
                  ? 'نقطة سوداء معلنة'
                  : 'حالة المحطة: طبيعية'}
              </span>
              <span className="font-mono tabular-nums text-sm">
                {congestionRate}% اكتظاظ
              </span>
            </div>
            <div className="text-[11px] text-slate-300 mt-1 flex items-center justify-between gap-2">
              <span>
                الركاب المنتظرون:{' '}
                <strong className="text-white font-mono tabular-nums">
                  {waitingPassengers} راكب
                </strong>
              </span>
              {station?.stopOrder !== undefined &&
                (station?.lineCode === '053003' ||
                  station?.lineCode === '053004' ||
                  station?.lineCode === '053008' ||
                  station?.lineCode === '053009') && (
                  <span className="font-mono tabular-nums text-emerald-300 font-bold">
                    المحطة {station.stopOrder} /{' '}
                    {station.routes.includes('route-03-outbound')
                      ? 22
                      : station.routes.includes('route-03-return')
                      ? 25
                      : station.routes.includes('route-04-outbound')
                      ? 16
                      : station.routes.includes('route-04-return')
                      ? 18
                      : station.routes.includes('route-09-outbound')
                      ? 20
                      : station.routes.includes('route-09-return')
                      ? 18
                      : 10}
                  </span>
                )}
              {blackSpot?.estimatedDelayMinutes !== undefined && (
                <span className="font-mono tabular-nums text-amber-300 font-bold">
                  +{blackSpot.estimatedDelayMinutes} د تأخير
                </span>
              )}
            </div>
          </div>

          {/* Dedicated Section: Urban Planning Classification (BETUR) */}
          {isSpotContext && (
            <section
              aria-label="تصنيف التخطيط الحضري وفق معايير BETUR"
              className="p-3.5 rounded-2xl bg-slate-950/85 border border-slate-700/80 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800/90">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-white truncate">
                      تصنيف مؤشرات الدراسة المرورية
                    </h4>
                    <div className="text-[10px] text-slate-400 truncate">
                      مؤشرات النقل الحضري والمرور · BETUR باتنة
                    </div>
                  </div>
                </div>

                {blackSpot?.beturCode && (
                  <span className="text-[10px] font-mono font-bold text-cyan-300 shrink-0">
                    {blackSpot.beturCode}
                  </span>
                )}
              </div>

              {/* Congestion Type Primary Indicator with Dedicated Icon */}
              <div
                className={`p-3 rounded-xl border flex items-start gap-3 ${activeCongestionMeta.containerClass}`}
              >
                <div
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${activeCongestionMeta.iconWrapClass}`}
                >
                  <ActiveCongestionIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-slate-400">
                      نوع الازدحام المروري
                    </span>
                    <span
                      className={`text-[11px] font-black ${activeCongestionMeta.badgeTextClass}`}
                    >
                      {activeCongestionMeta.shortLabelAr}
                    </span>
                  </div>
                  <div className="text-xs font-black text-white mt-0.5">
                    {blackSpot?.congestionTypeAr || activeCongestionMeta.titleAr}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                    {activeCongestionMeta.descriptionAr}
                  </p>
                </div>
              </div>

              {/* Congestion Type Visual Legend (Road Narrowing / Intersection / Commercial) */}
              <div className="grid grid-cols-3 gap-1.5">
                {coreTypeIndicators.map((tKey) => {
                  const meta = CONGESTION_META_MAP[tKey];
                  const TypeIcon = meta.icon;
                  const isActive = activeCongestionType === tKey;
                  return (
                    <div
                      key={tKey}
                      className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border text-[10px] font-bold transition-colors ${
                        isActive
                          ? `${meta.containerClass} ${meta.badgeTextClass}`
                          : 'bg-slate-900/70 border-slate-800 text-slate-500'
                      }`}
                    >
                      <TypeIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{meta.shortLabelAr}</span>
                    </div>
                  );
                })}
              </div>

              {/* BETUR Category & Level of Service (LOS) Details */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                  <div className="text-[10px] text-slate-400">مستوى الخدمة (LOS)</div>
                  <div className={`font-mono font-black text-sm mt-0.5 ${losInfo.colorClass}`}>
                    {losInfo.label}
                  </div>
                  <div className="text-[10px] text-slate-300 mt-0.5 truncate">
                    {losInfo.descAr}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800">
                  <div className="text-[10px] text-slate-400">نطاق الرصد الهندسي</div>
                  <div className="font-mono font-black text-sm text-white mt-0.5 tabular-nums">
                    {blackSpot?.alertRadiusMeters ?? 300} متر
                  </div>
                  <div className="text-[10px] text-slate-300 mt-0.5 truncate">
                    حرم تنبيه السائقين
                  </div>
                </div>
              </div>

              {blackSpot?.beturCategoryAr && (
                <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 text-[11px] text-slate-200 leading-relaxed">
                  <span className="text-slate-400 font-bold">الفئة التخطيطية: </span>
                  <span className="font-bold text-cyan-200">{blackSpot.beturCategoryAr}</span>
                </div>
              )}

              {blackSpot?.alternativeRouteAr && (
                <div className="p-2.5 rounded-xl bg-emerald-950/30 border border-emerald-700/40 text-[11px] text-slate-200 leading-relaxed flex items-start gap-2">
                  <Route className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-emerald-300 mb-0.5">
                      التوجيه البديل المعتمد (BETUR):
                    </div>
                    <div className="text-slate-300">{blackSpot.alternativeRouteAr}</div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* AI Insight Predictive Section */}
          <div
            className={`p-3.5 rounded-2xl border shadow-lg ${
              isSpotContext
                ? 'bg-gradient-to-r from-purple-950/90 via-slate-900/90 to-indigo-950/90 border-purple-500/50 shadow-purple-950/50'
                : 'bg-emerald-950/30 border-emerald-500/40'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className="flex items-center gap-1.5 font-bold text-xs text-purple-300">
                <span>🤖</span>
                <span>تحليل الذكاء الاصطناعي:</span>
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-500/40">
                {isSpotContext ? 'مؤشرات وشيكة' : 'تدفق مستقر'}
              </span>
            </div>
            <p className="text-[11px] text-purple-200/90 leading-relaxed">
              {blackSpot?.alertSubtitleAr ||
                (isSpotContext
                  ? 'رصد مؤشرات اكتظاظ وشيك بناءً على تدفق حركة المرور والبيانات التاريخية، مما يتطلب تدخلاً سريعاً بحافلة دعم لتفادي الازدحام واستقرار الخدمة.'
                  : 'أكدت خوارزميات التنبؤ استقرار تدفق الركاب وتوافق السعة التشغيلية مع الجدول الزمني المعتمد.')}
            </p>
          </div>

          {/* IoT Sensors Health */}
          <div className="bg-slate-950 p-3.5 rounded-2xl border border-slate-800 space-y-2">
            <div className="text-[11px] font-bold text-slate-400 mb-1 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-emerald-400" />
              أجهزة الاستشعار بالمحطة (Station Hardware):
            </div>

            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-orange-400" />
                مستشعر الركاب بالأشعة تحت الحمراء (APC):
              </span>
              <span className="text-emerald-400 font-mono font-bold">
                {apcOnline ? 'متصل (Online)' : 'غير متصل'}
              </span>
            </div>

            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-blue-400" />
                كاميرا قياس الكثافة الذكية:
              </span>
              <span className="text-emerald-400 font-mono font-bold">
                {cameraOnline ? '1080p Stream' : 'Offline'}
              </span>
            </div>

            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-purple-400" />
                إشارة بوابة LoRaWAN في باتنة:
              </span>
              <span className="text-slate-200 font-mono tabular-nums">
                {loraSignal}% ممتاز
              </span>
            </div>
          </div>

          {/* Lines Serving */}
          <div>
            <div className="text-[11px] font-bold text-slate-400 mb-2">
              الخطوط المرتبطة بهذه النقطة:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {busLineNumbers.length > 0 ? (
                busLineNumbers.map((ln) => (
                  <span
                    key={ln}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200"
                  >
                    {ln === '03'
                      ? 'الخط 03 (053003: لمباركية - حملة 03)'
                      : ln === '04'
                      ? 'الخط 04 (053004: حملة 03 - بارك أفوراج)'
                      : ln === '09'
                      ? 'الخط 09 (053009: عرعار - تيامشيط)'
                      : ln === '08'
                      ? 'الخط 08 (053008: حملة 03 - حي الأخضر)'
                      : `الخط ${ln}`}
                  </span>
                ))
              ) : activeRouteIds.length > 0 ? (
                activeRouteIds.map((rId) => (
                  <span
                    key={rId}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200"
                  >
                    {rId === 'route-03-outbound'
                      ? 'الخط 03 - ذهاب (053003: لمباركية ← حملة 03)'
                      : rId === 'route-03-return'
                      ? 'الخط 03 - إياب (053003: حملة 03 ← لمباركية)'
                      : rId === 'route-04-outbound'
                      ? 'الخط 04 - ذهاب (053004: حملة 03 ← بارك أفوراج)'
                      : rId === 'route-04-return'
                      ? 'الخط 04 - إياب (053004: بارك أفوراج ← حملة 03)'
                      : rId === 'route-08-outbound'
                      ? 'الخط 08 - ذهاب (053008: حملة 03 ← حي الأخضر)'
                      : rId === 'route-08-return'
                      ? 'الخط 08 - إياب (053008: حي الأخضر ← حملة 03)'
                      : rId === 'route-09-outbound'
                      ? 'الخط 09 - ذهاب (053009: الم. البرية عرعار ← حي تامشيط)'
                      : rId === 'route-09-return'
                      ? 'الخط 09 - إياب (053009: حي تامشيط ← الم. البرية عرعار)'
                      : rId === 'route-09'
                      ? 'الخط 09 (053009: عرعار - تيامشيط)'
                      : 'خط الدعم R-09'}
                  </span>
                ))
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300">
                  محطة ربط حضرية (شبكة باتنة)
                </span>
              )}
            </div>
          </div>

          {/* Live Upcoming Bus Arrivals (ETAs) */}
          <div className="bg-slate-950/90 p-3.5 rounded-2xl border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                مواعيد وصول الحافلات القادمة (Live ETA)
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {arrivals.length} حافلات
              </span>
            </div>

            {arrivals.length > 0 ? (
              <div className="space-y-1.5">
                {arrivals.map((arr) => (
                  <button
                    key={arr.busId}
                    type="button"
                    onClick={() => onSelectBus?.(arr.busId)}
                    className="w-full text-right p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 hover:border-slate-700 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: arr.color }}
                        />
                        <span className="font-mono font-black text-[11px] text-white">
                          {arr.busCode}
                        </span>
                        <span className="text-[10px] text-slate-400 truncate">
                          ({arr.distanceMeters} م)
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        الامتلاء {arr.loadPercentage}%
                        {arr.hasBlackSpotDelay && arr.delayMinutes > 0
                          ? ` • يشمل +${arr.delayMinutes} د تأخر نقطة سوداء`
                          : ' • مسار سالك'}
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-lg font-mono font-black text-[11px] border ${
                          arr.hasBlackSpotDelay
                            ? 'bg-amber-950/60 text-amber-300 border-amber-600/40'
                            : 'bg-emerald-950/60 text-emerald-300 border-emerald-600/40'
                        }`}
                      >
                        {arr.etaMinutes} د
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-[11px] text-slate-500 text-center py-2">
                لا توجد حافلات نشطة مطابقة على هذا الخط حالياً
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (onLocateStation && targetFocusId) onLocateStation(targetFocusId);
                onClose();
              }}
              className="w-full py-2.5 px-4 rounded-xl font-bold text-xs text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>تحديد بالخريطة (Locate on Map)</span>
            </button>

            {isSpotContext && (
              <button
                type="button"
                onClick={onOpenReliefModal}
                className="w-full py-2.5 px-4 rounded-xl font-black text-xs text-white bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 shadow-lg shadow-orange-600/30 flex items-center justify-center gap-2 cursor-pointer transition-all shrink-0"
              >
                <span>معالجة النقطة السوداء وإرسال حافلة دعم فورية</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body for Bus with overflow-y-auto */}
      {bus && (
        <div className="p-5 space-y-4 text-xs overflow-y-auto custom-scrollbar flex-1">
          <div className="grid grid-cols-2 gap-2">
            <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800">
              <div className="text-[10px] text-slate-400">السرعة الحالية</div>
              <div className="text-xl font-black text-white font-mono mt-0.5">
                {bus.speedKmH} كم/س
              </div>
              <div className="text-[10px] text-emerald-400 mt-1">تتبع GPS نشط</div>
            </div>

            <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800">
              <div className="text-[10px] text-slate-400">نسبة الامتلاء</div>
              <div className="text-xl font-black text-amber-400 font-mono mt-0.5">
                {bus.loadPercentage}%
              </div>
              <div className="text-[10px] text-slate-400 mt-1">
                {bus.passengersCount} / {bus.capacity} راكب
              </div>
            </div>
          </div>

          <div className="space-y-2 bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800">
            <div className="flex justify-between">
              <span className="text-slate-400">الخط المشغل:</span>
              <span className="text-white font-bold">{bus.routeNameAr}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">المحطة القادمة:</span>
              <span className="text-emerald-400 font-bold text-left truncate max-w-[60%]">
                {bus.nextStationAr}
                {bus.etaNextStationMinutes !== undefined && (
                  <span className="font-mono text-amber-300 mr-1">
                    ({bus.etaNextStationMinutes} د)
                  </span>
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">السائق المكلف:</span>
              <span className="text-slate-200">{bus.driverNameAr}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">دقة التموضع:</span>
              <span className="text-slate-300 font-mono">
                {bus.iotTelemetry.gpsAccuracyMeters} م
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">استجابة المستشعر:</span>
              <span className="text-emerald-400 font-mono">
                {bus.iotTelemetry.telematicsLatencyMs} ms
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">مستوى الوقود / RFID:</span>
              <span className="text-cyan-300 font-mono">
                {bus.iotTelemetry.fuelLevelPercentage}% •{' '}
                {bus.iotTelemetry.rfidValidatorOk ? 'RFID نشط' : 'RFID معطل'}
              </span>
            </div>
          </div>

          {/* Proximity Alert Engine Output for this Bus */}
          {bus.proximityAlert ? (
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-red-950/70 via-slate-950 to-amber-950/50 border border-orange-500/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-black text-amber-300">
                  <AlertTriangle className="w-4 h-4 text-red-400 animate-pulse shrink-0" />
                  <span>
                    {bus.proximityAlert.status === 'inside_zone'
                      ? 'داخل منطقة نقطة سوداء'
                      : `اقتراب مبكر (${bus.proximityAlert.distanceMeters} م)`}
                  </span>
                </span>
                {bus.proximityAlert.beturCode && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                    {bus.proximityAlert.beturCode}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-white leading-relaxed font-bold">
                {bus.proximityAlert.driverAlertAr}
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {bus.proximityAlert.passengerAlertAr}
              </p>
              {onFocusBlackSpot && (
                <button
                  type="button"
                  onClick={() => onFocusBlackSpot(bus.proximityAlert!.blackSpotId)}
                  className="w-full mt-1 py-2 px-3 rounded-xl bg-red-600/80 hover:bg-red-500 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>عرض النقطة السوداء وتوجيه الدعم</span>
                </button>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-emerald-950/30 border border-emerald-600/40 text-[11px] text-emerald-300 font-bold">
              ✅ المسار أمام الحافلة سالك حالياً — خارج نطاق تنبيهات النقاط السوداء.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
