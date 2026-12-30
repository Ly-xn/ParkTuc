import { useEffect, useState, type ChangeEvent } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Cloud,
  Compass,
  Download,
  Footprints,
  HardDrive,
  RotateCcw,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CurbOverride,
  CurbSegment,
  ParkingBaseStatus,
  ReasonTag,
  ScheduleWindow,
} from '../types/parking';
import {
  DAY_LABELS_SHORT,
  SCHEDULE_PRESETS,
} from '../lib/scheduleEngine';
import { getActiveBackend } from '../lib/repository';

interface AdminWalkDockProps {
  selectedCurb: CurbSegment | null;
  hasOppositeCurb: boolean;
  onSelectOppositeCurb: () => void;
  onSaveCurb: (override: CurbOverride) => Promise<void>;
  onResetCurb: (curbId: string) => Promise<void>;
  onCloseSelection: () => void;
  canUndo: boolean;
  onUndo: () => void;
  followUser: boolean;
  onToggleFollowUser: () => void;
  onJumpNextUnverified: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  progress: {
    mapped: number;
    verifiedOnSite: number;
    total: number;
  };
  showLeftSideExceptions: boolean;
  onToggleLeftSideExceptions: () => void;
  toastMessage: string | null;
}

const FORBIDDEN_QUICK_REASONS: { tag: Exclude<ReasonTag, null>; label: string }[] = [
  { tag: 'sign_no_parking', label: 'Cartel prohibido' },
  { tag: 'yellow_curb', label: 'Cordón amarillo' },
  { tag: 'bus_lane', label: 'Carril exclusivo' },
  { tag: 'bus_stop', label: 'Parada colectivo' },
  { tag: 'garage_hospital', label: 'Garajes / Sanatorio' },
  { tag: 'semipeatonal', label: 'Semipeatonal' },
  { tag: 'pedestrian', label: 'Peatonal' },
];

