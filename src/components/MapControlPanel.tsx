import React, { useState, useMemo } from 'react';
import { RouteData, Station, BlackSpotAlert, Bus as BusType } from '../types/transit';
import {
  checkBlackSpotProximityAndDelay,
  filterActiveBlackSpots,
  filterActiveRoutes,
} from '../utils/blackSpotProximity';
import {
  ChevronDown,
  ChevronUp,
  Flame,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Navigation,
  SlidersHorizontal,
  MapPin,
  Check,
  Bus,
} from 'lucide-react';

interface MapControlPanelProps {
  routes: RouteData[];
  visibleRoutes: string[];
  onToggleRoute: (routeId: string) => void;
  onSetAllRoutesVisible?: (visible: boolean) => void;
  stations: Station[];
  buses?: BusType[];
  onFocusStation: (stationId: string) => void;
  onFocusBus?: (busId: string) => void;
  onTriggerRushHour: () => void;
  isRushHourBoosted: boolean;
  onOpenReliefModal: () => void;
  isIntervened: boolean;
  onResetIntervention: () => void;
  showBlackSpotsLayer?: boolean;
  onToggleBlackSpotsLayer?: () => void;
  showStationsLayer?: boolean;
  onToggleStationsLayer?: () => void;
  showBusesLayer?: boolean;
  onToggleBusesLayer?: () => void;
  blackSpotsCount?: number;
  allBlackSpots?: BlackSpotAlert[];
  beturSpots?: BlackSpotAlert[];
  onShowProximityToast?: (message: string) => void;
}

