import React, { useState } from 'react';
import {
  AlertTriangle,
  Users,
  Clock,
  Activity,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  ChevronUp,
  ChevronDown,
  Zap,
  RotateCcw,
  ShieldCheck,
  MapPin
} from 'lucide-react';
import { BlackSpotAlert } from '../types/transit';

interface BlackSpotAlertCardProps {
  alert: BlackSpotAlert;
  onOpenRecommendation: () => void;
  onFocusStation: () => void;
  onApplyIntervention: () => void;
  onResetIntervention: () => void;
}

export const BlackSpotAlertCard: React.FC<BlackSpotAlertCardProps> = ({
  alert,
  onOpenRecommendation,
  onFocusStation,
  onApplyIntervention,
  onResetIntervention,
}) => {
  // Collapsed by default for a clean, professional view of the map
  const [isExpanded, setIsExpanded] = useState(false);

  const baselineRate = alert.baselineCongestionRate ?? alert.congestionRate;
  const baselineWaiting = alert.baselineWaitingPassengers ?? alert.waitingPassengers;
  const congestionDrop = Math.max(0, baselineRate - alert.congestionRate);
  const clearedPassengers = Math.max(0, baselineWaiting - alert.waitingPassengers);

  return (
    <aside
      aria-label="تنبيه النقطة السوداء ونقطة الازدحام"
      className="fixed bottom-3 left-3 right-3 md:left-auto md:right-8 md:w-[620px] z-50 transition-all duration-300 ease-in-out font-['Cairo',sans-serif]"
    >
      {/* 
        Case 1: Compact Sticky Bottom Banner (Clean, Professional & Non-intrusive)
      */}
      {!isExpanded ? (
        <div
          onClick={() => setIsExpanded(true)}
          className={`group flex items-center justify-between px-4 py-2.5 rounded-2xl border-2 shadow-2xl backdrop-blur-xl cursor-pointer transition-all duration-300 hover:scale-[1.01] ${
            alert.isMitigated
              ? 'bg-slate-900/95 border-emerald-500/80 shadow-emerald-950/60 text-emerald-200'
              : 'bg-slate-950/95 border-red-500/90 shadow-red-950/80 ring-1 ring-orange-500/40 text-white'
          }`}
        >
          {/* Status Icon & Title */}
          <div className="flex items-center gap-3 min-w-0 pr-1 flex-1">
            <div
              className={`relative flex items-center justify-center w-8 h-8 rounded-xl shrink-0 ${
                alert.isMitigated
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                  : 'bg-gradient-to-tr from-red-600 to-orange-500 text-white shadow-md shadow-red-600/40'
              }`}
            >
              {!alert.isMitigated && (
                <span className="absolute -inset-1 rounded-xl bg-red-500/30 animate-ping" />
              )}
              {alert.isMitigated ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
            </div>

            <div className="truncate">
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[9px] font-black px-1.5 py-0.2 rounded-md ${
                    alert.isMitigated
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-red-500/20 text-red-400 border border-red-500/30'
                  }`}
                >
                  {alert.isMitigated ? 'تم معالجة النقطة السوداء' : 'نقطة سوداء معلنة'}
                </span>
                <span className="text-[11px] text-slate-300 font-bold truncate">
                  {alert.stationNameAr}
                </span>
              </div>
              <h4 className="text-xs sm:text-sm font-black text-white truncate mt-0.5">
                {alert.isMitigated
                  ? `تم التدخل بنجاح: وصول حافلة الدعم ومعالجة النقطة السوداء في ${alert.stationNameAr}`
                  : alert.alertTitleAr}
              </h4>
            </div>
          </div>

          {/* Quick Metrics & Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-slate-900/90 px-2.5 py-1 rounded-xl border border-slate-700/80 text-[11px] font-mono">
              <span className="text-slate-400 hidden xs:inline">الاكتظاظ:</span>
              <span
                className={`font-black ${
                  alert.isMitigated
                    ? 'text-emerald-400'
                    : 'text-red-400'
                }`}
              >
                {alert.congestionRate}%
              </span>
            </div>

            {!alert.isMitigated ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onApplyIntervention();
                }}
                className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-red-600 to-orange-600 hover:from-red-500 hover:to-orange-500 text-white text-[11px] sm:text-xs font-black shadow-md shadow-orange-600/30 transition-all cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>تنفيذ التدخل</span>
              </button>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onResetIntervention();
                }}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors"
                title="إعادة ضبط المحاكاة"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Expand Toggle Button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsExpanded(true);
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 hover:text-white border border-slate-700 text-xs font-bold transition-all group cursor-pointer"
              title="عرض التفاصيل الكاملة"
            >
              <span>تفاصيل</span>
              <ChevronUp className="w-4 h-4 text-orange-400 group-hover:-translate-y-0.5 transition-transform" />
            </button>
          </div>
        </div>
      ) : (
        /* 
          Case 2: Full Detailed Card (Clean, Scrollable & Professional)
        */
        <div
          className={`relative flex flex-col max-h-[82vh] overflow-hidden rounded-3xl border-2 shadow-2xl backdrop-blur-xl transition-all duration-300 ease-in-out ${
            alert.isMitigated
              ? 'bg-slate-900/95 border-emerald-500/80 shadow-emerald-950/50'
              : 'bg-slate-950/95 border-red-500/90 shadow-red-950/60 ring-1 ring-orange-500/30'
          }`}
        >
          {/* Top Glowing Ambient Bar */}
          <div
            className={`h-1.5 w-full shrink-0 ${
              alert.isMitigated
                ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-600'
                : 'bg-gradient-to-r from-red-600 via-orange-500 to-amber-500 animate-pulse'
            }`}
          />

          {/* Scrollable Card Body */}
          <div className="p-4 sm:p-5 overflow-y-auto custom-scrollbar flex-1 space-y-3.5">
            {/* Header row */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`relative flex items-center justify-center w-11 h-11 rounded-2xl shrink-0 ${
                    alert.isMitigated
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                      : 'bg-gradient-to-tr from-red-600 to-orange-500 text-white shadow-lg shadow-red-600/30'
                  }`}
                >
                  {!alert.isMitigated && (
                    <span className="absolute -inset-1 rounded-2xl bg-red-500/30 animate-ping" />
                  )}
                  {alert.isMitigated ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : (
                    <AlertTriangle className="w-6 h-6 animate-bounce" />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black tracking-wide ${
                        alert.isMitigated
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-red-500/20 text-red-400 border border-red-500/40 animate-pulse'
                      }`}
                    >
                      {alert.isMitigated ? 'تم التدخل بنجاح' : 'نظام IoT للإنذار المبكر'}
                    </span>
                    <span className="text-xs text-slate-400 font-semibold">
                      ولاية باتنة • {alert.stationNameAr}
                    </span>
                    <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded-md font-mono">
                      {alert.detectedTimeAr}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-black text-white mt-1 leading-snug">
                    {alert.alertTitleAr}
                  </h3>
                </div>
              </div>

              {/* Action Buttons: Reset & Collapse */}
              <div className="flex items-center gap-1.5 shrink-0">
                {alert.isMitigated && (
                  <button
                    onClick={onResetIntervention}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition-colors text-xs"
                    title="إعادة ضبط الحالة الأولية"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إعادة ضبط</span>
                  </button>
                )}

                <button
                  onClick={() => setIsExpanded(false)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 transition-all text-xs font-bold"
                  title="طي البطاقة إلى شريط سفلي نحيف"
                >
                  <span>طي للشريط</span>
                  <ChevronDown className="w-4 h-4 text-orange-400" />
                </button>
              </div>
            </div>

            {/* Clear Success Intervention Notification Banner ("تم التدخل بنجاح") */}
            {alert.isMitigated ? (
              <div className="p-3.5 bg-gradient-to-r from-emerald-950/80 via-slate-900 to-teal-950/80 border border-emerald-500/60 rounded-2xl shadow-lg flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-emerald-300">
                      تم التدخل بنجاح: وصول حافلة الدعم وتفريغ الركاب في {alert.stationNameAr}
                    </h4>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      {clearedPassengers > 0
                        ? `تم تفعيل المسار الالتفافي السريع وتفريغ ${clearedPassengers} راكباً واستعادة التردد الطبيعي للخطوط الحضرية.`
                        : 'تم تفعيل المسار الالتفافي السريع واستعادة التردد الطبيعي للخطوط الحضرية.'}
                    </p>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-950 px-2 py-1 rounded-lg border border-emerald-700/50 shrink-0">
                  حل مكتمل 100%
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-300 pr-14 leading-relaxed">
                {alert.alertSubtitleAr}
              </p>
            )}

            {/* Key Metrics Grid:
                - Congestion Rate (85% -> 22%)
                - Waiting Passengers (~120 -> 24)
                - Estimated Delay (+20 mins -> +2 mins)
            */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {/* Metric 1: Congestion Rate */}
              <div
                className={`p-3 rounded-2xl border transition-all ${
                  alert.isMitigated
                    ? 'bg-emerald-950/30 border-emerald-800/40'
                    : 'bg-red-950/40 border-red-800/50'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="flex items-center gap-1 font-semibold text-[11px]">
                    <Activity className="w-3.5 h-3.5 text-red-400" />
                    معدل الاكتظاظ
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">APC IoT</span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    className={`text-2xl sm:text-3xl font-black tracking-tight font-mono ${
                      alert.isMitigated ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {alert.congestionRate}%
                  </span>
                  {alert.isMitigated && congestionDrop > 0 && (
                    <span className="text-[10px] font-mono text-emerald-400">(-{congestionDrop}%)</span>
                  )}
                </div>
                <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      alert.isMitigated ? 'bg-emerald-500' : 'bg-red-500 animate-pulse'
                    }`}
                    style={{ width: `${alert.congestionRate}%` }}
                  />
                </div>
              </div>

              {/* Metric 2: Waiting Passengers */}
              <div
                className={`p-3 rounded-2xl border transition-all ${
                  alert.isMitigated
                    ? 'bg-slate-900 border-slate-800'
                    : 'bg-orange-950/40 border-orange-800/50'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="flex items-center gap-1 font-semibold text-[11px]">
                    <Users className="w-3.5 h-3.5 text-orange-400" />
                    المسافرون العالقون
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">CCTV</span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    className={`text-2xl sm:text-3xl font-black tracking-tight font-mono ${
                      alert.isMitigated ? 'text-emerald-400' : 'text-orange-300'
                    }`}
                  >
                    ~{alert.waitingPassengers}
                  </span>
                  <span className="text-xs text-slate-400">شخص</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-1 truncate font-sans">
                  {alert.isMitigated ? 'تدفق ركاب طبيعي' : alert.congestionTypeAr || 'تراكم كثيف للركاب'}
                </div>
              </div>

              {/* Metric 3: Estimated Delay */}
              <div
                className={`p-3 rounded-2xl border transition-all ${
                  alert.isMitigated
                    ? 'bg-slate-900 border-slate-800'
                    : 'bg-amber-950/40 border-amber-800/50'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="flex items-center gap-1 font-semibold text-[11px]">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    التأخير المقدر
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">GPS ETA</span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span
                    className={`text-2xl sm:text-3xl font-black tracking-tight font-mono ${
                      alert.isMitigated ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    +{alert.estimatedDelayMinutes}
                  </span>
                  <span className="text-xs text-slate-400">دقيقة</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-1 truncate font-sans">
                  {alert.isMitigated ? 'تقاطر منتظم' : 'تأخر الحافلات'}
                </div>
              </div>
            </div>

            {/* Action Row - Automated Recommendation Button */}
            <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-400 w-full sm:w-auto">
                <Zap className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
                <span>
                  موقع النقطة: <strong>{alert.stationNameAr}</strong> (ولاية باتنة)
                </span>
              </div>

              {/* Suggest Route Reroute / Add Relief Bus Button */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={() => {
                    onFocusStation();
                    setIsExpanded(false);
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors border border-slate-700 shrink-0 flex items-center gap-1.5 cursor-pointer"
                  title="تحديد المحطة على الخريطة الحية وطي البطاقة"
                >
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  <span>تحديد بالخريطة</span>
                </button>

                <button
                  onClick={onOpenRecommendation}
                  className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white transition-all shadow-lg cursor-pointer ${
                    alert.isMitigated
                      ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30'
                      : 'bg-gradient-to-r from-red-600 via-orange-600 to-amber-600 hover:from-red-500 hover:to-orange-500 shadow-orange-600/30'
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-amber-200" />
                  <span>
                    {alert.isMitigated
                      ? 'عرض تفاصيل التدخل وتقرير الأداء'
                      : 'اقتراح مسار بديل وإرسال حافلة دعم'}
                  </span>
                  <ArrowRight className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
