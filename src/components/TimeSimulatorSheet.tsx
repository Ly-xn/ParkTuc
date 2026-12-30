import { useState } from 'react';
import { Clock, RotateCcw, X } from 'lucide-react';
import { DAY_LABELS_SHORT, getTucumanTimeParts } from '../lib/scheduleEngine';

interface TimeSimulatorSheetProps {
  open: boolean;
  onClose: () => void;
  effectiveDate: Date;
  isSimulated: boolean;
  onApplySimulated: (date: Date) => void;
  onResetLive: () => void;
}

function buildDateForDayAndTime(targetDay: number, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 0, m || 0, 0);
  const diff = (targetDay - d.getDay() + 7) % 7;
  d.setDate(d.getDate() + diff);
  return d;
}

export function TimeSimulatorSheet({
  open,
  onClose,
  effectiveDate,
  isSimulated,
  onApplySimulated,
  onResetLive,
}: TimeSimulatorSheetProps) {
  const initial = getTucumanTimeParts(effectiveDate, isSimulated);
  const [selectedDay, setSelectedDay] = useState<number>(initial.day);
  const [selectedTime, setSelectedTime] = useState<string>(initial.hhmm);

  if (!open) return null;

  const quickPresets = [
    { label: 'Lun–Vie 10:00 (mañana)', day: 2, time: '10:00' },
    { label: 'Lun–Vie 18:00 (tarde)', day: 2, time: '18:00' },
    { label: 'Hoy 21:30 (noche)', day: initial.day, time: '21:30' },
    { label: 'Sábado 11:00', day: 6, time: '11:00' },
    { label: 'Sábado 17:00', day: 6, time: '17:00' },
    { label: 'Domingo 15:00', day: 0, time: '15:00' },
  ];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px]"
    >
      <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Simular día y horario
              </h2>
              <p className="text-xs text-slate-500">
                Probá dónde vas a poder estacionar cuando salgas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
        {/* Day selector */}
        <div>
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Día de la semana
          </label>
          <div className="mt-2 grid grid-cols-7 gap-1.5">
            {DAY_LABELS_SHORT.map((lbl, idx) => (
              <button
                key={lbl}
                type="button"
                onClick={() => setSelectedDay(idx)}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  selectedDay === idx
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Time input */}
        <div className="mt-4">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Hora (Tucumán)
          </label>
          <input
            type="time"
            value={selectedTime}
            onChange={(e) => setSelectedTime(e.target.value)}
            className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-lg font-bold text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
          />
        </div>

        {/* Quick presets */}
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Atajos rápidos
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {quickPresets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setSelectedDay(p.day);
                  setSelectedTime(p.time);
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-100"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Actions */}
        </div>
        <div className="flex shrink-0 gap-2 border-t border-slate-100 bg-white px-5 py-3.5">
          {isSimulated && (
            <button
              type="button"
              onClick={() => {
                onResetLive();
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-4 w-4" />
              Ahora real
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onApplySimulated(buildDateForDayAndTime(selectedDay, selectedTime));
              onClose();
            }}
            className="flex-1 rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white shadow-md transition hover:bg-slate-800 active:scale-[0.99]"
          >
            Ver mapa a esa hora
          </button>
        </div>
      </div>
    </div>
  );
}
