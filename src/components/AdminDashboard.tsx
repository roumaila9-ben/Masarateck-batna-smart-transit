import React, { useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  Cpu,
  AlertOctagon,
  Bus,
  Users,
  Clock,
  Radio,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Camera,
  Sparkles,
  MapPin,
  Navigation,
  Code2,
  Copy,
  Check,
} from 'lucide-react';
import { BlackSpotAlert, IoTSummary, PeakHourData } from '../types/transit';
import { LINE_09_10_BLACK_SPOTS_JSON } from '../data/batnaTransitData';
import line0910JsonDataset from '../data/batnaLine0910BlackSpots.json';
import {
  checkBlackSpotProximityAndDelay,
  estimateLineTotalDelay,
  filterActiveBlackSpots,
} from '../utils/blackSpotProximity';

interface AdminDashboardProps {
  blackSpots: BlackSpotAlert[];
  peakHours: PeakHourData[];
  iotStats: IoTSummary;
  onNavigateToMap: (stationId?: string) => void;
  onOpenReliefModal: (spot: BlackSpotAlert) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  blackSpots,
  peakHours,
  iotStats,
  onNavigateToMap,
  onOpenReliefModal,
}) => {
  const [selectedHour, setSelectedHour] = useState<PeakHourData | null>(peakHours[2]); // 07:30 peak
  const [filterSeverity, setFilterSeverity] = useState<'all' | 'critical' | '03' | '04' | '08' | '09'>('all');

  // Proximity Alert & Delay Simulator state (Lines 03, 04, 08, 09 BETUR)
  const [simSpotId, setSimSpotId] = useState<string>(LINE_09_10_BLACK_SPOTS_JSON[0]?.id || 'bs-01-od-gare-arar');
  const [simOffsetMeters, setSimOffsetMeters] = useState<number>(110);
  const [simLine, setSimLine] = useState<'all' | '03' | '04' | '08' | '09'>('all');
  const [simPeakHour, setSimPeakHour] = useState<boolean>(true);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);

  const activeBlackSpots = filterActiveBlackSpots(blackSpots);
  const selectedSimSpot =
    LINE_09_10_BLACK_SPOTS_JSON.find((s) => s.id === simSpotId) ||
    LINE_09_10_BLACK_SPOTS_JSON[0];

  // Shift latitude slightly (~111,111m per degree) to test proximity distance dynamically
  const simulatedBusCoords: [number, number] = [
    selectedSimSpot.coords[0] + simOffsetMeters / 111111,
    selectedSimSpot.coords[1],
  ];

  const proximityResult = checkBlackSpotProximityAndDelay({
    currentCoords: simulatedBusCoords,
    busLine: simLine,
    blackSpots: activeBlackSpots,
    forcePeakHour: simPeakHour,
  });

  const line03Summary = estimateLineTotalDelay('03', activeBlackSpots, simPeakHour);
  const line04Summary = estimateLineTotalDelay('04', activeBlackSpots, simPeakHour);
  const line08Summary = estimateLineTotalDelay('08', activeBlackSpots, simPeakHour);
  const line09Summary = estimateLineTotalDelay('09', activeBlackSpots, simPeakHour);
  const topCongestedSpot =
    [...activeBlackSpots].sort((a, b) => b.congestionRate - a.congestionRate)[0] ||
    activeBlackSpots[0];
  const urgentDispatchSpot =
    [...activeBlackSpots]
      .filter((b) => !b.isMitigated)
      .sort((a, b) => b.congestionRate - a.congestionRate)[0] || topCongestedSpot;

  const handleCopyJson = () => {
    try {
      navigator.clipboard?.writeText(JSON.stringify(line0910JsonDataset, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2500);
    } catch {
      // ignore
    }
  };

  const filteredSpots = activeBlackSpots.filter((s) => {
    if (filterSeverity === 'all') return true;
    if (filterSeverity === 'critical') return s.severity === 'critical';
    return (s.busLines || []).includes(filterSeverity);
  });

  const maxDemand = Math.max(...peakHours.map((p) => Math.max(p.passengerDemand, p.busCapacity)));

  return (
    <div className="w-full min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6 lg:p-8 font-['Cairo',sans-serif]" dir="rtl">
      {/* Top Banner / Breadcrumb */}
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400 mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>مديرية النقل لولاية باتنة • غرفة العمليات والمراقبة المركزية</span>
              <span className="text-slate-600">|</span>
              <span className="text-slate-400 font-mono">IoT v2.4 Live Telemetry</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              لوحة تحكم النقل الحضري وإدارة المحطات الحرجة ونقاط الازدحام (Masarateck Batna)
            </h1>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onNavigateToMap()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs sm:text-sm font-bold transition-all shadow"
            >
              <Eye className="w-4 h-4 text-emerald-400" />
              <span>العودة إلى الخريطة التفاعلية</span>
            </button>

            <button
              onClick={() => urgentDispatchSpot && onOpenReliefModal(urgentDispatchSpot)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white text-xs sm:text-sm font-black transition-all shadow-lg shadow-orange-600/30 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>إرسال حافلة دعم طارئة</span>
            </button>
          </div>
        </div>

        {/* Global KPIs Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Card 1: Active IoT Devices */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-slate-700 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400">مستشعرات IoT النشطة</span>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                <Radio className="w-4 h-4 animate-pulse" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                {iotStats.onlineDevices}
              </span>
              <span className="text-xs text-slate-400 font-mono">/ {iotStats.totalDevices} متصل</span>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>نسبة الاتصال: 97.3% (استجابة {iotStats.averageLatencyMs}ms)</span>
            </div>
          </div>

          {/* Card 2: Black Spots Status */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-slate-700 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400">النقاط السوداء المرصودة</span>
              <div className="w-8 h-8 rounded-lg bg-red-500/10 text-red-400 flex items-center justify-center">
                <AlertOctagon className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-red-400 font-mono">
                {blackSpots.filter((b) => !b.isMitigated).length}
              </span>
              <span className="text-xs text-slate-400">نقطة حرجة نشطة</span>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                أعلى بؤرة ضغط: {topCongestedSpot?.stationNameAr || 'محور عبد المجيد عبد الصمد'}
              </span>
            </div>
          </div>

          {/* Card 3: Active Municipal Fleet */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-slate-700 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400">أسطول الحافلات الحضري</span>
              <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center">
                <Bus className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                {iotStats.activeBusesGps}
              </span>
              <span className="text-xs text-slate-400 font-mono">/ 28 حافلة بالخدمة</span>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-blue-400">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>3 حافلات إغاثة متأهبة بمرآب كشيدة</span>
            </div>
          </div>

          {/* Card 4: Daily Passenger Flow */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 relative overflow-hidden group hover:border-slate-700 transition-colors">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400">إجمالي ركاب اليوم المقدر</span>
              <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-white font-mono">
                38,450
              </span>
              <span className="text-xs text-slate-400">راكب</span>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-purple-400">
              <Clock className="w-3.5 h-3.5" />
              <span>معدل الالتزام بالمواعيد: 84.2%</span>
            </div>
          </div>
        </div>

        {/* Feature 1: Peak Hours Chart (ساعات الذروة) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-7 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-amber-500/10 text-amber-400">
                  <BarChart3 className="w-5 h-5" />
                </span>
                <h3 className="text-lg font-black text-white">
                  مخطط ساعات الذروة وتدفق الركاب عبر شبكة باتنة (Peak Hours Chart)
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                توزيع التدفق البشري المسجل بواسطة مستشعرات الركاب التلقائية (APC) مقارنة بالقدرة الاستيعابية
              </p>
            </div>

            {/* Legend */}
            <div className="flex items-center gap-4 text-xs font-semibold">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-red-500" />
                <span className="text-slate-300">طلب الركاب (الذروة)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-blue-500/60" />
                <span className="text-slate-400">السعة الاستيعابية المتاحة</span>
              </div>
            </div>
          </div>

          {/* Interactive Bar Chart Visualization */}
          <div className="h-64 sm:h-72 w-full flex items-end gap-2 sm:gap-4 pt-6 pb-2 px-2 border-b border-slate-800 overflow-x-auto">
            {peakHours.map((slot, index) => {
              const demandHeight = (slot.passengerDemand / maxDemand) * 100;
              const capacityHeight = (slot.busCapacity / maxDemand) * 100;
              const isSelected = selectedHour?.hour === slot.hour;

              return (
                <div
                  key={index}
                  onClick={() => setSelectedHour(slot)}
                  className="flex-1 min-w-[48px] h-full flex flex-col items-center justify-end cursor-pointer group"
                >
                  <div className="relative w-full flex items-end justify-center gap-1 h-full">
                    {/* Bus Capacity Bar */}
                    <div
                      className="w-2.5 sm:w-3 bg-blue-600/40 hover:bg-blue-600/60 rounded-t transition-all"
                      style={{ height: `${capacityHeight}%` }}
                      title={`السعة: ${slot.busCapacity} راكب`}
                    />

                    {/* Passenger Demand Bar */}
                    <div
                      className={`w-3 sm:w-4 rounded-t transition-all ${
                        slot.isPeak
                          ? 'bg-gradient-to-t from-red-600 to-orange-500 group-hover:from-red-500 group-hover:to-orange-400 shadow-md shadow-red-950'
                          : 'bg-emerald-500/60 hover:bg-emerald-400'
                      } ${isSelected ? 'ring-2 ring-white scale-105' : ''}`}
                      style={{ height: `${demandHeight}%` }}
                      title={`الطلب: ${slot.passengerDemand} راكب`}
                    />

                    {/* Peak badge on highest hours */}
                    {slot.isPeak && (
                      <span className="absolute -top-6 text-[10px] font-bold text-red-400 bg-red-950/80 px-1 py-0.5 rounded border border-red-800/40">
                        {slot.congestionLevel}%
                      </span>
                    )}
                  </div>

                  {/* Hour label */}
                  <div className="mt-3 text-center">
                    <span className={`text-[11px] block font-mono ${isSelected ? 'text-white font-bold' : 'text-slate-400'}`}>
                      {slot.hour}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Hour Details Callout */}
          {selectedHour && (
            <div className="mt-4 p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm ${
                  selectedHour.isPeak ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-slate-800 text-slate-300'
                }`}>
                  {selectedHour.hour}
                </div>
                <div>
                  <div className="text-xs font-bold text-white">
                    تحليل فترة: {selectedHour.hourAr} {selectedHour.isPeak && '(ساعة ذروة حرجة)'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    الطلب المقدر: <strong className="text-white">{selectedHour.passengerDemand}</strong> راكب • السعة المشغلة: <strong className="text-white">{selectedHour.busCapacity}</strong> مقعد • نسبة الاكتظاظ: <strong className={selectedHour.congestionLevel > 80 ? 'text-red-400' : 'text-emerald-400'}>{selectedHour.congestionLevel}%</strong>
                  </div>
                </div>
              </div>

              {selectedHour.isPeak && (
                <div className="text-xs font-semibold text-amber-300 bg-amber-950/60 border border-amber-600/40 px-3 py-1.5 rounded-xl">
                  توصية النظام: تشغيل حافلات التدخل السريع R-09 عند المحاور المركزية
                </div>
              )}
            </div>
          )}
        </div>

        {/* Feature 2 & 3: Active IoT Sensors Status & Black Spots Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Active IoT Sensors Status (1 Column) */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Cpu className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-black text-white">
                  أجهزة الاستشعار الذكية (IoT Status)
                </h3>
              </div>
              <span className="text-[11px] font-mono bg-emerald-500/10 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/20">
                100% مستقرة
              </span>
            </div>

            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              تعتمد شبكة "مساراتك" على أجهزة استشعار متطورة مثبتة في الحافلات ومحطات التوقف لولاية باتنة.
            </p>

            {/* IoT Sensor Devices Grid */}
            <div className="space-y-3 flex-1">
              {/* Item 1: GPS Trackers */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center">
                    <Bus className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">أجهزة التتبع عبر الأقمار (GPS Tracker)</div>
                    <div className="text-[10px] text-slate-400">تحديث اللحظي كل ثانيتين</div>
                  </div>
                </div>
                <div className="text-left font-mono">
                  <span className="text-xs font-bold text-emerald-400">24/24 نشط</span>
                </div>
              </div>

              {/* Item 2: APC Passenger Counters */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-orange-500/10 text-orange-400 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">مستشعرات عد الركاب التلقائي (APC)</div>
                    <div className="text-[10px] text-slate-400">أشعة تحت حمراء ثنائية العدسة</div>
                  </div>
                </div>
                <div className="text-left font-mono">
                  <span className="text-xs font-bold text-emerald-400">{iotStats.apcSensorsOnline}/44 نشط</span>
                </div>
              </div>

              {/* Item 3: Smart Density Cameras */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center">
                    <Camera className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">كاميرات قياس الكثافة (CV Density)</div>
                    <div className="text-[10px] text-slate-400">رصد تقاطعات الخطوط 03 و04 و08 و09</div>
                  </div>
                </div>
                <div className="text-left font-mono">
                  <span className="text-xs font-bold text-emerald-400">{iotStats.smartCamerasOnline}/18 متصل</span>
                </div>
              </div>

              {/* Item 4: LoRaWAN Gateway */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                    <Radio className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">بوابات شبكة لورا (LoRaWAN Gateways)</div>
                    <div className="text-[10px] text-slate-400">تغطية تضاريس الأوراس وباتنة</div>
                  </div>
                </div>
                <div className="text-left font-mono">
                  <span className="text-xs font-bold text-emerald-400">{iotStats.loraGatewaysActive}/8 نشط</span>
                </div>
              </div>
            </div>

            {/* Signal & Ping Status */}
            <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between font-mono">
              <span>متوسط زمن الاستجابة (Latency): {iotStats.averageLatencyMs}ms</span>
              <span className="text-emerald-400">Packet Loss: 0.1%</span>
            </div>
          </div>

          {/* Black Spots Summary (2 Columns) */}
          <div className="lg:col-span-2 bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 flex flex-col">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <AlertOctagon className="w-5 h-5 text-red-500" />
                  <h3 className="text-base font-black text-white">
                    ملخص المحطات الحرجة ونقاط الازدحام (Critical Congested Stations)
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  المحطات التي تسجل انقطاعاً في تدفق الحافلات أو اختناقاً تنبؤياً في أعداد الركاب
                </p>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                <button
                  onClick={() => setFilterSeverity('all')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterSeverity === 'all' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  الكل ({activeBlackSpots.length})
                </button>
                <button
                  onClick={() => setFilterSeverity('03')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterSeverity === '03' ? 'bg-red-500 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  الخط 03 ({activeBlackSpots.filter((s) => (s.busLines || []).includes('03')).length})
                </button>
                <button
                  onClick={() => setFilterSeverity('04')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterSeverity === '04' ? 'bg-purple-500 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  الخط 04 ({activeBlackSpots.filter((s) => (s.busLines || []).includes('04')).length})
                </button>
                <button
                  onClick={() => setFilterSeverity('08')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterSeverity === '08' ? 'bg-yellow-400 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  الخط 08 ({activeBlackSpots.filter((s) => (s.busLines || []).includes('08')).length})
                </button>
                <button
                  onClick={() => setFilterSeverity('09')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterSeverity === '09' ? 'bg-pink-500 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  الخط 09 ({activeBlackSpots.filter((s) => (s.busLines || []).includes('09')).length})
                </button>
                <button
                  onClick={() => setFilterSeverity('critical')}
                  className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    filterSeverity === 'critical' ? 'bg-red-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  حرجة جداً
                </button>
              </div>
            </div>

            {/* Black Spot List */}
            <div className="space-y-3 flex-1 overflow-y-auto max-h-[540px] pr-1 custom-scrollbar">
              {filteredSpots.map((spot) => (
                <div
                  key={spot.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    spot.isMitigated
                      ? 'bg-slate-950/60 border-emerald-800/40'
                      : spot.severity === 'critical'
                      ? 'bg-red-950/30 border-red-700/60 ring-1 ring-red-500/20'
                      : 'bg-slate-950/60 border-slate-800'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          spot.isMitigated
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : spot.severity === 'critical'
                            ? 'bg-red-500/20 text-red-400 animate-pulse'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}>
                          {spot.isMitigated ? 'تم معالجة النقطة السوداء' : spot.severity === 'critical' ? 'نقطة سوداء حرجة' : 'نقطة سوداء'}
                        </span>
                        {spot.busLines && spot.busLines.map((ln) => {
                          const badgeCls =
                            ln === '03'
                              ? 'bg-red-500/20 text-red-300 border-red-500/40'
                              : ln === '04'
                              ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                              : ln === '08'
                              ? 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40'
                              : 'bg-pink-500/20 text-pink-300 border-pink-500/40';
                          const officialCodeMap: Record<string, string> = {
                            '03': '053003',
                            '04': '053004',
                            '08': '053008',
                            '09': '053009',
                          };
                          return (
                            <span
                              key={ln}
                              className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${badgeCls}`}
                            >
                              الخط {ln}{officialCodeMap[ln] ? ` (${officialCodeMap[ln]})` : ''}
                            </span>
                          );
                        })}
                        {spot.congestionTypeAr && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            {spot.congestionTypeAr}
                          </span>
                        )}
                        {spot.beturCode && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            {spot.beturCode}{spot.levelOfService ? ` • ${spot.levelOfService}` : ''}
                          </span>
                        )}
                        <h4 className="text-sm font-black text-white">{spot.stationNameAr}</h4>
                        <span className="text-[11px] text-slate-400">({spot.detectedTimeAr})</span>
                      </div>

                      <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                        {spot.alertSubtitleAr || spot.alertTitleAr}
                      </p>

                      {spot.alternativeRouteAr && (
                        <div className="text-[11px] text-emerald-300/90 mt-1.5 bg-emerald-950/30 border border-emerald-800/40 rounded-xl px-2.5 py-1.5">
                          <strong>المسار البديل المقترح:</strong> {spot.alternativeRouteAr}
                        </div>
                      )}

                      {/* Micro Metrics */}
                      <div className="flex flex-wrap items-center gap-4 mt-3 text-xs font-mono">
                        <span className="text-slate-400">
                          الشدة بالذروة: <strong className={spot.congestionRate > 75 ? 'text-red-400' : 'text-emerald-400'}>{spot.congestionRate}%</strong>
                        </span>
                        {spot.levelOfService && (
                          <span className="text-slate-400">
                            مستوى الخدمة: <strong className="text-rose-300">{spot.levelOfService}</strong>
                          </span>
                        )}
                        <span className="text-slate-400">
                          تأخير متوقع: <strong className="text-amber-400">+{spot.estimatedDelayMinutes} د</strong>
                        </span>
                        {spot.alertRadiusMeters && (
                          <span className="text-slate-400">
                            نطاق التنبيه: <strong className="text-cyan-400">{spot.alertRadiusMeters}م</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex sm:flex-col items-center gap-2 shrink-0">
                      <button
                        onClick={() => onNavigateToMap(spot.stationId)}
                        className="w-full sm:w-auto px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                        title="تحديد النقطة السوداء بالخريطة الحية"
                      >
                        <MapPin className="w-3.5 h-3.5 text-amber-400" />
                        <span>تحديد بالخريطة</span>
                      </button>

                      {!spot.isMitigated && (
                        <button
                          onClick={() => onOpenReliefModal(spot)}
                          className="w-full sm:w-auto px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white shadow transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>إرسال دعم R-09</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Feature 4: Proximity Alert Engine (Lines 09/10 BETUR) + JSON Structure Viewer */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Proximity Alert & Delay Function Simulator */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/30">
                  <Navigation className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    محرك التنبيه عند الاقتراب ومعايير BETUR (الخطوط 03 - 04 - 08 - 09)
                  </h3>
                  <p className="text-xs text-slate-400">
                    اختبار فوري لدالة <code className="text-amber-300 font-mono">checkBlackSpotProximityAndDelay</code>
                  </p>
                </div>
              </div>
            </div>

            {/* Route Delay Totals (Lines 03, 04, 08, 09 BETUR) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-2xl bg-red-950/20 border border-red-500/30">
                <div className="flex items-center justify-between text-xs font-bold text-red-300">
                  <span>الخط 03 (053003 • لمباركية - حملة 03)</span>
                  <span className="font-mono">{line03Summary.spotsCount} نقاط</span>
                </div>
                <div className="mt-1.5 text-base font-black text-white font-mono">
                  +{line03Summary.estimatedTotalDelayMinutes} د تأخير • {line03Summary.beturCorridorLos}
                </div>
                <div className="text-[11px] text-slate-400">
                  متوسط شدة الذروة: {line03Summary.averagePeakSeverity}%
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-purple-950/20 border border-purple-500/30">
                <div className="flex items-center justify-between text-xs font-bold text-purple-300">
                  <span>الخط 04 (053004 • حملة 03 - بارك أفوراج)</span>
                  <span className="font-mono">{line04Summary.spotsCount} نقاط</span>
                </div>
                <div className="mt-1.5 text-base font-black text-white font-mono">
                  +{line04Summary.estimatedTotalDelayMinutes} د تأخير • {line04Summary.beturCorridorLos}
                </div>
                <div className="text-[11px] text-slate-400">
                  متوسط شدة الذروة: {line04Summary.averagePeakSeverity}%
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-yellow-950/20 border border-yellow-500/30">
                <div className="flex items-center justify-between text-xs font-bold text-yellow-300">
                  <span>الخط 08 (053008 • حملة 03 - حي الأخضر)</span>
                  <span className="font-mono">{line08Summary.spotsCount} نقاط</span>
                </div>
                <div className="mt-1.5 text-base font-black text-white font-mono">
                  +{line08Summary.estimatedTotalDelayMinutes} د تأخير • {line08Summary.beturCorridorLos}
                </div>
                <div className="text-[11px] text-slate-400">
                  متوسط شدة الذروة: {line08Summary.averagePeakSeverity}%
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-pink-950/20 border border-pink-500/30">
                <div className="flex items-center justify-between text-xs font-bold text-pink-300">
                  <span>الخط 09 (053009 • عرعار - تامشيط)</span>
                  <span className="font-mono">{line09Summary.spotsCount} نقاط</span>
                </div>
                <div className="mt-1.5 text-base font-black text-white font-mono">
                  +{line09Summary.estimatedTotalDelayMinutes} د تأخير • {line09Summary.beturCorridorLos}
                </div>
                <div className="text-[11px] text-slate-400">
                  متوسط شدة الذروة: {line09Summary.averagePeakSeverity}%
                </div>
              </div>
            </div>

            {/* Simulator Inputs */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 font-bold mb-1">
                  اختر النقطة السوداء لمحاكاة اقتراب الحافلة/المستخدم:
                </label>
                <select
                  value={simSpotId}
                  onChange={(e) => setSimSpotId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-bold"
                >
                  <optgroup label={`النقاط السوداء المعتمدة (${LINE_09_10_BLACK_SPOTS_JSON.length} نقاط) للخطوط (03 - 04 - 08 - 09) - معايير BETUR`}>
                    {LINE_09_10_BLACK_SPOTS_JSON.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.nameAr} (الخط {sp.busLines.join('/')} • {sp.levelOfService || sp.beturCode} • {sp.peakCongestionRate}% • +{sp.estimatedDelayMinutes}د)
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">
                    المسافة عن النقطة: <span className="text-cyan-400 font-mono">{simOffsetMeters} متر</span>
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={500}
                    step={10}
                    value={simOffsetMeters}
                    onChange={(e) => setSimOffsetMeters(Number(e.target.value))}
                    className="w-full accent-orange-500"
                  />
                </div>

                <div className="flex flex-col justify-between">
                  <label className="block text-slate-400 font-bold mb-1">حالة التوقيت والخط:</label>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSimPeakHour(!simPeakHour)}
                      className={`px-2.5 py-1.5 rounded-xl font-bold border transition-colors cursor-pointer ${
                        simPeakHour
                          ? 'bg-red-600/20 border-red-500/60 text-red-300'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {simPeakHour ? 'وقت الذروة' : 'خارج الذروة'}
                    </button>

                    <select
                      value={simLine}
                      onChange={(e) => setSimLine(e.target.value as 'all' | '03' | '04' | '08' | '09')}
                      className="bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-bold"
                    >
                      <option value="all">جميع الخطوط النشطة</option>
                      <option value="03">الخط 03 (053003)</option>
                      <option value="04">الخط 04 (053004)</option>
                      <option value="08">الخط 08 (053008)</option>
                      <option value="09">الخط 09 (053009)</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Proximity Output */}
            {proximityResult.closestAlert ? (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-red-950/60 via-slate-950 to-amber-950/50 border border-orange-500/60 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-black text-orange-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-400 animate-pulse" />
                    {proximityResult.closestAlert.status === 'inside_zone'
                      ? 'داخل منطقة الاختناق المروري'
                      : 'تنبيه اقتراب مبكر من نقطة سوداء'}
                    {proximityResult.closestAlert.beturCode && (
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                        {proximityResult.closestAlert.beturCode}
                      </span>
                    )}
                  </span>
                  <span className="text-xs font-mono font-bold text-amber-300 bg-slate-950 px-2.5 py-0.5 rounded-lg border border-amber-500/40">
                    +{proximityResult.closestAlert.expectedDelayMinutes} دقيقة تأخير متوقع
                  </span>
                </div>
                <p className="text-xs text-white font-bold leading-relaxed">
                  {proximityResult.closestAlert.driverAlertAr}
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {proximityResult.closestAlert.passengerAlertAr}
                </p>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/40 text-xs text-emerald-300 font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  المسار سالك حالياً — الحافلة خارج نطاق التنبيه للنقاط السوداء المحددة ({simOffsetMeters}م).
                </span>
              </div>
            )}
          </div>

          {/* JSON Structure Viewer */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 sm:p-6 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  <Code2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    هيكل البيانات المدمج (JSON Structure)
                  </h3>
                  <p className="text-xs text-slate-400">
                    {LINE_09_10_BLACK_SPOTS_JSON.length} نقاط سوداء للخطوط 03 (053003) و 04 (053004) و 08 (053008) و 09 (053009) وفق معايير BETUR
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg font-bold bg-cyan-600/20 text-cyan-300 border border-cyan-500/40 text-[11px]">
                  03 / 04 / 08 / 09 (BETUR)
                </span>

                <button
                  onClick={handleCopyJson}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                >
                  {copiedJson ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-300" />
                      <span>نسخ JSON</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre
              dir="ltr"
              className="flex-1 bg-slate-950 border border-slate-800 rounded-2xl p-4 text-[11px] font-mono text-emerald-300/90 overflow-auto max-h-[390px] custom-scrollbar text-left"
            >
              {JSON.stringify(line0910JsonDataset, null, 2)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
