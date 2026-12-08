import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { MapContent } from './components/MapContent';
import { TopNavbar } from './components/TopNavbar';
import { BlackSpotAlertCard } from './components/BlackSpotAlertCard';
import { ReliefDispatchModal } from './components/ReliefDispatchModal';
import { AdminDashboard } from './components/AdminDashboard';
import { StationDetailDrawer } from './components/StationDetailDrawer';
import { MapControlPanel } from './components/MapControlPanel';
import {
  BATNA_STATIONS,
  BATNA_ROUTES,
  INITIAL_BUSES,
  ROUTE_GEOMETRY_CACHE,
  PRIMARY_BLACK_SPOT_ALERT,
  ALL_BLACK_SPOTS,
  IOT_TELEMETRY_STATS,
  BATNA_PEAK_HOURS,
} from './data/batnaTransitData';
import { Station, BlackSpotAlert, Bus } from './types/transit';
import { isValidBatnaCoord } from './utils/blackSpotProximity';
import { advanceFleetTick, computeStationBusArrivals } from './utils/fleetSimulation';
import confetti from 'canvas-confetti';

export default function App() {
  // Navigation & View state - Default to 'map' (عرض الخريطة الحية) on startup
  const [currentView, setCurrentView] = useState<'map' | 'dashboard'>('map');
  const [mapTheme, setMapTheme] = useState<'dark' | 'light'>('dark');

  // Transit Data state
  const [stations, setStations] = useState<Station[]>(BATNA_STATIONS);
  const [buses, setBuses] = useState<Bus[]>(INITIAL_BUSES);
  const [blackSpotAlert, setBlackSpotAlert] = useState<BlackSpotAlert>(PRIMARY_BLACK_SPOT_ALERT);
  const [allBlackSpots, setAllBlackSpots] = useState<BlackSpotAlert[]>(ALL_BLACK_SPOTS);

  // Active Selections
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [selectedBusId, setSelectedBusId] = useState<string | null>(null);
  const [selectedBlackSpotId, setSelectedBlackSpotId] = useState<string | null>(null);
  const [isReliefModalOpen, setIsReliefModalOpen] = useState(false);
  const [isRushHourBoosted, setIsRushHourBoosted] = useState(false);
  const [notificationToast, setNotificationToast] = useState<string | null>(null);

  // Filter routes (ETUSB Lines 03, 04, 08, 09)
  const [visibleRoutes, setVisibleRoutes] = useState<string[]>([
    'route-03-outbound',
    'route-03-return',
    'route-04-outbound',
    'route-04-return',
    'route-08-outbound',
    'route-08-return',
    'route-09-outbound',
    'route-09-return',
    'route-relief-09',
  ]);

  // Map Layers Visibility Toggles (Black Spots, Ordinary Stations & Live Buses)
  const [showBlackSpotsLayer, setShowBlackSpotsLayer] = useState<boolean>(true);
  const [showStationsLayer, setShowStationsLayer] = useState<boolean>(true);
  const [showBusesLayer, setShowBusesLayer] = useState<boolean>(true);
  const [focusSpotTrigger, setFocusSpotTrigger] = useState<{
    spotId: string;
    coords: [number, number];
    nonce: number;
  } | null>(null);
  const [focusBusTrigger, setFocusBusTrigger] = useState<{
    busId: string;
    coords: [number, number];
    nonce: number;
  } | null>(null);

  // Refs for stable 1-second live fleet simulation interval
  const allBlackSpotsRef = useRef(allBlackSpots);
  allBlackSpotsRef.current = allBlackSpots;
  const isRushHourBoostedRef = useRef(isRushHourBoosted);
  isRushHourBoostedRef.current = isRushHourBoosted;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setBuses((prevBuses) =>
        advanceFleetTick(
          prevBuses,
          BATNA_ROUTES,
          allBlackSpotsRef.current,
          ROUTE_GEOMETRY_CACHE,
          1,
          isRushHourBoostedRef.current
        )
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Interactive Dispatch & GPS Tracking Intervention Workflow
  const [isInterventionDispatched, setIsInterventionDispatched] = useState<boolean>(false);
  const [interventionStatus, setInterventionStatus] = useState<'idle' | 'en_route' | 'arrived'>('idle');
  const [interventionRemainingSec, setInterventionRemainingSec] = useState<number>(10);
  const [interventionRequest, setInterventionRequest] = useState<{
    spot: BlackSpotAlert;
    nonce: number;
  } | null>(null);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((message: string, durationMs = 3500) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setNotificationToast(message);
    toastTimerRef.current = setTimeout(() => {
      setNotificationToast(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleInterventionProgress = useCallback(
    (status: 'idle' | 'en_route' | 'arrived', remainingSec: number) => {
      setInterventionStatus(status);
      setInterventionRemainingSec(remainingSec);
    },
    []
  );

  // 2. Trigger on Action: When the user clicks "تنفيذ التدخل"
  const handleStartIntervention = useCallback(() => {
    setIsReliefModalOpen(false);
    setShowBlackSpotsLayer(true);
    setCurrentView('map');
    setIsInterventionDispatched(true);
    setInterventionStatus('en_route');
    setInterventionRemainingSec(10);
    setInterventionRequest({
      spot: blackSpotAlert,
      nonce: Date.now(),
    });

    showToast(
      `🚨 تم تنفيذ التدخل: انطلاق حافلة الإسناد R-09 نحو ${blackSpotAlert.stationNameAr}...`,
      3500
    );
  }, [blackSpotAlert, showToast]);

  // 3. On Arrival at Black Spot:
  const handleInterventionArrived = useCallback((spot: BlackSpotAlert) => {
    // 1. Update Black Spot Alert State to Mitigated (preserving baseline metrics for delta display)
    setBlackSpotAlert((prev) =>
      prev.id === spot.id
        ? {
            ...prev,
            baselineCongestionRate: prev.baselineCongestionRate ?? prev.congestionRate,
            baselineWaitingPassengers: prev.baselineWaitingPassengers ?? prev.waitingPassengers,
            isMitigated: true,
            congestionRate: 30, // Normal level (30%)
            waitingPassengers: 24,
            estimatedDelayMinutes: 2,
            congestionLevelLabelAr: 'طبيعي (30%)',
            alertTitleAr: `تم معالجة النقطة السوداء في ${spot.stationNameAr}`,
            alertSubtitleAr:
              'وصلت حافلة الإسناد R-09 وتم تفريغ الركاب وخفض الاكتظاظ إلى 30% ومعالجة النقطة السوداء.',
          }
        : prev
    );

    // 2. Update target station statistics in stations list
    setStations((prevStations) =>
      prevStations.map((st) =>
        st.id === spot.stationId || st.id === spot.id
          ? {
              ...st,
              congestionRate: 30,
              waitingPassengers: 24,
            }
          : st
      )
    );

    // 3. Update all black spots list (status color turns from Red to Green)
    setAllBlackSpots((prev) =>
      prev.map((b) =>
        b.id === spot.id || b.stationId === spot.stationId
          ? {
              ...b,
              baselineCongestionRate: b.baselineCongestionRate ?? b.congestionRate,
              baselineWaitingPassengers: b.baselineWaitingPassengers ?? b.waitingPassengers,
              isMitigated: true,
              congestionRate: 30,
              waitingPassengers: 24,
              estimatedDelayMinutes: 2,
              congestionLevelLabelAr: 'طبيعي (30%)',
            }
          : b
      )
    );

    // 4. Confetti visual celebration
    try {
      confetti({
        particleCount: 130,
        spread: 90,
        origin: { y: 0.65 },
        colors: ['#10B981', '#F97316', '#3B82F6', '#EF4444'],
      });
    } catch {
      // ignore
    }

    // 5. Notification / Toast badge
    showToast(`🎉 تم معالجة النقطة السوداء: ${spot.stationNameAr}`, 6000);
  }, [showToast]);

  // Reset to original black spot state
  const handleResetIntervention = () => {
    setIsInterventionDispatched(false);
    setInterventionStatus('idle');
    setInterventionRemainingSec(10);
    setInterventionRequest(null);
    setIsRushHourBoosted(false);
    setBlackSpotAlert(PRIMARY_BLACK_SPOT_ALERT);
    setStations(BATNA_STATIONS);
    setAllBlackSpots(ALL_BLACK_SPOTS);
    setBuses(INITIAL_BUSES);
    showToast(
      `🔄 تمت إعادة ضبط النقطة السوداء (${PRIMARY_BLACK_SPOT_ALERT.stationNameAr}) إلى حالة الذروة (${PRIMARY_BLACK_SPOT_ALERT.congestionRate}% اكتظاظ)`,
      3500
    );
  };

  // Toggle Route Visibility
  const handleToggleRoute = (routeId: string) => {
    setVisibleRoutes((prev) =>
      prev.includes(routeId)
        ? prev.filter((id) => id !== routeId)
        : [...prev, routeId]
    );
  };

  // Toggle all active bus lines at once
  const handleSetAllRoutesVisible = (visible: boolean) => {
    if (visible) {
      setVisibleRoutes([
        'route-03-outbound',
        'route-03-return',
        'route-04-outbound',
        'route-04-return',
        'route-08-outbound',
        'route-08-return',
        'route-09-outbound',
        'route-09-return',
        'route-relief-09',
      ]);
      setShowBlackSpotsLayer(true);
      setShowStationsLayer(true);
      setShowBusesLayer(true);
    } else {
      setVisibleRoutes(['route-relief-09']);
    }
  };

  const handleFocusBus = useCallback(
    (busId: string) => {
      const targetBus = buses.find((b) => b.id === busId);
      if (!targetBus || !isValidBatnaCoord(targetBus.coords)) return;

      setShowBusesLayer(true);
      setVisibleRoutes((prev) =>
        prev.includes(targetBus.routeId) ? prev : [...prev, targetBus.routeId]
      );
      setSelectedBusId(targetBus.id);
      setSelectedStation(null);
      setSelectedBlackSpotId(null);
      setFocusBusTrigger({
        busId: targetBus.id,
        coords: targetBus.coords,
        nonce: Date.now(),
      });
      setCurrentView('map');
      setIsReliefModalOpen(false);
      showToast(
        targetBus.proximityAlert
          ? `⚠️ ${targetBus.code}: ${targetBus.proximityAlert.nameAr} (+${targetBus.proximityAlert.expectedDelayMinutes} د)`
          : `🚌 تتبع الحافلة ${targetBus.code} — المحطة القادمة: ${targetBus.nextStationAr}`,
        3800
      );
    },
    [buses, showToast]
  );

  // Focus station or black spot: close any open modal popup automatically, switch view to map, and focus exact route coordinates
  const handleFocusStation = (stationId: string) => {
    const matchingSpot = allBlackSpots.find(
      (b) => b.id === stationId || b.stationId === stationId
    );
    const target = stations.find((s) => s.id === stationId);

    if (matchingSpot && isValidBatnaCoord(matchingSpot.coords)) {
      setShowBlackSpotsLayer(true);

      // Ensure at least one route serving this Black Spot is visible
      if (matchingSpot.busLines && matchingSpot.busLines.length > 0) {
        setVisibleRoutes((prev) => {
          const spotRouteIds = matchingSpot.busLines!.flatMap((ln) => [
            `route-${ln}-outbound`,
            `route-${ln}-return`,
          ]);
          const hasAnyVisible = spotRouteIds.some((rId) => prev.includes(rId));
          if (hasAnyVisible) return prev;
          return Array.from(new Set([...prev, ...spotRouteIds]));
        });
      }

      setBlackSpotAlert(matchingSpot);
      setSelectedBlackSpotId(matchingSpot.id);
      setSelectedStation(null);
      setSelectedBusId(null);
      setFocusSpotTrigger({
        spotId: matchingSpot.id,
        coords: matchingSpot.coords,
        nonce: Date.now(),
      });
      setCurrentView('map');
      setIsReliefModalOpen(false);
      showToast(`📍 تم توجيه الخريطة الحية نحو النقطة السوداء: ${matchingSpot.stationNameAr}`, 3500);
      return;
    }

    if (target && isValidBatnaCoord(target.coords)) {
      setShowStationsLayer(true);
      if (target.routes && target.routes.length > 0) {
        setVisibleRoutes((prev) => {
          const hasAnyVisible = target.routes.some((rId) => prev.includes(rId));
          if (hasAnyVisible) return prev;
          return Array.from(new Set([...prev, ...target.routes]));
        });
      }
      setSelectedStation({ ...target });
      setSelectedBusId(null);
      setSelectedBlackSpotId(null);
      setCurrentView('map');
      setIsReliefModalOpen(false); // Close modal automatically
      showToast(`📍 تم توجيه الخريطة الحية وتحديد: ${target.nameAr}`, 3500);
    }
  };

  const selectedBus = useMemo(
    () => (selectedBusId ? buses.find((b) => b.id === selectedBusId) || null : null),
    [buses, selectedBusId]
  );

  const activeDrawerBlackSpot = useMemo(
    () =>
      selectedBlackSpotId
        ? allBlackSpots.find((b) => b.id === selectedBlackSpotId) || null
        : selectedStation
        ? allBlackSpots.find(
            (b) => b.stationId === selectedStation.id || b.id === selectedStation.id
          ) || null
        : null,
    [allBlackSpots, selectedBlackSpotId, selectedStation]
  );

  const selectedStationArrivals = useMemo(
    () =>
      computeStationBusArrivals({
        station: selectedStation,
        blackSpot: activeDrawerBlackSpot,
        buses,
        routes: BATNA_ROUTES,
        cache: ROUTE_GEOMETRY_CACHE,
        isPeak: isRushHourBoosted,
      }),
    [selectedStation, activeDrawerBlackSpot, buses, isRushHourBoosted]
  );

  // Trigger rush hour simulation toggle (preserving mitigated black spot stations)
  const handleTriggerRushHour = () => {
    const nextBoost = !isRushHourBoosted;
    setIsRushHourBoosted(nextBoost);
    const mitigatedIds = new Set(
      allBlackSpots.filter((b) => b.isMitigated).map((b) => b.stationId)
    );

    if (nextBoost) {
      setStations((prev) =>
        prev.map((s) =>
          !mitigatedIds.has(s.id) &&
          (s.id === 'l03-out-06' || s.id === 'l09-out-11' || s.id === 'l09-out-05')
            ? { ...s, congestionRate: 92, waitingPassengers: 135 }
            : s
        )
      );
      showToast('⚠️ محاكاة ذروة المساء: تدفق كثيف للركاب في المحاور المركزية وأوتيل براهيمي', 4000);
    } else {
      setStations(
        BATNA_STATIONS.map((s) =>
          mitigatedIds.has(s.id)
            ? { ...s, congestionRate: 30, waitingPassengers: 24 }
            : s
        )
      );
      showToast('ℹ️ تمت إعادة ضبط مستويات التدفق إلى الحالة الاعتيادية', 4000);
    }
  };

  return (
    <div
      className={`min-h-screen flex flex-col font-['Cairo',sans-serif] overflow-y-auto ${
        mapTheme === 'dark' ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'
      }`}
      dir="rtl"
    >
      {/* Top Navigation Bar with View Switcher */}
      <TopNavbar
        currentView={currentView}
        onViewChange={(v) => setCurrentView(v)}
        mapTheme={mapTheme}
        onToggleTheme={() => setMapTheme(mapTheme === 'dark' ? 'light' : 'dark')}
        blackSpotsCount={allBlackSpots.filter((b) => !b.isMitigated).length}
      />

      {/* Main Content Area - Full height, stable view */}
      <main className="relative flex-1 w-full min-h-[500px] h-[calc(100vh-4rem)] overflow-hidden">
        {/* Live Interactive Map View Container (kept mounted so 2-minute GPS support bus continues moving seamlessly) */}
        <div className={`relative w-full h-full min-h-[500px] ${currentView === 'map' ? 'block' : 'hidden'}`}>
          {/* Persistent Interactive Leaflet Street Map - 100% Free of Google Maps iframes */}
          <MapContent
            stations={stations}
            routes={BATNA_ROUTES}
            blackSpot={blackSpotAlert}
            allBlackSpots={allBlackSpots}
            buses={buses}
            selectedStation={selectedStation}
            selectedBus={selectedBus}
            onSelectStation={(st) => {
              setSelectedStation(st);
              setSelectedBusId(null);
              if (st) {
                const matched = allBlackSpots.find(
                  (b) => b.stationId === st.id || b.id === st.id
                );
                setSelectedBlackSpotId(matched ? matched.id : null);
              } else {
                setSelectedBlackSpotId(null);
              }
            }}
            onSelectBus={(bus) => {
              if (!bus) {
                setSelectedBusId(null);
                return;
              }
              setSelectedBusId(bus.id);
              setSelectedStation(null);
              setSelectedBlackSpotId(null);
            }}
            onSelectBlackSpot={(spot) => {
              if (!isValidBatnaCoord(spot.coords)) return;
              setBlackSpotAlert(spot);
              setSelectedBlackSpotId(spot.id);
              setSelectedStation(null);
              setSelectedBusId(null);
              setFocusSpotTrigger({
                spotId: spot.id,
                coords: spot.coords,
                nonce: Date.now(),
              });
              showToast(`📍 تم تحديد النقطة السوداء: ${spot.stationNameAr}`, 3000);
            }}
            mapTheme={mapTheme}
            visibleRoutes={visibleRoutes}
            showBlackSpotsLayer={showBlackSpotsLayer}
            showStationsLayer={showStationsLayer}
            showBusesLayer={showBusesLayer}
            onToggleBlackSpotsLayer={() => setShowBlackSpotsLayer((prev) => !prev)}
            onOpenReliefModal={() => setIsReliefModalOpen(true)}
            isInterventionDispatched={isInterventionDispatched}
            interventionRequest={interventionRequest}
            onInterventionArrived={handleInterventionArrived}
            onInterventionProgress={handleInterventionProgress}
            focusSpotTrigger={focusSpotTrigger}
            focusBusTrigger={focusBusTrigger}
          />

          {/* Floating Layer Toggle & Line Filtering Control Panel */}
          <MapControlPanel
            routes={BATNA_ROUTES}
            visibleRoutes={visibleRoutes}
            onToggleRoute={handleToggleRoute}
            onSetAllRoutesVisible={handleSetAllRoutesVisible}
            stations={stations}
            buses={buses}
            onFocusStation={handleFocusStation}
            onFocusBus={handleFocusBus}
            onTriggerRushHour={handleTriggerRushHour}
            isRushHourBoosted={isRushHourBoosted}
            onOpenReliefModal={() => setIsReliefModalOpen(true)}
            isIntervened={blackSpotAlert.isMitigated}
            onResetIntervention={handleResetIntervention}
            showBlackSpotsLayer={showBlackSpotsLayer}
            onToggleBlackSpotsLayer={() => setShowBlackSpotsLayer((prev) => !prev)}
            showStationsLayer={showStationsLayer}
            onToggleStationsLayer={() => setShowStationsLayer((prev) => !prev)}
            showBusesLayer={showBusesLayer}
            onToggleBusesLayer={() => setShowBusesLayer((prev) => !prev)}
            blackSpotsCount={allBlackSpots.filter((b) => !b.isMitigated).length}
            allBlackSpots={allBlackSpots}
            beturSpots={allBlackSpots.filter((b) => b.busLines && b.busLines.length > 0)}
            onShowProximityToast={(msg) => showToast(msg, 5500)}
          />

          {/* Station Detail Inspector Drawer */}
          <StationDetailDrawer
            station={selectedStation}
            blackSpot={activeDrawerBlackSpot}
            bus={selectedBus}
            arrivals={selectedStationArrivals}
            onClose={() => {
              setSelectedStation(null);
              setSelectedBusId(null);
              setSelectedBlackSpotId(null);
            }}
            onOpenReliefModal={() => setIsReliefModalOpen(true)}
            onLocateStation={handleFocusStation}
            onSelectBus={handleFocusBus}
            onFocusBlackSpot={handleFocusStation}
          />

          {/* Compact Bottom Alert Banner (With Clear Success Intervention Banner "تم التدخل بنجاح") */}
          <BlackSpotAlertCard
            alert={blackSpotAlert}
            onOpenRecommendation={() => setIsReliefModalOpen(true)}
            onFocusStation={() => handleFocusStation(blackSpotAlert.stationId)}
            onApplyIntervention={handleStartIntervention}
            onResetIntervention={handleResetIntervention}
          />
        </div>

        {/* Admin Analytics Dashboard Container */}
        <div className={`w-full h-full overflow-y-auto custom-scrollbar ${currentView === 'dashboard' ? 'block' : 'hidden'}`}>
          <AdminDashboard
            blackSpots={allBlackSpots}
            peakHours={BATNA_PEAK_HOURS}
            iotStats={IOT_TELEMETRY_STATS}
            onNavigateToMap={(stationId) => {
              setCurrentView('map');
              if (stationId) handleFocusStation(stationId);
            }}
            onOpenReliefModal={(spot) => {
              setBlackSpotAlert(spot);
              setIsReliefModalOpen(true);
            }}
          />
        </div>
      </main>

      {/* Real-time Toast Notifications */}
      {notificationToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 border border-amber-500/80 text-white text-xs sm:text-sm font-black px-5 py-3 rounded-2xl shadow-2xl backdrop-blur-xl flex items-center gap-2 animate-bounce font-['Cairo',sans-serif]">
          <span>{notificationToast}</span>
        </div>
      )}

      {/* AI Rerouting & Relief Dispatch Modal (Gemini 4 Hydrogen + Google Maps Grounding) */}
      <ReliefDispatchModal
        isOpen={isReliefModalOpen}
        onClose={() => setIsReliefModalOpen(false)}
        blackSpot={blackSpotAlert}
        onConfirmDispatch={handleStartIntervention}
        isDispatched={blackSpotAlert.isMitigated}
        isEnRoute={interventionStatus === 'en_route'}
        reliefEtaSeconds={interventionRemainingSec}
        onLocateStation={handleFocusStation}
      />
    </div>
  );
}
