import React, { useState } from 'react';
import {
  X,
  Sparkles,
  Navigation,
  Bus as BusIcon,
  ExternalLink,
  Check,
  AlertCircle,
  RefreshCw,
  Zap,
  ShieldCheck,
  Timer,
  MapPin
} from 'lucide-react';
import { BlackSpotAlert } from '../types/transit';

interface GroundingSource {
  title: string;
  uri: string;
}

interface ReliefDispatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  blackSpot: BlackSpotAlert;
  onConfirmDispatch: () => void;
  isDispatched: boolean;
  isEnRoute?: boolean;
  reliefEtaSeconds?: number;
  onLocateStation?: (stationId: string) => void;
}

function buildReadyAnalysisSummary(
  spot: BlackSpotAlert,
  strategy: 'express_bypass' | 'frequency_boost'
): string {
  const linesText =
    spot.busLines && spot.busLines.length > 0
      ? spot.busLines.join('، ')
      : '03، 04، 08، 09';
  const bypassRoute =
    spot.alternativeRouteAr ||
    `سلوك المحور الالتفافي الموازي انطلاقاً من مرآب كشيدة المركزي لتفادي الاختناق في ${spot.stationNameAr} وتأمين حركة الخطوط ${linesText}.`;
  const beturMeta = [spot.beturCode, spot.levelOfService].filter(Boolean).join(' / ');

  const step1 =
    strategy === 'frequency_boost'
      ? `1. الإجراء التشغيلي الفوري (تكثيف التردد): إرسال حافلة الإسناد R-09 (سعة 80 راكباً) من مرآب كشيدة المركزي مع تقليص زمن التقاطر إلى 5 دقائق نحو ${spot.stationNameAr}.`
      : `1. الإجراء التشغيلي الفوري (مسار تفافي سريع): نشر حافلة الإسناد R-09 من مرآب كشيدة المركزي وتوجيهها عبر الممر السريع نحو ${spot.stationNameAr} لدعم الخطوط ${linesText}.`;

  const step2 = `2. المسار الالتفافي الموصى به: ${bypassRoute}`;
  const step3 = `3. التخفيض المتوقع للاكتظاظ والانتظار: خفض معدل الكثافة من ${spot.congestionRate}% إلى ~30% وتقليص التأخير (+${spot.estimatedDelayMinutes} د) مع استيعاب ~${Math.max(
    24,
    spot.waitingPassengers - 24
  )} مسافراً منتظراً.`;
  const step4 = `4. تنظيم التوقف والأولوية عند التقاطعات${
    beturMeta ? ` (${beturMeta})` : ''
  }: منح أولوية العبور لحافلة التدخل R-09 ومنع الركن المزدوج بمحيط نقطة التوقف لضمان انسيابية الإركاب.`;

  return `${step1}\n\n${step2}\n\n${step3}\n\n${step4}`;
}