export const MapControlPanel: React.FC<MapControlPanelProps> = ({
  routes,
  visibleRoutes,
  onToggleRoute,
  onSetAllRoutesVisible,
  stations,
  buses = [],
  onFocusStation,
  onFocusBus,
  onTriggerRushHour,
  isRushHourBoosted,
  onOpenReliefModal,
  isIntervened,
  onResetIntervention,
  showBlackSpotsLayer = true,
  onToggleBlackSpotsLayer,
  showStationsLayer = true,
  onToggleStationsLayer,
  showBusesLayer = true,
  onToggleBusesLayer,
  blackSpotsCount = 0,
  allBlackSpots = [],
  beturSpots = [],
  onShowProximityToast,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<'layers' | 'fleet' | 'explore'>('layers');
  const [lineFilter, setLineFilter] = useState<'all' | '03' | '04' | '08' | '09'>('all');

  // Filter out excluded routes (01/07) and dynamic relief route from static line toggles
  const regularActiveRoutes = useMemo(() => {
    const orderedIds = [
      'route-03-outbound',
      'route-03-return',
      'route-04-outbound',
      'route-04-return',
      'route-08-outbound',
      'route-08-return',
      'route-09-outbound',
      'route-09-return',
    ];
    const filtered = filterActiveRoutes(routes).filter(
      (r) => r.id !== 'route-relief-09'
    );
    return filtered.sort((a, b) => {
      const idxA = orderedIds.indexOf(a.id);
      const idxB = orderedIds.indexOf(b.id);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });
  }, [routes]);

  const activeBeturSpots = useMemo(
    () => filterActiveBlackSpots(beturSpots),
    [beturSpots]
  );

  const visibleRegularRoutesCount = regularActiveRoutes.filter((r) =>
    visibleRoutes.includes(r.id)
  ).length;

  const allRoutesSelected =
    visibleRegularRoutesCount === regularActiveRoutes.length &&
    showBlackSpotsLayer &&
    showStationsLayer &&
    showBusesLayer;

  const delayedBusesCount = useMemo(
    () => buses.filter((b) => Boolean(b.proximityAlert)).length,
    [buses]
  );

  const totalLayerSwitches =
    (onToggleBlackSpotsLayer ? 1 : 0) +
    (onToggleStationsLayer ? 1 : 0) +
    (onToggleBusesLayer ? 1 : 0);
  const enabledLayerSwitches =
    (onToggleBlackSpotsLayer && showBlackSpotsLayer ? 1 : 0) +
    (onToggleStationsLayer && showStationsLayer ? 1 : 0) +
    (onToggleBusesLayer && showBusesLayer ? 1 : 0);

  const filteredLineSpots = activeBeturSpots.filter((sp) => {
    if (lineFilter === 'all') return true;
    return (sp.busLines || []).includes(lineFilter);
  });

  const primaryQuickSpot =
    allBlackSpots.find((sp) => sp.id === 'bs-08-obs-abdessamad-nezzar') || allBlackSpots[0];

  // Count how many black spots belong to a given route for contextual clarity
  const getSpotCountForRoute = (routeId: string): number => {
    const lineNum = routeId.replace('route-', '').replace(/-(outbound|return)$/, '');
    return allBlackSpots.filter((sp) => {
      if (sp.busLines && sp.busLines.length > 0) {
        return sp.busLines.includes(lineNum as '03' | '04' | '08' | '09');
      }
      const st = stations.find((s) => s.id === sp.stationId);
      return st ? st.routes.includes(routeId) : false;
    }).length;
  };

  const handleTestProximity = (spot: BlackSpotAlert) => {
    onFocusStation(spot.id);
    const simCoords: [number, number] = [
      spot.coords[0] + 95 / 111111,
      spot.coords[1],
    ];
    const result = checkBlackSpotProximityAndDelay({
      currentCoords: simCoords,
      busLine: lineFilter,
      blackSpots: activeBeturSpots,
      forcePeakHour: true,
    });
    if (result.closestAlert && onShowProximityToast) {
      onShowProximityToast(result.closestAlert.driverAlertAr);
    }
  };

  // Collapsed compact floating button so the map remains completely unobstructed
  if (collapsed) {
    return (
      <div
        className="absolute top-4 left-4 z-30 font-['Cairo',sans-serif]"
        dir="rtl"
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="flex items-center gap-2.5 px-4 py-2.5 min-h-[42px] rounded-2xl bg-slate-900/95 hover:bg-slate-800 text-slate-100 border border-slate-700/90 shadow-xl backdrop-blur-md transition-colors cursor-pointer whitespace-nowrap"
          aria-expanded="false"
          aria-label="فتح لوحة تصفية الطبقات والخطوط"
        >
          <SlidersHorizontal className="w-4 h-4 text-orange-400 shrink-0" />
          <span className="text-xs font-bold">الطبقات والخطوط</span>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            {visibleRegularRoutesCount}/{regularActiveRoutes.length}
          </span>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="التحكم في طبقات الخريطة وتصفية الخطوط"
      className="absolute top-4 left-4 z-30 w-[calc(100vw-2rem)] max-w-[310px] sm:w-80 font-['Cairo',sans-serif]"
      dir="rtl"
    >
      <div className="bg-slate-900/95 border border-slate-700/80 rounded-2xl shadow-2xl backdrop-blur-md overflow-hidden text-slate-100 flex flex-col max-h-[calc(100vh-11rem)]">
        {/* Clean Header */}
        <div className="px-4 py-3 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-orange-400 shrink-0" />
            <h2 className="text-xs font-black text-white truncate">
              تصفية الطبقات والخطوط
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onSetAllRoutesVisible && !allRoutesSelected && (
              <button
                type="button"
                onClick={() => onSetAllRoutesVisible(true)}
                className="px-2 py-1 rounded-lg text-[11px] font-bold text-cyan-300 hover:text-cyan-200 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                إظهار الكل
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="p-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title="طي القائمة لتوسيع مساحة الخريطة"
              aria-expanded="true"
              aria-label="طي لوحة الطبقات"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean Segmented Tabs */}
        <div className="px-3 pt-2.5 pb-2 border-b border-slate-800/80 bg-slate-950/40 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('layers')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'layers'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              الطبقات
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('fleet')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'fleet'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              الأسطول ({buses.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('explore')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'explore'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              المحطات ({stations.length})
            </button>
          </div>
        </div>

        {/* Scrollable Panel Body */}
        <div className="p-4 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs">
          {activeTab === 'layers' ? (
            <>
              {/* Section 1: Map Layers Toggle Switches */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                  <span>طبقات الخريطة</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {enabledLayerSwitches}/{totalLayerSwitches} مفعّلة
                  </span>
                </div>

                {/* Live Buses Layer Toggle */}
                {onToggleBusesLayer && (
                  <label
                    className={`flex items-center justify-between gap-3 p-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                      showBusesLayer
                        ? 'bg-emerald-950/30 border-emerald-700/60 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={showBusesLayer}
                      onChange={onToggleBusesLayer}
                      className="sr-only"
                    />
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          showBusesLayer
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        <Bus className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs truncate">
                          طبقة الحافلات الحية
                        </div>
                        <div className="text-[10px] text-slate-400 truncate font-mono tabular-nums">
                          {buses.length} حافلة • {delayedBusesCount} تنبيه اقتراب
                        </div>
                      </div>
                    </div>

                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        showBusesLayer ? 'bg-emerald-600' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                          showBusesLayer ? '-translate-x-4' : '-translate-x-1'
                        }`}
                      />
                    </span>
                  </label>
                )}

                {/* Black Spots / Congestion Points Layer Toggle */}
                {onToggleBlackSpotsLayer && (
                  <label
                    className={`flex items-center justify-between gap-3 p-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                      showBlackSpotsLayer
                        ? 'bg-red-950/30 border-red-700/60 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={showBlackSpotsLayer}
                      onChange={onToggleBlackSpotsLayer}
                      className="sr-only"
                    />
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          showBlackSpotsLayer
                            ? 'bg-red-500/20 text-red-400'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs truncate">
                          طبقة النقاط السوداء
                        </div>
                        <div className="text-[10px] text-slate-400 truncate font-mono tabular-nums">
                          {blackSpotsCount} نقطة ازدحام نشطة
                        </div>
                      </div>
                    </div>

                    {/* Switch Control */}
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        showBlackSpotsLayer ? 'bg-red-600' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                          showBlackSpotsLayer ? '-translate-x-4' : '-translate-x-1'
                        }`}
                      />
                    </span>
                  </label>
                )}

                {/* Ordinary Stations Layer Toggle */}
                {onToggleStationsLayer && (
                  <label
                    className={`flex items-center justify-between gap-3 p-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                      showStationsLayer
                        ? 'bg-slate-950/80 border-slate-700 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={showStationsLayer}
                      onChange={onToggleStationsLayer}
                      className="sr-only"
                    />
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          showStationsLayer
                            ? 'bg-cyan-500/15 text-cyan-400'
                            : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs truncate">
                          طبقة محطات التوقف
                        </div>
                        <div className="text-[10px] text-slate-400 truncate font-mono tabular-nums">
                          {stations.length} محطة حضرية
                        </div>
                      </div>
                    </div>

                    {/* Switch Control */}
                    <span
                      aria-hidden="true"
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        showStationsLayer ? 'bg-cyan-600' : 'bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                          showStationsLayer ? '-translate-x-4' : '-translate-x-1'
                        }`}
                      />
                    </span>
                  </label>
                )}
              </div>

              {/* Section 2: Individual Bus Line Checkboxes */}
              <div className="space-y-2 pt-3 border-t border-slate-800/80">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                    <Bus className="w-3.5 h-3.5 text-slate-400" />
                    <span>تصفية خطوط النقل الحضري</span>
                  </div>
                  {onSetAllRoutesVisible && (
                    <div className="flex items-center gap-2 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => onSetAllRoutesVisible(true)}
                        className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                      >
                        الكل
                      </button>
                      <span className="text-slate-700">/</span>
                      <button
                        type="button"
                        onClick={() => onSetAllRoutesVisible(false)}
                        className="text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        إخفاء
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  {regularActiveRoutes.map((route) => {
                    const isChecked = visibleRoutes.includes(route.id);
                    const spotCount = getSpotCountForRoute(route.id);

                    return (
                      <label
                        key={route.id}
                        className={`flex items-center justify-between gap-2.5 p-2.5 min-h-[44px] rounded-xl border cursor-pointer transition-colors select-none ${
                          isChecked
                            ? 'bg-slate-950/90 border-slate-700 text-white hover:border-slate-600'
                            : 'bg-slate-950/40 border-slate-800/60 text-slate-400 hover:bg-slate-950/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleRoute(route.id)}
                          className="sr-only"
                        />

                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {/* Custom Checkbox Indicator */}
                          <span
                            aria-hidden="true"
                            className={`w-4 h-4 rounded flex items-center justify-center border transition-colors shrink-0 ${
                              isChecked
                                ? 'border-transparent text-white'
                                : 'border-slate-600 bg-slate-900'
                            }`}
                            style={{
                              backgroundColor: isChecked ? route.color : undefined,
                            }}
                          >
                            {isChecked && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>

                          {/* Line Details */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-1 rounded-full shrink-0"
                                style={{ backgroundColor: route.color }}
                              />
                              <span className="font-bold text-xs truncate">
                                {route.code}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              {route.nameAr}
                            </div>
                          </div>
                        </div>

                        {/* Metadata & Switch */}
                        <div className="flex items-center gap-2 shrink-0">
                          {spotCount > 0 && (
                            <span className="text-[10px] font-mono tabular-nums text-slate-400">
                              {spotCount} نقطة
                            </span>
                          )}
                          <span
                            aria-hidden="true"
                            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                              isChecked ? 'bg-emerald-600' : 'bg-slate-700'
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                                isChecked ? '-translate-x-3.5' : '-translate-x-0.5'
                              }`}
                            />
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Compact Intervention Quick Status */}
              <div className="pt-3 border-t border-slate-800/80">
                <div
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                    isIntervened
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                      : 'bg-red-950/35 border-red-700/50 text-red-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isIntervened ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-[11px] truncate">
                        {isIntervened
                          ? 'تم التدخل بنجاح'
                          : `نقطة حرجة: ${primaryQuickSpot?.stationNameAr || 'محور صالح نزار'}`}
                      </div>
                      <div className="text-[10px] text-slate-300 truncate">
                        {isIntervened
                          ? 'استقرار التدفق (30%)'
                          : `اكتظاظ ${primaryQuickSpot?.congestionRate ?? 94}%${
                              primaryQuickSpot?.levelOfService
                                ? ` · ${primaryQuickSpot.levelOfService}`
                                : ''
                            }`}
                      </div>
                    </div>
                  </div>

                  {isIntervened ? (
                    <button
                      type="button"
                      onClick={onResetIntervention}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer shrink-0"
                      title="إعادة ضبط المحاكاة"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenReliefModal}
                      className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      تنفيذ التدخل
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : activeTab === 'fleet' ? (
            <>
              {/* Live Fleet Monitoring Tab */}
              <div className="flex items-center justify-between gap-2 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div className="flex items-center gap-2">
                  <Bus className="w-4 h-4 text-emerald-400" />
                  <span className="text-[11px] font-bold text-slate-200">
                    حافلات ETUSB النشطة ({buses.length})
                  </span>
                </div>
                {delayedBusesCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold">
                    {delayedBusesCount} قرب نقطة سوداء
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold">
                    تدفق مستقر
                  </span>
                )}
              </div>

              <div className="space-y-1.5 max-h-[340px] overflow-y-auto custom-scrollbar pr-0.5">
                {buses.map((bus) => {
                  const hasAlert = Boolean(bus.proximityAlert);
                  return (
                    <button
                      key={bus.id}
                      type="button"
                      onClick={() => onFocusBus?.(bus.id)}
                      className={`w-full text-right p-2.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                        hasAlert
                          ? 'bg-amber-950/30 border-amber-600/60 hover:bg-amber-950/50'
                          : 'bg-slate-950/70 border-slate-800 hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: bus.color || '#38BDF8' }}
                          />
                          <span className="font-mono font-black text-[11px] text-white truncate">
                            {bus.code}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-bold shrink-0 ${
                            hasAlert ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          {bus.speedKmH} كم/س · {bus.loadPercentage}%
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                        <span className="truncate">
                          التالية: <strong>{bus.nextStationAr}</strong>
                        </span>
                        {bus.etaNextStationMinutes !== undefined && (
                          <span className="font-mono text-cyan-300 shrink-0">
                            {bus.etaNextStationMinutes} د
                          </span>
                        )}
                      </div>

                      {bus.proximityAlert && (
                        <div className="text-[10px] text-amber-300 truncate">
                          ⚠️ {bus.proximityAlert.nameAr} (+{bus.proximityAlert.expectedDelayMinutes}د)
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              {/* Explore Tab: Rush Hour Simulation + Stations + BETUR Spots */}
              <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flame
                    className={`w-4 h-4 ${
                      isRushHourBoosted ? 'text-red-500' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-[11px] font-bold text-slate-300">
                    محاكاة ذروة المساء
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onTriggerRushHour}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    isRushHourBoosted
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  {isRushHourBoosted ? 'ذروة نشطة' : 'تفعيل الذروة'}
                </button>
              </div>

              {/* BETUR Black Spots Quick-Jump */}
              {activeBeturSpots.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-slate-300 mb-2 flex items-center justify-between gap-1">
                    <span>النقاط السوداء (BETUR)</span>
                    <div className="flex items-center gap-0.5 bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setLineFilter('all')}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          lineFilter === 'all'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400'
                        }`}
                      >
                        الكل
                      </button>
                      <button
                        type="button"
                        onClick={() => setLineFilter('03')}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          lineFilter === '03'
                            ? 'bg-red-500 text-white'
                            : 'text-slate-400'
                        }`}
                      >
                        03
                      </button>
                      <button
                        type="button"
                        onClick={() => setLineFilter('04')}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          lineFilter === '04'
                            ? 'bg-purple-500 text-white'
                            : 'text-slate-400'
                        }`}
                      >
                        04
                      </button>
                      <button
                        type="button"
                        onClick={() => setLineFilter('08')}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          lineFilter === '08'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400'
                        }`}
                      >
                        08
                      </button>
                      <button
                        type="button"
                        onClick={() => setLineFilter('09')}
                        className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                          lineFilter === '09'
                            ? 'bg-pink-500 text-white'
                            : 'text-slate-400'
                        }`}
                      >
                        09
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-h-44 overflow-y-auto custom-scrollbar pr-0.5">
                    {filteredLineSpots.map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => handleTestProximity(sp)}
                        className="w-full text-right p-2 rounded-xl border bg-red-950/25 border-red-800/50 hover:bg-red-900/40 cursor-pointer transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-bold text-[11px] text-white truncate">
                            {sp.stationNameAr}
                          </span>
                          <span className="text-[10px] font-mono tabular-nums text-red-400 font-bold shrink-0">
                            {sp.congestionRate}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] gap-1.5">
                          <span className="text-amber-300/90 truncate">
                            {sp.congestionTypeAr || 'تصنيف BETUR'} · خط {(sp.busLines || []).join('/')}
                          </span>
                          <span className="text-cyan-300 flex items-center gap-0.5 font-bold shrink-0">
                            <Navigation className="w-2.5 h-2.5" />
                            <span>+{sp.estimatedDelayMinutes}د</span>
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Major Stations List */}
              <div>
                <div className="text-[11px] font-bold text-slate-400 mb-2 flex items-center justify-between">
                  <span>محطات باتنة الرئيسية</span>
                  <span className="text-[10px] font-mono tabular-nums">
                    {stations.length} محطة
                  </span>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto custom-scrollbar pr-0.5">
                  {stations.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onFocusStation(st.id)}
                      className={`w-full text-right p-2 rounded-xl border flex items-center justify-between cursor-pointer transition-colors ${
                        st.isBlackSpot && st.congestionRate > 30
                          ? 'bg-red-950/35 border-red-800/60 hover:bg-red-900/45 text-red-200'
                          : 'bg-slate-950/60 border-slate-800 hover:bg-slate-800/70 text-slate-200'
                      }`}
                    >
                      <span className="font-bold truncate text-[11px]">
                        {st.nameAr}
                      </span>
                      <span
                        className={`text-[10px] font-mono tabular-nums shrink-0 ${
                          st.isBlackSpot && st.congestionRate > 30
                            ? 'text-red-400 font-bold'
                            : 'text-slate-400'
                        }`}
                      >
                        {st.congestionRate}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
};
