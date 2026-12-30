import { useState, type FormEvent } from 'react';
import { Lock, Mail, ShieldCheck, X } from 'lucide-react';
import {
  getAdminPin,
  getSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabaseClient';

interface AdminPinModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AdminPinModal({ open, onClose, onSuccess }: AdminPinModalProps) {
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const expectedPin = getAdminPin();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSupabaseConfigured) {
      if (pin.trim() === expectedPin) {
        setPin('');
        onSuccess();
      } else {
        setErrorMsg('PIN incorrecto. Probá de nuevo.');
      }
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setLoading(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInErr) {
        setErrorMsg('Email o contraseña incorrectos.');
        return;
      }

      const { data: isAdmin, error: rpcErr } = await supabase.rpc('is_admin');
      if (rpcErr || !isAdmin) {
        await supabase.auth.signOut();
        setErrorMsg('Esta cuenta no tiene permisos de administrador en ParkTuc.');
        return;
      }

      setPassword('');
      onSuccess();
    } catch {
      setErrorMsg('Error de conexión al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-[2px]"
    >
      <div className="max-h-full w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900">
                Modo Admin · Relevamiento
              </h2>
              <p className="text-xs text-slate-500">
                Marcá cuadras caminando y moderá reportes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {isSupabaseConfigured ? (
            <>
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Email de administrador
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    autoComplete="email"
                    autoFocus
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="tu-email@gmail.com"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Contraseña
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="••••••••"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Ingresá tu PIN de administrador
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="PIN (ej. 1816)"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-center text-lg font-extrabold tracking-[0.35em] text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none"
                />
              </div>

              <p className="mt-2.5 rounded-xl bg-slate-100 px-3 py-2 text-[11px] text-slate-600">
                Modo local activo · PIN por defecto:{' '}
                <span className="font-mono font-bold text-slate-900">{expectedPin}</span>{' '}
                (configurable en <code className="font-mono">.env</code>).
              </p>
            </div>
          )}

          {errorMsg && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-center text-xs font-semibold text-rose-700">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white shadow-md transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60"
          >
            {loading
              ? 'Verificando…'
              : isSupabaseConfigured
              ? 'Iniciar sesión como Admin'
              : 'Activar Modo Admin'}
          </button>
        </form>
      </div>
    </div>
  );
}
