import React from 'react';
import {
  Map as MapIcon,
  LayoutDashboard,
  Moon,
  Sun,
  MapPin,
} from 'lucide-react';

interface TopNavbarProps {
  currentView: 'map' | 'dashboard';
  onViewChange: (view: 'map' | 'dashboard') => void;
  mapTheme: 'dark' | 'light';
  onToggleTheme: () => void;
  blackSpotsCount: number;
}

export const TopNavbar: React.FC<TopNavbarProps> = ({
  currentView,
  onViewChange,
  mapTheme,
  onToggleTheme,
  blackSpotsCount,
}) => {

  return (
    <header className="sticky top-0 z-40 w-full bg-slate-950/90 border-b border-slate-800/80 backdrop-blur-md font-['Cairo',sans-serif]" dir="rtl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        {/* Brand / Logo */}
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center rounded-xl bg-slate-900/90 p-1 border border-slate-800 shadow-md shadow-orange-500/10 backdrop-blur-sm group hover:border-orange-500/40 transition-colors">
            <img
              src="/logo.png"
              alt="شعار مساراتك Masarateck"
              style={{ height: '40px', width: '40px', objectFit: 'contain' }}
              className="h-10 w-10 object-contain rounded-lg drop-shadow-[0_0_8px_rgba(249,115,22,0.35)]"
            />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-black text-white tracking-wide">
                مساراتك <span className="text-orange-500 font-sans font-bold text-sm">Masarateck</span>
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded-full border border-slate-700">
                <MapPin className="w-3 h-3 text-emerald-400" />
                باتنة - الجزائر
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                تتبع حافلات IoT بالزمن الحقيقي
              </span>
              <span className="hidden md:inline text-slate-600">•</span>
              <span className="hidden md:inline font-mono text-slate-400">16:45 (ذروة المساء)</span>
            </div>
          </div>
        </div>

        {/* View Switcher: Live Map View vs Transport Authority Dashboard */}
        <nav aria-label="طريقة العرض" className="flex items-center bg-slate-900 p-1 rounded-2xl border border-slate-800 shadow-inner">
          <button
            onClick={() => onViewChange('map')}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all ${
              currentView === 'map'
                ? 'bg-gradient-to-r from-orange-600 to-red-600 text-white shadow-md shadow-orange-600/20'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <MapIcon className="w-4 h-4" />
            <span>عرض الخريطة الحية</span>
            {currentView !== 'map' && blackSpotsCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
            )}
          </button>

          <button
            onClick={() => onViewChange('dashboard')}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all relative ${
              currentView === 'dashboard'
                ? 'bg-slate-800 text-white shadow-sm border border-slate-700'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 text-emerald-400" />
            <span>لوحة تحكم مديرية النقل</span>
            {blackSpotsCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-red-600/90 text-white text-[10px] font-mono font-bold animate-pulse">
                {blackSpotsCount}
              </span>
            )}
          </button>
        </nav>

        {/* Secondary Controls: Theme */}
        <div className="flex items-center gap-2">

          {/* Theme Switcher: Dark/Light Mode */}
          <button
            onClick={onToggleTheme}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors"
            title={mapTheme === 'dark' ? 'التحويل إلى الوضع النهاري' : 'التحويل إلى الوضع الليلي'}
          >
            {mapTheme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-blue-400" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
