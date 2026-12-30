import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Flag,
  HelpCircle,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import type { CurbSegment, EvaluatedCurbStatus } from '../types/parking';
import {
  formatDaysCompact,
  LIVE_STATUS_META,
  REASON_TAG_LABELS,
} from '../lib/scheduleEngine';

interface CurbDetailSheetProps {
  curb: CurbSegment;
  evaluated: EvaluatedCurbStatus;
  hasOppositeCurb: boolean;
  onSelectOppositeCurb: () => void;
  onOpenReport: () => void;
  onClose: () => void;
}

export function CurbDetailSheet({
  curb,
  evaluated,
  hasOppositeCurb,
  onSelectOppositeCurb,
  onOpenReport,
  onClose,
}: CurbDetailSheetProps) {
  const meta = LIVE_STATUS_META[evaluated.liveStatus];

  const verificationBadge = (() => {
    switch (curb.verificationStatus) {
      case 'verified':
        return {
          icon: CheckCircle2,
          label: curb.lastVerifiedAt
            ? `Verificado en calle · ${curb.lastVerifiedAt}`
            : 'Verificado en calle',
          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        };
      case 'normativa':
        return {
          icon: BookOpen,
          label: `Según normativa · ${curb.source}`,
          cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        };
      case 'community':
        return {
          icon: Users,
          label:
            curb.confirmationsCount > 1
              ? `Aporte comunitario (${curb.confirmationsCount} confirmaciones)`
              : 'Aporte comunitario aprobado',
          cls: 'bg-teal-50 text-teal-700 border-teal-200',
        };
      default:
        return {
          icon: HelpCircle,
          label: 'Todavía sin relevar en calle',
          cls: 'bg-slate-100 text-slate-600 border-slate-200',
        };
    }
  })();

  const VerifIcon = verificationBadge.icon;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-safe">
      <div className="pointer-events-auto max-h-[calc(100dvh-5.5rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-3xl border border-slate-200/90 bg-white p-4 shadow-2xl shadow-slate-900/20">
        {/* Grabber + header */}
        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-slate-200" />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold leading-tight text-slate-900">
              {curb.streetName}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              {curb.betweenStreets}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-white">
                {curb.cardinalSide}
              </span>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                {curb.drivingSideLabel}
              </span>
              {hasOppositeCurb && (
                <button
                  type="button"
                  onClick={onSelectOppositeCurb}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 active:scale-95"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                  Ver vereda opuesta
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar detalle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live status hero banner */}
        <div
          className={`mt-3.5 rounded-2xl border p-3.5 ${meta.bgSoft} ${meta.border}`}
        >
          <div className="flex items-center gap-2">
            <span
              className="h-3 w-3 shrink-0 rounded-full ring-4 ring-white/70"
              style={{ backgroundColor: meta.color }}
            />
            <span className={`font-display text-sm font-extrabold ${meta.text}`}>
              {evaluated.headline}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-700">
            {evaluated.subline}
          </p>
        </div>

        {/* Schedule windows breakdown */}
        {curb.schedules.length > 0 && (
          <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Horarios de restricción</span>
            </div>
            <ul className="mt-1.5 space-y-1">
              {curb.schedules.map((w, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between text-xs text-slate-700"
                >
                  <span className="font-medium">
                    {w.effect === 'paid' ? 'Estacionamiento medido' : 'No estacionar'} ·{' '}
                    {formatDaysCompact(w.days)}
                  </span>
                  <span className="font-bold tabular-nums text-slate-900">
                    {w.startTime} – {w.endTime}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Notes / reason detail */}
        {(curb.notes || (curb.reasonTag && curb.baseStatus !== 'unverified')) && (
          <div className="mt-3 text-xs leading-relaxed text-slate-600">
            {curb.notes ? (
              <p>{curb.notes}</p>
            ) : curb.reasonTag ? (
              <p>{REASON_TAG_LABELS[curb.reasonTag]}.</p>
            ) : null}
          </div>
        )}

        {/* Trust badge */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${verificationBadge.cls}`}
          >
            <VerifIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{verificationBadge.label}</span>
          </span>
        </div>

        {/* Legal disclaimer + Report CTA */}
        <div className="mt-3.5 flex flex-col gap-2.5 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-500">
            {evaluated.liveStatus === 'forbidden' ? (
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
            )}
            <span>
              Datos orientativos. En calles de mano única solo se estaciona a la derecha
              (Ley 24.449), verificá carteles y cordón en el lugar.
            </span>
          </p>

          <button
            type="button"
            onClick={onOpenReport}
            className="flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.98]"
          >
            <Flag className="h-3.5 w-3.5 text-amber-400" />
            <span>
              {curb.baseStatus === 'unverified'
                ? 'Ayudar a relevar'
                : 'Reportar error / sugerir'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
