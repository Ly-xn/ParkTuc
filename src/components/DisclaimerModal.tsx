import { AlertTriangle, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { SEED_DATASET, getActiveBackend } from '../lib/repository';

interface DisclaimerModalProps {
  open: boolean;
  onClose: () => void;
}

export function DisclaimerModal({ open, onClose }: DisclaimerModalProps) {
  if (!open) return null;
  const backend = getActiveBackend();

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[2px]"
    >
      <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-900 font-display text-lg font-extrabold text-emerald-400">
              P
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900">
                ParkTuc · Microcentro SMT
              </h2>
              <p className="text-xs text-slate-500">
                Mapa comunitario de estacionamiento en la calle
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar guía"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {/* Color legend */}
          <div className="space-y-2 rounded-2xl border border-slate-100 bg-slate-50 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Cómo leer cada vereda
            </p>
            <LegendRow
              color="#10B981"
              title="Verde · Se puede estacionar ahora"
              desc="Vereda libre en este horario (o las 24 hs)."
            />
            <LegendRow
              color="#F59E0B"
              title="Ámbar · Libre, pero vence en menos de 1 hora"
              desc="Te avisa antes de que empiece una restricción horaria."
            />
            <LegendRow
              color="#2563EB"
              title="Azul · Permitido pero medido / pago"
              desc="Dentro del horario de estacionamiento medido."
            />
            <LegendRow
              color="#EF4444"
              title="Rojo · Prohibido ahora"
              desc="Carril exclusivo PIMU, peatonal, semipeatonal, cordón amarillo o franja restringida."
            />
            <LegendRow
              color="#94A3B8"
              dashed
              title="Gris punteado · Sin relevar todavía"
              desc="Aún no verificado en calle. Podés tocar la cuadra y ayudarnos a sumarla."
            />
          </div>

          {/* Right-curb rule note (Ley 24.449) */}
          <div className="mt-3.5 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-950">
            <p className="font-bold text-emerald-900">
              Mano derecha por defecto (Ley 24.449)
            </p>
            <p className="mt-1 text-emerald-900/85">
              En calles de mano única solo se estaciona sobre la{' '}
              <strong>mano derecha del sentido de circulación</strong>; por eso mostramos
              una sola línea limpia de ese lado. La mano izquierda solo aparece si tiene
              una excepción habilitada con cartel.
            </p>
          </div>

          {/* Preloaded regulations note */}
          <div className="mt-3.5 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3.5 text-xs leading-relaxed text-indigo-950">
            <p className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-indigo-600" />
              <span>Zona piloto: {SEED_DATASET.zoneName}</span>
            </p>
            <p className="mt-1 text-indigo-900/80">
              Precargamos las cuadras reales del microcentro con normativa verificable
              (carriles exclusivos de colectivos PIMU, peatonales y semipeatonales de 1
              carril). Las demás cuadras figuran como <em>sin relevar</em> hasta
              confirmarlas en calle desde el Modo Admin o mediante reportes aprobados.
            </p>
          </div>

          {/* Legal warning */}
          <div className="mt-3.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950">
            <p className="flex items-center gap-1.5 font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>Aviso importante</span>
            </p>
            <p className="mt-1 text-amber-900/90">
              ParkTuc es una herramienta orientativa y colaborativa. Las señalizaciones
              municipales pueden cambiar sin aviso: <strong>verificá siempre</strong> los
              carteles verticales, el cordón pintado de amarillo, garajes, rampas y los 5
              metros de esquina antes de dejar tu vehículo.
            </p>
          </div>

          {/* Backend status */}
          <div className="mt-3.5 flex items-center justify-between rounded-2xl border border-slate-200 px-3.5 py-2.5 text-[11px] text-slate-600">
            <span className="flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Almacenamiento actual:
            </span>
            <span className="font-bold text-slate-900">
              {backend === 'supabase' ? 'Supabase (Nube)' : 'Local en navegador (MVP)'}
            </span>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 border-t border-slate-100 bg-white px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white hover:bg-slate-800"
          >
            Entendido, ir al mapa
          </button>
        </div>
      </div>
    </div>
  );
}

function LegendRow({
  color,
  dashed,
  title,
  desc,
}: {
  color: string;
  dashed?: boolean;
  title: string;
  desc: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span
        className="mt-1.5 h-1.5 w-6 shrink-0 rounded-full"
        style={{
          backgroundColor: dashed ? 'transparent' : color,
          borderTop: dashed ? `3px dashed ${color}` : undefined,
        }}
      />
      <div>
        <p className="text-xs font-bold text-slate-900">{title}</p>
        <p className="text-[11px] text-slate-500">{desc}</p>
      </div>
    </div>
  );
}
