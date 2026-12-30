import { useMemo, useState } from 'react';
import {
  Clock,
  Info,
  MapPin,
  Search,
  ShieldCheck,
  X,
  Inbox,
  Navigation,
} from 'lucide-react';
import type { CurbSegment, MapFilters } from '../types/parking';
import { getTucumanTimeParts } from '../lib/scheduleEngine';

interface TopControlsProps {
  curbs: CurbSegment[];
  onSelectSearchResult: (curb: CurbSegment) => void;
  effectiveDate: Date;
  isSimulatedTime: boolean;
  onOpenTimeSimulator: () => void;
  onResetLiveTime: () => void;
  filters: MapFilters;
  onToggleFilter: (key: keyof MapFilters) => void;
  isAdminMode: boolean;
  onToggleAdminMode: () => void;
  pendingReportsCount: number;
  onOpenModeration: () => void;
  onOpenInfo: () => void;
  onLocateMe: () => void;
  isLocating: boolean;
  stats: {
    freeNow: number;
    paidNow: number;
    forbiddenNow: number;
    unverified: number;
    total: number;
  };
}

export function TopControls({
  curbs,
  onSelectSearchResult,
  effectiveDate,
  isSimulatedTime,
  onOpenTimeSimulator,
  onResetLiveTime,
  filters,
  onToggleFilter,
  isAdminMode,
  onToggleAdminMode,
  pendingReportsCount,
  onOpenModeration,
  onOpenInfo,
  onLocateMe,
  isLocating,
  stats,
}: TopControlsProps) {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const timeParts = useMemo(
    () => getTucumanTimeParts(effectiveDate, isSimulatedTime),
    [effectiveDate, isSimulatedTime]
  );

  // Deduplicate blocks by street + betweenStreets for crisp search suggestions
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    const matches: CurbSegment[] = [];

    for (const c of curbs) {
      const hay = `${c.streetName} ${c.betweenStreets} ${c.cardinalSide}`.toLowerCase();
      if (!hay.includes(q)) continue;
      const key = `${c.streetName}|${c.betweenStreets}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(c);
      if (matches.length >= 7) break;
    }
    return matches;
  }, [curbs, query]);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2 px-3 pt-safe">
      {/* Row 1: Brand + Search + Mode Switcher (elevated z-index so dropdown never clips behind filter pills) */}
      <div className="relative z-30 mx-auto flex w-full max-w-2xl items-center gap-2">
        {/* Search card */}
        <div className="pointer-events-auto relative flex flex-1 items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-lg shadow-slate-900/10 backdrop-blur-md">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 font-display font-extrabold text-sm tracking-tight">
            P
          </div>

          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar calle en Tucumán… ej. San Martín"
              aria-label="Buscar calle"
              className="w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Limpiar búsqueda"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
          )}

          {/* Search dropdown */}
          {searchFocused && searchResults.length > 0 && (
            <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              {searchResults.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onSelectSearchResult(c);
                    setQuery('');
                    setSearchFocused(false);
                  }}
                  className="flex w-full items-center gap-3 border-b border-slate-100 px-3.5 py-2.5 text-left transition hover:bg-slate-50 last:border-b-0"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-emerald-600" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {c.streetName}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {c.betweenStreets}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Admin Exit button (only visible while actively inside /admin mode) */}
        {isAdminMode && (
          <button
            type="button"
            onClick={onToggleAdminMode}
            className="pointer-events-auto flex h-12 shrink-0 items-center gap-1.5 rounded-2xl border border-slate-900 bg-slate-900 px-3.5 text-xs font-bold text-emerald-400 shadow-lg shadow-slate-900/10 backdrop-blur-md transition active:scale-95"
            title="Salir del Modo Admin"
          >
            <ShieldCheck className="h-4 w-4" />
            <span className="hidden sm:inline">Salir Admin</span>
          </button>
        )}

        {/* Info / Legend button */}
        <button
          type="button"
          onClick={onOpenInfo}
          className="pointer-events-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200/90 bg-white/95 text-slate-600 shadow-lg shadow-slate-900/10 backdrop-blur-md transition hover:bg-slate-50 active:scale-95"
          aria-label="Guía y aviso legal"
          title="Guía, colores y aviso"
        >
          <Info className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Row 2: Time Pill + Quick Filter Chips (or Admin Moderation chip) */}
      <div className="relative z-10 mx-auto flex w-full max-w-2xl items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {/* Time pill */}
        <div className="pointer-events-auto flex shrink-0 items-center rounded-full border shadow-sm backdrop-blur-md overflow-hidden bg-white/95 border-slate-200/90">
          <button
            type="button"
            onClick={onOpenTimeSimulator}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition ${
              isSimulatedTime
                ? 'bg-amber-500 text-white'
                : 'text-slate-800 hover:bg-slate-100'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>
              {isSimulatedTime
                ? `Simulando: ${timeParts.dayName.slice(0, 3)} ${timeParts.hhmm}`
                : `Ahora · ${timeParts.dayName.slice(0, 3)} ${timeParts.hhmm}`}
            </span>
          </button>
          {isSimulatedTime && (
            <button
              type="button"
              onClick={onResetLiveTime}
              className="bg-amber-600 px-2 py-1.5 text-white hover:bg-amber-700"
              title="Volver a la hora actual"
              aria-label="Volver a la hora actual"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Admin moderation badge OR user status filter chips */}
        {isAdminMode ? (
          <button
            type="button"
            onClick={onOpenModeration}
            className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50/95 px-3 py-1.5 text-xs font-bold text-amber-900 shadow-sm backdrop-blur-md transition hover:bg-amber-100"
          >
            <Inbox className="h-3.5 w-3.5 text-amber-700" />
            <span>Reportes pendientes</span>
            <span className="rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
              {pendingReportsCount}
            </span>
          </button>
        ) : (
          <>
            <FilterChip
              active={filters.showFree}
              dotColor="bg-emerald-500"
              label={`Libres (${stats.freeNow})`}
              onClick={() => onToggleFilter('showFree')}
            />
            {stats.paidNow > 0 && (
              <FilterChip
                active={filters.showPaid}
                dotColor="bg-blue-600"
                label={`Medido (${stats.paidNow})`}
                onClick={() => onToggleFilter('showPaid')}
              />
            )}
            <FilterChip
              active={filters.showForbidden}
              dotColor="bg-rose-500"
              label={`Prohibido (${stats.forbiddenNow})`}
              onClick={() => onToggleFilter('showForbidden')}
            />
            <FilterChip
              active={filters.showUnverified}
              dotColor="bg-slate-400"
              label={`Sin relevar (${stats.unverified})`}
              onClick={() => onToggleFilter('showUnverified')}
            />
          </>
        )}
      </div>

      {/* Floating GPS Locate button on right edge */}
      <div className="pointer-events-none fixed right-3 top-32 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={onLocateMe}
          className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-2xl border shadow-lg backdrop-blur-md transition active:scale-95 ${
            isLocating
              ? 'border-blue-500 bg-blue-600 text-white'
              : 'border-slate-200/90 bg-white/95 text-slate-700 hover:bg-slate-50'
          }`}
          aria-label="Centrar en mi ubicación"
          title="Mi ubicación GPS"
        >
          <Navigation className={`h-4.5 w-4.5 ${isLocating ? 'animate-pulse' : ''}`} />
        </button>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  dotColor,
  label,
  onClick,
}: {
  active: boolean;
  dotColor: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md transition active:scale-95 ${
        active
          ? 'border-slate-300 bg-white/95 text-slate-800'
          : 'border-slate-200/60 bg-white/60 text-slate-400 line-through'
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${dotColor} ${active ? 'opacity-100' : 'opacity-35'}`}
      />
      <span>{label}</span>
    </button>
  );
}
