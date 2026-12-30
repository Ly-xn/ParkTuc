import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Inbox,
  MapPin,
  X,
  XCircle,
} from 'lucide-react';
import type { UserReport } from '../types/parking';
import { formatScheduleSummary } from '../lib/scheduleEngine';

interface AdminModerationDrawerProps {
  open: boolean;
  onClose: () => void;
  reports: UserReport[];
  onFlyToCurb: (curbId: string) => void;
  onApprove: (report: UserReport) => Promise<void>;
  onReject: (report: UserReport) => Promise<void>;
}

const STATUS_BADGE: Record<UserReport['suggestedStatus'], { label: string; cls: string }> = {
  free: { label: 'Libre 24 hs', cls: 'bg-emerald-100 text-emerald-800' },
  restricted: { label: 'Con horario', cls: 'bg-amber-100 text-amber-800' },
  paid: { label: 'Medido', cls: 'bg-blue-100 text-blue-800' },
  forbidden: { label: 'Prohibido 24 hs', cls: 'bg-rose-100 text-rose-800' },
};

export function AdminModerationDrawer({
  open,
  onClose,
  reports,
  onFlyToCurb,
  onApprove,
  onReject,
}: AdminModerationDrawerProps) {
  const [tab, setTab] = useState<'pending' | 'reviewed'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedPhoto, setExpandedPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (expandedPhoto) setExpandedPhoto(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, expandedPhoto, onClose]);

  if (!open) return null;

  const filtered = reports.filter((r) =>
    tab === 'pending' ? r.status === 'pending' : r.status !== 'pending'
  );

  const pendingCount = reports.filter((r) => r.status === 'pending').length;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Inbox className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900">
                Cola de reportes
              </h2>
              <p className="text-xs text-slate-500">
                Revisá sugerencias antes de publicarlas en el mapa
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

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-slate-200 bg-slate-50 p-2">
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              tab === 'pending'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Pendientes ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('reviewed')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              tab === 'reviewed'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Historial ({reports.length - pendingCount})
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-3 text-sm font-bold text-slate-700">
                {tab === 'pending'
                  ? 'No hay reportes pendientes'
                  : 'Todavía no hay historial'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Cuando un conductor sugiera un cambio en alguna cuadra, aparecerá acá
                para que lo apruebes en 1 toque.
              </p>
            </div>
          ) : (
            filtered.map((rep) => {
              const badge = STATUS_BADGE[rep.suggestedStatus];
              const isBusy = busyId === rep.id;
              return (
                <div
                  key={rep.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-extrabold text-slate-900 leading-snug">
                      {rep.streetLabel}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  {rep.suggestedSchedules.length > 0 && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-amber-800">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>{formatScheduleSummary(rep.suggestedSchedules)}</span>
                    </p>
                  )}

                  {rep.comment && (
                    <p className="mt-2 rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700">
                      “{rep.comment}”
                    </p>
                  )}

                  {rep.photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setExpandedPhoto(rep.photoDataUrl ?? null)}
                      className="mt-2 block w-full overflow-hidden rounded-xl border border-slate-200"
                    >
                      <img
                        src={rep.photoDataUrl}
                        alt="Foto adjuntada por usuario"
                        className="max-h-36 w-full object-cover"
                      />
                    </button>
                  )}

                  <div className="mt-3 space-y-2">
                    {rep.status === 'pending' ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(rep.id);
                            try {
                              await onApprove(rep);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-500 active:scale-[0.99] disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          Aprobar y aplicar al mapa
                        </button>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onFlyToCurb(rep.curbId);
                              onClose();
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                            Ver en mapa
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyId(rep.id);
                              try {
                                await onReject(rep);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Rechazar
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onFlyToCurb(rep.curbId);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                        >
                          <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                          Ver en mapa
                        </button>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                            rep.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {rep.status === 'approved' ? 'Aprobado' : 'Rechazado'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Fullscreen photo preview */}
      {expandedPhoto && (
        <div
          onClick={() => setExpandedPhoto(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
        >
          <img
            src={expandedPhoto}
            alt="Foto ampliada"
            className="max-h-[90vh] max-w-full rounded-2xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