export function AdminWalkDock({
  selectedCurb,
  hasOppositeCurb,
  onSelectOppositeCurb,
  onSaveCurb,
  onResetCurb,
  onCloseSelection,
  canUndo,
  onUndo,
  followUser,
  onToggleFollowUser,
  onJumpNextUnverified,
  onExportJson,
  onImportJson,
  progress,
  showLeftSideExceptions,
  onToggleLeftSideExceptions,
  toastMessage,
}: AdminWalkDockProps) {
  const [subPanel, setSubPanel] = useState<'none' | 'schedule' | 'forbidden' | 'paid'>('none');
  const [notes, setNotes] = useState('');
  const [customDays, setCustomDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [customStart, setCustomStart] = useState('07:00');
  const [customEnd, setCustomEnd] = useState('21:00');
  const [saving, setSaving] = useState(false);

  const backend = getActiveBackend();
  const pct = progress.total > 0 ? Math.round((progress.mapped / progress.total) * 100) : 0;

  useEffect(() => {
    setNotes(selectedCurb?.notes ?? '');
    setSubPanel('none');
  }, [selectedCurb?.id]);

  const commitCurb = async (
    baseStatus: ParkingBaseStatus,
    schedules: ScheduleWindow[],
    reasonTag: ReasonTag,
    customNote?: string
  ) => {
    if (!selectedCurb) return;
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      await onSaveCurb({
        curbId: selectedCurb.id,
        baseStatus,
        schedules,
        reasonTag,
        notes: (customNote ?? notes).trim(),
        verificationStatus: baseStatus === 'unverified' ? 'unverified' : 'verified',
        source: 'Relevamiento Admin en calle',
        lastVerifiedAt: baseStatus === 'unverified' ? null : today,
        confirmationsCount: Math.max(1, selectedCurb.confirmationsCount),
        updatedAt: new Date().toISOString(),
      });
      setSubPanel('none');
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) onImportJson(f);
    e.target.value = '';
  };

  const toggleDay = (d: number) => {
    setCustomDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)
    );
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 pb-safe">
      {/* Subtle toast feedback */}
      {toastMessage && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-emerald-400 shadow-lg">
          <Check className="h-3.5 w-3.5" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Dock Card */}
      <div className="pointer-events-auto max-h-[calc(100dvh-5.5rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-3xl border border-slate-800 bg-slate-950/95 p-4 text-white shadow-2xl backdrop-blur-md">
        {!selectedCurb ? (
          /* Walking HUD when no curb is currently selected */
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                  <Footprints className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="font-display text-sm font-extrabold leading-tight">
                    Modo Caminata · Relevamiento
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Tocá cualquier vereda en el mapa para marcarla en 1 toque
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  backend === 'supabase'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {backend === 'supabase' ? (
                  <>
                    <Cloud className="h-3 w-3" /> Supabase
                  </>
                ) : (
                  <>
                    <HardDrive className="h-3 w-3" /> Local
                  </>
                )}
              </span>
            </div>

            {/* Progress bar */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300">
                  Cobertura Microcentro: {progress.mapped} / {progress.total} cuadras
                </span>
                <span className="font-extrabold text-emerald-400">{pct}%</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {/* Optional toggle to reveal left-side curbs for rare exceptions */}
            <div className="mt-2.5 flex items-center justify-between rounded-xl bg-slate-900/90 px-3 py-2 text-[11px]">
              <span className="text-slate-400">
                Mano derecha por defecto (Ley 24.449)
              </span>
              <button
                type="button"
                onClick={onToggleLeftSideExceptions}
                className={`rounded-lg px-2 py-1 font-bold transition ${
                  showLeftSideExceptions
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {showLeftSideExceptions ? 'Mano izq.: visible' : '+ Ver mano izq.'}
              </button>
            </div>

            {/* Walking toolbelt */}
            <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={onToggleFollowUser}
                className={`flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2.5 text-xs font-bold transition active:scale-95 ${
                  followUser
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{followUser ? 'GPS activo' : 'Seguir GPS'}</span>
              </button>

              <button
                type="button"
                onClick={onJumpNextUnverified}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-500 active:scale-95"
              >
                <Footprints className="h-3.5 w-3.5" />
                <span>Próxima libre</span>
              </button>

              <button
                type="button"
                onClick={onExportJson}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700 active:scale-95"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exportar</span>
              </button>

              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700 active:scale-95">
                <Upload className="h-3.5 w-3.5" />
                <span>Importar</span>
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        ) : (
          /* Fast 1-handed Curb Editor when a curb is selected */
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-display text-base font-extrabold text-white">
                    {selectedCurb.streetName}
                  </h3>
                  <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    {selectedCurb.cardinalSide}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-400">
                  {selectedCurb.betweenStreets} · {selectedCurb.drivingSideLabel}
                </p>
              </div>

              <div className="flex items-center gap-1">
                {canUndo && (
                  <button
                    type="button"
                    onClick={onUndo}
                    className="rounded-xl bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
                    title="Deshacer último cambio"
                  >
                    <Undo2 className="h-4 w-4" />
                  </button>
                )}
                {hasOppositeCurb && (
                  <button
                    type="button"
                    onClick={onSelectOppositeCurb}
                    className="flex items-center gap-1 rounded-xl bg-slate-800 px-2.5 py-2 text-[11px] font-bold text-slate-200 hover:bg-slate-700 active:scale-95"
                    title="Editar la vereda de enfrente (excepción mano izquierda)"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Mano opuesta</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCloseSelection}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 4 Big Thumb Buttons */}
            <div className="mt-3 grid grid-cols-4 gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => commitCurb('free', [], 'free_verified')}
                className={`flex flex-col items-center justify-center rounded-2xl border py-2.5 text-xs font-extrabold transition active:scale-95 ${
                  selectedCurb.baseStatus === 'free'
                    ? 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                }`}
              >
                <span className="text-base leading-none">●</span>
                <span className="mt-1">Libre</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  setSubPanel(subPanel === 'schedule' ? 'none' : 'schedule')
                }
                className={`flex flex-col items-center justify-center rounded-2xl border py-2.5 text-xs font-extrabold transition active:scale-95 ${
                  selectedCurb.baseStatus === 'restricted' || subPanel === 'schedule'
                    ? 'border-amber-400 bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/25'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                }`}
              >
                <Clock className="h-4 w-4" />
                <span className="mt-1">Horario</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => setSubPanel(subPanel === 'paid' ? 'none' : 'paid')}
                className={`flex flex-col items-center justify-center rounded-2xl border py-2.5 text-xs font-extrabold transition active:scale-95 ${
                  selectedCurb.baseStatus === 'paid' || subPanel === 'paid'
                    ? 'border-blue-400 bg-blue-600 text-white shadow-lg shadow-blue-500/25'
                    : 'border-blue-500/40 bg-blue-500/15 text-blue-300 hover:bg-blue-500/25'
                }`}
              >
                <span className="text-base leading-none">$</span>
                <span className="mt-1">Medido</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  setSubPanel(subPanel === 'forbidden' ? 'none' : 'forbidden')
                }
                className={`flex flex-col items-center justify-center rounded-2xl border py-2.5 text-xs font-extrabold transition active:scale-95 ${
                  selectedCurb.baseStatus === 'forbidden' || subPanel === 'forbidden'
                    ? 'border-rose-400 bg-rose-500 text-white shadow-lg shadow-rose-500/25'
                    : 'border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                }`}
              >
                <span className="text-base leading-none">✕</span>
                <span className="mt-1">Prohibido</span>
              </button>
            </div>

            {/* Subpanel: Forbidden reason quick tags */}
            {subPanel === 'forbidden' && (
              <div className="mt-3 rounded-2xl border border-rose-500/30 bg-rose-950/40 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                  Tocá el motivo (guarda al instante)
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {FORBIDDEN_QUICK_REASONS.map((r) => (
                    <button
                      key={r.tag}
                      type="button"
                      onClick={() => commitCurb('forbidden', [], r.tag)}
                      className="rounded-xl bg-rose-500/20 border border-rose-400/30 px-2.5 py-1.5 text-xs font-bold text-rose-100 hover:bg-rose-500 hover:text-white active:scale-95"
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Subpanel: Metered presets */}
            {subPanel === 'paid' && (
              <div className="mt-3 rounded-2xl border border-blue-500/30 bg-blue-950/40 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
                  Horario de estacionamiento medido
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SCHEDULE_PRESETS.filter((p) => p.baseStatus === 'paid').map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => commitCurb('paid', p.schedules, 'metered')}
                      className="rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500"
                    >
                      {p.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      commitCurb(
                        'paid',
                        [
                          {
                            days: [1, 2, 3, 4, 5],
                            startTime: '08:00',
                            endTime: '20:00',
                            effect: 'paid',
                            label: 'Medido Lun–Vie 08 a 20 hs',
                          },
                        ],
                        'metered'
                      )
                    }
                    className="rounded-xl border border-blue-400/40 bg-blue-500/20 px-3 py-1.5 text-xs font-bold text-blue-100 hover:bg-blue-500/30"
                  >
                    Lun–Vie 08:00 a 20:00
                  </button>
                </div>
              </div>
            )}

            {/* Subpanel: Restricted schedule presets + custom */}
            {subPanel === 'schedule' && (
              <div className="mt-3 rounded-2xl border border-amber-500/30 bg-amber-950/35 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Atajos (guardan en 1 toque)
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SCHEDULE_PRESETS.filter((p) => p.baseStatus === 'restricted').map(
                    (p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          commitCurb('restricted', p.schedules, p.reasonTag)
                        }
                        className="rounded-xl border border-amber-400/35 bg-amber-500/20 px-2.5 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-500 hover:text-slate-950"
                      >
                        {p.shortLabel}
                      </button>
                    )
                  )}
                </div>

                {/* Custom schedule builder */}
                <div className="mt-3 border-t border-amber-500/20 pt-2.5">
                  <p className="text-[11px] font-semibold text-amber-200">
                    O armá un horario exacto del cartel:
                  </p>
                  <div className="mt-1.5 grid grid-cols-7 gap-1">
                    {DAY_LABELS_SHORT.map((lbl, idx) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => toggleDay(idx)}
                        className={`rounded-lg py-1 text-[10px] font-bold ${
                          customDays.includes(idx)
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="time"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                    />
                    <span className="text-xs text-slate-400">a</span>
                    <input
                      type="time"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                    />
                    <button
                      type="button"
                      disabled={customDays.length === 0}
                      onClick={() =>
                        commitCurb(
                          'restricted',
                          [
                            {
                              days: customDays,
                              startTime: customStart,
                              endTime: customEnd,
                              effect: 'forbidden',
                              label: `No estacionar ${customStart}–${customEnd}`,
                            },
                          ],
                          'sign_no_parking'
                        )
                      }
                      className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Quick note + confirm normative / reset */}
            <div className="mt-3 flex items-center gap-2">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Nota rápida (ej. solo media cuadra, motos en esquina)…"
                className="flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              {selectedCurb.verificationStatus === 'normativa' && (
                <button
                  type="button"
                  onClick={() =>
                    commitCurb(
                      selectedCurb.baseStatus,
                      selectedCurb.schedules,
                      selectedCurb.reasonTag
                    )
                  }
                  className="shrink-0 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                  title="Confirmar regla normativa en calle hoy"
                >
                  Confirmar
                </button>
              )}
              {selectedCurb.baseStatus !== 'unverified' && (
                <button
                  type="button"
                  onClick={() => onResetCurb(selectedCurb.id)}
                  className="shrink-0 rounded-xl border border-slate-700 p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                  title="Volver a estado base"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
