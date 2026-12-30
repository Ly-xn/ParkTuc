import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, CheckCircle2, Trash2, X } from 'lucide-react';
import type {
  CurbSegment,
  ParkingBaseStatus,
  ReportReason,
  ScheduleWindow,
} from '../types/parking';
import { SCHEDULE_PRESETS } from '../lib/scheduleEngine';
import { compressImageFile } from '../lib/repository';

interface ReportModalProps {
  curb: CurbSegment;
  onClose: () => void;
  onSubmit: (payload: {
    curbId: string;
    streetLabel: string;
    reason: ReportReason;
    suggestedStatus: Exclude<ParkingBaseStatus, 'unverified'>;
    suggestedSchedules: ScheduleWindow[];
    comment: string;
    photoDataUrl: string | null;
  }) => Promise<void>;
}

const REPORT_OPTIONS: {
  reason: ReportReason;
  label: string;
  desc: string;
  suggestedStatus: Exclude<ParkingBaseStatus, 'unverified'>;
  dot: string;
}[] = [
  {
    reason: 'is_free',
    label: 'Sí se puede estacionar (libre)',
    desc: 'Sin cartel prohibitivo ni cordón amarillo',
    suggestedStatus: 'free',
    dot: 'bg-emerald-500',
  },
  {
    reason: 'time_restricted',
    label: 'Tiene restricción por horario',
    desc: 'Ej: "No estacionar de 7 a 21" o carga/descarga',
    suggestedStatus: 'restricted',
    dot: 'bg-amber-500',
  },
  {
    reason: 'is_paid',
    label: 'Es estacionamiento medido / pago',
    desc: 'Permitido pagando en horario habilitado',
    suggestedStatus: 'paid',
    dot: 'bg-blue-600',
  },
  {
    reason: 'sign_forbidden',
    label: 'Prohibido estacionar (cartel 24 hs)',
    desc: 'Cartel fijo, carril exclusivo o parada',
    suggestedStatus: 'forbidden',
    dot: 'bg-rose-500',
  },
  {
    reason: 'yellow_curb',
    label: 'Cordón amarillo / garajes',
    desc: 'Pintado de amarillo o accesos permanentes',
    suggestedStatus: 'forbidden',
    dot: 'bg-rose-500',
  },
];