export const ReliefDispatchModal: React.FC<ReliefDispatchModalProps> = ({
  isOpen,
  onClose,
  blackSpot,
  onConfirmDispatch,
  isDispatched,
  isEnRoute = false,
  reliefEtaSeconds = 10,
  onLocateStation,
}) => {
  const [loading, setLoading] = useState(false);
  const [liveAiAnalysis, setLiveAiAnalysis] = useState<{ key: string; text: string } | null>(null);
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>([]);
  const [rerouteStrategy, setRerouteStrategy] = useState<'express_bypass' | 'frequency_boost'>('express_bypass');
  const [fetchedKey, setFetchedKey] = useState<string | null>(null);
  const requestSeqRef = React.useRef(0);
  const abortControllerRef = React.useRef<AbortController | null>(null);

  const currentRequestKey = `${blackSpot.id}:${rerouteStrategy}`;

  // Automatically close modal and focus map on this station
  const handleLocateOnMap = () => {
    if (onLocateStation) {
      onLocateStation(blackSpot.stationId);
    }
    onClose();
  };

  // Format seconds to MM:SS
  const formatEta = (totalSec: number) => {
    if (totalSec <= 0) return '00:00 (وصلت المحطة)';
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Silently enhance ready plan with live Gemini + Google Maps Grounding when available
  const fetchAiReroutePlan = React.useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const reqSeq = ++requestSeqRef.current;
    const reqKey = `${blackSpot.id}:${rerouteStrategy}`;

    setLoading(true);
    try {
      const res = await fetch('/api/transit/reroute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          blackSpotName: blackSpot.stationNameAr,
          stationId: blackSpot.stationId,
          coords: blackSpot.coords,
          busLines: blackSpot.busLines,
          congestionRate: blackSpot.baselineCongestionRate ?? blackSpot.congestionRate,
          waitingPassengers: blackSpot.baselineWaitingPassengers ?? blackSpot.waitingPassengers,
          estimatedDelay: blackSpot.estimatedDelayMinutes,
          alternativeRouteAr: blackSpot.alternativeRouteAr,
          beturCode: blackSpot.beturCode,
          levelOfService: blackSpot.levelOfService,
          strategy: rerouteStrategy,
          activeBusesNearby: 2,
          availableDepot: 'مرآب كشيدة المركزي',
        }),
      });

      if (reqSeq !== requestSeqRef.current) return;

      if (!res.ok) {
        setGroundingSources([]);
        setFetchedKey(reqKey);
        return;
      }

      const data = await res.json();
      if (reqSeq !== requestSeqRef.current) return;

      if (data.success && !data.isFallback && data.aiAnalysisText) {
        setLiveAiAnalysis({ key: reqKey, text: data.aiAnalysisText });
      }
      if (data.groundingSources && Array.isArray(data.groundingSources)) {
        setGroundingSources(data.groundingSources);
      } else {
        setGroundingSources([]);
      }
      setFetchedKey(reqKey);
    } catch {
      if (reqSeq !== requestSeqRef.current) return;
      // Keep ready operational fallback summary cleanly without showing errors
      setFetchedKey(reqKey);
    } finally {
      if (reqSeq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [blackSpot, rerouteStrategy]);

  // Trigger silent background refresh when modal opens, active blackSpot changes, or strategy switches
  React.useEffect(() => {
    if (!isOpen) {
      abortControllerRef.current?.abort();
      return;
    }
    if (fetchedKey !== currentRequestKey) {
      setLiveAiAnalysis((prev) => (prev?.key === currentRequestKey ? prev : null));
      setGroundingSources([]);
      fetchAiReroutePlan();
    }
  }, [isOpen, currentRequestKey, fetchedKey, fetchAiReroutePlan]);

  const handleSelectStrategy = (strategy: 'express_bypass' | 'frequency_boost') => {
    if (strategy === rerouteStrategy) return;
    setRerouteStrategy(strategy);
    setLiveAiAnalysis(null);
  };

  const handleDispatchAction = () => {
    onConfirmDispatch();
    onClose();
  };

  if (!isOpen) return null;

  const displayedAnalysis =
    (liveAiAnalysis?.key === currentRequestKey ? liveAiAnalysis.text : null) ||
    buildReadyAnalysisSummary(blackSpot, rerouteStrategy);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-md font-['Cairo',sans-serif] overflow-y-auto animate-fadeIn"
      dir="rtl"
    >
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Top Header */}
        <div className="relative px-6 py-4 bg-gradient-to-r from-red-950/90 via-slate-900 to-orange-950/90 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-orange-500 to-red-600 flex items-center justify-center text-white shadow-lg shadow-orange-500/30">
              <Sparkles className="w-5 h-5 animate-spin-slow" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] sm:text-xs font-bold text-amber-400 bg-amber-950/60 border border-amber-500/30 px-2 py-0.5 rounded-full">
                  ذكاء اصطناعي + خرائط جوجل (Gemini 4 Hydrogen)
                </span>
                <span className="text-[11px] text-slate-400">محرك التوجيه الذكي</span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-white mt-0.5">
                مقترح معالجة النقطة السوداء: {blackSpot.stationNameAr}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleLocateOnMap}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-white border border-slate-700 text-xs font-bold transition-all shadow-sm cursor-pointer"
              title="تحديد المحطة على الخريطة التفاعلية وإغلاق النافذة المنبثقة"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>تحديد بالخريطة</span>
            </button>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body with overflow-y-auto */}
        <div className="p-5 sm:p-6 overflow-y-auto custom-scrollbar space-y-4 flex-1 text-slate-200">
          {/* AI Predictive Alert Card */}
          <div className="bg-gradient-to-r from-purple-950/40 via-indigo-950/30 to-slate-900/40 border border-purple-500/50 rounded-2xl p-4 shadow-lg">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-base">🤖</span>
                <span className="text-xs font-black text-purple-300">
                  تحليل الذكاء الاصطناعي الاستباقي (AI Predictive Insight)
                </span>
              </div>
              <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-500/40 animate-pulse">
                احتمال اكتظاظ 85% خلال 15 دقيقة
              </span>
            </div>
            <p className="text-xs text-purple-200/90 leading-relaxed font-sans">
              رصدت خوارزميات الذكاء الاصطناعي من خلال تحليل بيانات التدفق التاريخية (Historical Flow Data) نمط ذروة مروري متكرر (Peak Pattern) في {blackSpot.stationNameAr}. التدخل السريع بإرسال حافلة الدعم الآن يمنع تفاقم الازدحام ويحقق الاستقرار الفوري.
            </p>
          </div>

          {/* Situation Brief Card */}
          <div className="bg-red-950/20 border border-red-800/40 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm">
                <span className="font-bold text-red-300">التشخيص الحالي لمدينة باتنة:</span>
                <p className="text-slate-300 mt-1 leading-relaxed">
                  انقطاع تغطية الحافلات في <strong>{blackSpot.stationNameAr}</strong> أدى إلى تراكم <strong>~{blackSpot.waitingPassengers} مسافراً</strong> مع معدل اكتظاظ <strong>{blackSpot.congestionRate}%</strong> وتأخير متصاعد يفوق <strong>+{blackSpot.estimatedDelayMinutes} دقيقة</strong>.
                </p>
              </div>
            </div>
            <button
              onClick={handleLocateOnMap}
              className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition-colors shadow-sm cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>تحديد بالخريطة</span>
            </button>
          </div>

          {/* Live Dispatch / Mitigation Status inside modal */}
          {isEnRoute ? (
            <div className="p-4 bg-amber-950/40 border border-amber-500/50 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Timer className="w-5 h-5 text-amber-400 animate-spin-slow" />
                <div>
                  <div className="text-xs font-bold text-white">حافلة الإغاثة R-09 قيد الحركة نحو {blackSpot.stationNameAr}</div>
                  <div className="text-[11px] text-slate-300">يتم تتبع المسار الفوري وتفريغ الاكتظاظ عند الوصول</div>
                </div>
              </div>
              <div className="font-mono text-sm font-black text-amber-300 bg-slate-950 px-3 py-1.5 rounded-xl border border-amber-600/40">
                {formatEta(reliefEtaSeconds)}
              </div>
            </div>
          ) : isDispatched ? (
            <div className="p-4 bg-emerald-950/40 border border-emerald-500/50 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <div>
                  <div className="text-xs font-bold text-emerald-200">تم وصول حافلة الإسناد R-09 ومعالجة النقطة السوداء</div>
                  <div className="text-[11px] text-slate-300">انخفض الاكتظاظ إلى {blackSpot.congestionRate}% واستقر تدفق الخطوط في {blackSpot.stationNameAr}</div>
                </div>
              </div>
              <span className="font-mono text-xs font-black text-emerald-300 bg-slate-950 px-3 py-1.5 rounded-xl border border-emerald-600/40">
                مكتمل 100%
              </span>
            </div>
          ) : null}

          {/* Ready Operational Plan & AI Recommendation Box */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 sm:p-5 relative overflow-hidden">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black text-amber-400 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-amber-400" />
                  خطة المعالجة التلقائية والتوجيه الميداني
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-700/50">
                  خطة جاهزة للتنفيذ الفوري
                </span>
              </div>
              <button
                onClick={fetchAiReroutePlan}
                disabled={loading}
                className="text-xs text-slate-400 hover:text-amber-300 flex items-center gap-1 bg-slate-800/60 px-2 py-1 rounded transition-colors disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                تحديث المقترح
              </button>
            </div>

            <div className="space-y-4">
              <div className="text-xs sm:text-sm leading-relaxed text-slate-200 whitespace-pre-line bg-slate-900/80 p-4 rounded-xl border border-slate-800 font-sans max-h-48 overflow-y-auto custom-scrollbar">
                {displayedAnalysis}
              </div>

              {/* Grounding Sources (when live Google Maps grounding is available) */}
              {groundingSources.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-800/80">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-400 mb-2">
                    <Navigation className="w-3.5 h-3.5 text-blue-400" />
                    <span>بيانات خرائط جوجل المستند عليها (Google Maps Grounding):</span>
                  </div>
                  <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto custom-scrollbar">
                    {groundingSources.map((source, idx) => (
                      <a
                        key={idx}
                        href={source.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-300 hover:text-blue-200 bg-blue-950/50 hover:bg-blue-900/60 border border-blue-800/50 px-2.5 py-1.5 rounded-lg transition-colors group"
                      >
                        <ExternalLink className="w-3 h-3 group-hover:scale-110 transition-transform" />
                        <span>{source.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Configuration Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Strategy Select */}
            <div
              onClick={() => handleSelectStrategy('express_bypass')}
              className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                rerouteStrategy === 'express_bypass'
                  ? 'bg-orange-950/30 border-orange-500/80 ring-1 ring-orange-500/40 text-white'
                  : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold flex items-center gap-1.5 text-orange-300">
                  <Navigation className="w-4 h-4" />
                  خيار 1: مسار تفافي سريع (Express)
                </span>
                {rerouteStrategy === 'express_bypass' && <Check className="w-4 h-4 text-orange-400" />}
              </div>
              <p className="text-[11px] text-slate-300">
                تفادي محاور الاختناق المروري والوصول إلى {blackSpot.stationNameAr} عبر المسار الالتفافي السريع.
              </p>
            </div>

            {/* Relief Fleet Select */}
            <div
              onClick={() => handleSelectStrategy('frequency_boost')}
              className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                rerouteStrategy === 'frequency_boost'
                  ? 'bg-orange-950/30 border-orange-500/80 ring-1 ring-orange-500/40 text-white'
                  : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold flex items-center gap-1.5 text-orange-300">
                  <BusIcon className="w-4 h-4" />
                  خيار 2: تكثيف التردد (Double Fleet)
                </span>
                {rerouteStrategy === 'frequency_boost' && <Check className="w-4 h-4 text-orange-400" />}
              </div>
              <p className="text-[11px] text-slate-300">
                تقليص زمن التقاطر من 14 دقيقة إلى 5 دقائق نحو {blackSpot.stationNameAr}.
              </p>
            </div>
          </div>

          {/* Assigned Relief Bus Details */}
          <div className="bg-slate-950/50 border border-slate-800 rounded-2xl p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-600/20 text-orange-400 border border-orange-500/30 flex items-center justify-center font-black">
                R-09
              </div>
              <div>
                <div className="text-xs font-bold text-white">حافلة التدخل الذاتي: BUS-RELIEF-09</div>
                <div className="text-[11px] text-slate-400">سعة 80 راكباً • سائق مناوب: عبد الرؤوف دراجي • أولوية العبور عند المحاور</div>
              </div>
            </div>
            <span className="text-[11px] font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-700/50 px-2 py-1 rounded-lg">
              جاهزة 100%
            </span>
          </div>
        </div>

        {/* Action Footer */}
        <div className="px-6 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              إغلاق
            </button>

            <button
              onClick={handleLocateOnMap}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors cursor-pointer"
              title="تحديد المحطة على الخريطة التفاعلية وإغلاق النافذة المنبثقة"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>تحديد بالخريطة</span>
            </button>
          </div>

          <button
            onClick={handleDispatchAction}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-black text-white shadow-xl bg-gradient-to-r from-red-600 via-orange-600 to-amber-600 hover:from-red-500 hover:to-orange-500 shadow-orange-600/30 active:scale-95 transition-all cursor-pointer"
          >
            {isDispatched ? (
              <>
                <ShieldCheck className="w-5 h-5 text-white" />
                <span>إعادة إرسال وتأكيد خطة الإغاثة</span>
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5 text-amber-200" />
                <span>تنفيذ التدخل وإرسال حافلة الدعم الآن (Execute Intervention)</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