export function ReportModal({ curb, onClose, onSubmit }: ReportModalProps) {
  const [selectedReason, setSelectedReason] = useState<ReportReason>('sign_forbidden');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('no-park-lv-7-21');
  const [customStart, setCustomStart] = useState('07:00');
  const [customEnd, setCustomEnd] = useState('21:00');
  const [useCustomTime, setUseCustomTime] = useState(false);
  const [comment, setComment] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeOption =
    REPORT_OPTIONS.find((o) => o.reason === selectedReason) ?? REPORT_OPTIONS[0];

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setError(null);
      const compressed = await compressImageFile(file);
      setPhotoDataUrl(compressed);
    } catch {
      setError('No se pudo procesar la foto seleccionada.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    let suggestedSchedules: ScheduleWindow[] = [];
    if (activeOption.suggestedStatus === 'restricted') {
      if (useCustomTime) {
        suggestedSchedules = [
          {
            days: [1, 2, 3, 4, 5],
            startTime: customStart,
            endTime: customEnd,
            effect: 'forbidden',
            label: `Prohibido ${customStart} a ${customEnd}`,
          },
        ];
      } else {
        const preset = SCHEDULE_PRESETS.find((p) => p.id === selectedPresetId);
        suggestedSchedules = preset ? preset.schedules : [];
      }
    } else if (activeOption.suggestedStatus === 'paid') {
      const metered = SCHEDULE_PRESETS.find((p) => p.id === 'metered-smt');
      suggestedSchedules = metered ? metered.schedules : [];
    }

    try {
      await onSubmit({
        curbId: curb.id,
        streetLabel: `${curb.streetName} (${curb.betweenStreets}) · ${curb.cardinalSide}`,
        reason: selectedReason,
        suggestedStatus: activeOption.suggestedStatus,
        suggestedSchedules,
        comment: comment.trim(),
        photoDataUrl,
      });
      setSubmitted(true);
    } catch {
      setError('Hubo un problema al enviar tu sugerencia. Intentá nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px]"
    >
      <div className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {submitted ? (
          <div className="overflow-y-auto p-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="mt-4 font-display text-lg font-extrabold text-slate-900">
              ¡Gracias por colaborar!
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Tu sugerencia para{' '}
              <span className="font-semibold text-slate-900">{curb.streetName}</span>{' '}
              ({curb.cardinalSide}) quedó enviada para revisión. Entre todos armamos el
              mapa de Tucumán.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
            >
              Volver al mapa
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            {/* Sticky Header */}
            <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900">
                  Reportar o sugerir cambio
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {curb.streetName} ({curb.betweenStreets}) ·{' '}
                  <span className="font-semibold text-slate-700">
                    {curb.cardinalSide}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  ¿Qué aplica en esta vereda?
                </p>
                {REPORT_OPTIONS.map((opt) => {
                  const active = selectedReason === opt.reason;
                  return (
                    <button
                      key={opt.reason}
                      type="button"
                      onClick={() => setSelectedReason(opt.reason)}
                      className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition ${
                        active
                          ? 'border-slate-900 bg-slate-900/5 ring-1 ring-slate-900'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span className={`h-3 w-3 shrink-0 rounded-full ${opt.dot}`} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900">{opt.label}</p>
                        <p className="text-xs text-slate-500">{opt.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

            {/* Schedule sub-picker if time restricted */}
            {selectedReason === 'time_restricted' && (
              <div className="mt-3.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
                <p className="text-xs font-bold text-amber-900">
                  ¿Qué horario dice el cartel?
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {SCHEDULE_PRESETS.filter((p) => p.baseStatus === 'restricted').map(
                    (preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setUseCustomTime(false);
                          setSelectedPresetId(preset.id);
                        }}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                          !useCustomTime && selectedPresetId === preset.id
                            ? 'bg-amber-600 text-white'
                            : 'bg-white text-amber-900 border border-amber-200'
                        }`}
                      >
                        {preset.shortLabel}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => setUseCustomTime(true)}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      useCustomTime
                        ? 'bg-amber-600 text-white'
                        : 'bg-white text-amber-900 border border-amber-200'
                    }`}
                  >
                    Otro horario
                  </button>
                </div>

                {useCustomTime && (
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <label className="text-[11px] font-semibold text-amber-900">
                      Desde
                      <input
                        type="time"
                        value={customStart}
                        onChange={(e) => setCustomStart(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </label>
                    <label className="text-[11px] font-semibold text-amber-900">
                      Hasta
                      <input
                        type="time"
                        value={customEnd}
                        onChange={(e) => setCustomEnd(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}

            {/* Comment */}
            <div className="mt-4">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Detalle adicional (opcional)
              </label>
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ej: Hay cartel nuevo a mitad de cuadra, o solo mitad de cuadra tiene cordón amarillo…"
                className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Optional photo of sign */}
            <div className="mt-3.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Foto del cartel o cordón (opcional, ayuda a aprobar más rápido)
              </label>
              {photoDataUrl ? (
                <div className="relative mt-2 overflow-hidden rounded-2xl border border-slate-200">
                  <img
                    src={photoDataUrl}
                    alt="Vista previa del cartel"
                    className="max-h-44 w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl(null)}
                    className="absolute right-2 top-2 rounded-full bg-slate-900/80 p-1.5 text-white hover:bg-slate-900"
                    aria-label="Quitar foto"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-600 transition hover:border-slate-400 hover:bg-slate-100">
                  <Camera className="h-4 w-4 text-slate-500" />
                  <span>Sacar o adjuntar foto del cartel</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {error && (
              <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {error}
              </p>
            )}
            </div>

            {/* Sticky Footer Actions */}
            <div className="flex shrink-0 gap-2 border-t border-slate-100 bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white shadow-md transition hover:bg-slate-800 disabled:opacity-60"
              >
                {submitting ? 'Enviando…' : 'Enviar sugerencia'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
