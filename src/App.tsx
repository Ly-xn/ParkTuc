import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CurbOverride,
  CurbSegment,
  EvaluatedCurbStatus,
  MapFilters,
  ReasonTag,
  UserReport,
} from './types/parking';
import {
  deleteCurbOverride,
  exportOverridesJson,
  importOverridesJson,
  loadCurbOverrides,
  loadReports,
  mergeSeedWithOverrides,
  saveCurbOverride,
  SEED_DATASET,
  submitReport,
  updateReportStatus,
} from './lib/repository';
import { getSupabaseClient, isSupabaseConfigured } from './lib/supabaseClient';
import { evaluateCurbStatus } from './lib/scheduleEngine';
import { findNearestUnverifiedCurb, findOppositeCurb } from './lib/geometry';
import { ParkingMap, type MapCameraTarget } from './components/ParkingMap';
import { TopControls } from './components/TopControls';
import { TimeSimulatorSheet } from './components/TimeSimulatorSheet';
import { CurbDetailSheet } from './components/CurbDetailSheet';
import { ReportModal } from './components/ReportModal';
import { AdminPinModal } from './components/AdminPinModal';
import { AdminWalkDock } from './components/AdminWalkDock';
import { AdminModerationDrawer } from './components/AdminModerationDrawer';
import { DisclaimerModal } from './components/DisclaimerModal';

interface UndoEntry {
  curbId: string;
  previousOverride: CurbOverride | null;
}

function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return path === '/admin' || window.location.hash.toLowerCase() === '#admin';
}

export default function App() {
  const [overrides, setOverrides] = useState<Record<string, CurbOverride>>({});
  const [reports, setReports] = useState<UserReport[]>([]);
  const [selectedCurbId, setSelectedCurbId] = useState<string | null>(null);

  // Live vs simulated clock
  const [liveNow, setLiveNow] = useState<Date>(() => new Date());
  const [simulatedDate, setSimulatedDate] = useState<Date | null>(null);
  const [timeSheetOpen, setTimeSheetOpen] = useState(false);

  // Filters
  const [filters, setFilters] = useState<MapFilters>({
    showFree: true,
    showPaid: true,
    showForbidden: true,
    showUnverified: true,
  });

  // Modals & Admin Mode (activated via /admin route, hidden from public UI)
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [showLeftSideExceptions, setShowLeftSideExceptions] = useState(false);
  const [pinModalOpen, setPinModalOpen] = useState(() => isAdminRoute());
  const [moderationOpen, setModerationOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // GPS & Camera
  const [userPosition, setUserPosition] = useState<[number, number] | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [followUser, setFollowUser] = useState(false);
  const [cameraTarget, setCameraTarget] = useState<MapCameraTarget | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  // Load persisted overrides & reports + restore active Supabase Admin session
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const ov = await loadCurbOverrides();
      if (!active) return;
      setOverrides(ov);

      const supabase = getSupabaseClient();
      if (supabase && isSupabaseConfigured) {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          const { data: isAdmin } = await supabase.rpc('is_admin');
          if (active && isAdmin) {
            setAdminUnlocked(true);
            if (isAdminRoute()) {
              setIsAdminMode(true);
              setPinModalOpen(false);
            }
            const reps = await loadReports();
            if (active) setReports(reps);
            return;
          }
        }
      }

      const reps = await loadReports();
      if (active) setReports(reps);
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  // Reload moderation reports whenever Admin Mode is activated
  useEffect(() => {
    if (!isAdminMode) return;
    loadReports().then((reps) => setReports(reps));
  }, [isAdminMode]);

  // Sync /admin URL navigation (browser back/forward or manual hash change)
  useEffect(() => {
    const syncRoute = () => {
      if (isAdminRoute()) {
        if (adminUnlocked) {
          setIsAdminMode(true);
        } else {
          setPinModalOpen(true);
        }
      } else {
        setIsAdminMode(false);
        setPinModalOpen(false);
        setFollowUser(false);
      }
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, [adminUnlocked]);

  // Tick real clock every 30s
  useEffect(() => {
    const id = window.setInterval(() => setLiveNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Watch GPS when followUser is enabled in Admin Mode
  useEffect(() => {
    if (!followUser) {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator)) {
      showToast('Este dispositivo no soporta GPS.');
      setFollowUser(false);
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setUserPosition([pos.coords.longitude, pos.coords.latitude]);
      },
      () => {
        showToast('No se pudo obtener tu ubicación GPS.');
        setFollowUser(false);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [followUser, showToast]);

  const allCurbs = useMemo(() => mergeSeedWithOverrides(overrides), [overrides]);

  // Ley Nacional de Tránsito 24.449 Art. 49: on one-way streets you park on the
  // right-hand side by default. Hide unmapped left-hand curbs of one-way streets
  // so the map stays clean & halves surveying effort — while still displaying
  // any left-hand curb explicitly mapped as an exception (or toggled in Admin).
  const curbs = useMemo(() => {
    return allCurbs.filter((c) => {
      if (!c.oneway || c.side !== 'left') return true;
      if (isAdminMode && showLeftSideExceptions) return true;
      if (selectedCurbId === c.id) return true;
      return c.baseStatus !== 'unverified';
    });
  }, [allCurbs, isAdminMode, showLeftSideExceptions, selectedCurbId]);

  const effectiveDate = simulatedDate ?? liveNow;
  const isSimulatedTime = simulatedDate !== null;

  const evaluatedMap = useMemo(() => {
    const map = new Map<string, EvaluatedCurbStatus>();
    for (const c of curbs) {
      map.set(c.id, evaluateCurbStatus(c, effectiveDate, isSimulatedTime));
    }
    return map;
  }, [curbs, effectiveDate, isSimulatedTime]);

  const stats = useMemo(() => {
    let freeNow = 0;
    let paidNow = 0;
    let forbiddenNow = 0;
    let unverified = 0;
    for (const c of curbs) {
      const s = evaluatedMap.get(c.id)?.liveStatus ?? 'unverified';
      if (s === 'free' || s === 'warning') freeNow++;
      else if (s === 'paid') paidNow++;
      else if (s === 'forbidden') forbiddenNow++;
      else unverified++;
    }
    return { freeNow, paidNow, forbiddenNow, unverified, total: curbs.length };
  }, [curbs, evaluatedMap]);

  const adminProgress = useMemo(() => {
    const mapped = curbs.filter((c) => c.baseStatus !== 'unverified').length;
    const verifiedOnSite = curbs.filter(
      (c) => c.verificationStatus === 'verified'
    ).length;
    return { mapped, verifiedOnSite, total: curbs.length };
  }, [curbs]);

  const pendingReports = useMemo(
    () => reports.filter((r) => r.status === 'pending'),
    [reports]
  );

  const pendingReportCurbIds = useMemo(
    () => new Set(pendingReports.map((r) => r.curbId)),
    [pendingReports]
  );

  const selectedCurb: CurbSegment | null = useMemo(
    () => allCurbs.find((c) => c.id === selectedCurbId) ?? null,
    [allCurbs, selectedCurbId]
  );

  const oppositeCurb = useMemo(() => {
    if (!selectedCurb) return null;
    const opp = findOppositeCurb(selectedCurb, allCurbs);
    if (!opp) return null;
    // In regular user mode, only offer "Ver vereda opuesta" if that opposite curb is actually visible/relevant
    if (!isAdminMode && opp.oneway && opp.side === 'left' && opp.baseStatus === 'unverified') {
      return null;
    }
    return opp;
  }, [selectedCurb, allCurbs, isAdminMode]);

  const flyTo = useCallback((center: [number, number], zoom?: number) => {
    setCameraTarget({ center, zoom, nonce: Date.now() + Math.random() });
  }, []);

  const handleToggleFilter = (key: keyof MapFilters) => {
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleAdminMode = async () => {
    if (isAdminMode) {
      setIsAdminMode(false);
      setFollowUser(false);
      if (isAdminRoute()) {
        window.history.pushState({}, '', '/');
      }
      return;
    }
    if (adminUnlocked) {
      setIsAdminMode(true);
      if (!isAdminRoute()) {
        window.history.pushState({}, '', '/admin');
      }
    } else {
      setPinModalOpen(true);
    }
  };

  const handleLocateMe = () => {
    if (!('geolocation' in navigator)) {
      showToast('GPS no disponible en este navegador.');
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        setUserPosition(coords);
        flyTo(coords, 17.5);
        setIsLocating(false);
      },
      () => {
        setIsLocating(false);
        showToast('Permiso de ubicación denegado o sin señal GPS.');
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const handleSaveCurb = async (override: CurbOverride) => {
    const prev = overrides[override.curbId] ?? null;
    setUndoStack((s) => [...s.slice(-19), { curbId: override.curbId, previousOverride: prev }]);
    setOverrides((curr) => ({ ...curr, [override.curbId]: override }));
    try {
      await saveCurbOverride(override);
      showToast('Guardado en el mapa');
    } catch {
      showToast('Guardado localmente (error al sincronizar nube)');
    }
  };

  const handleResetCurb = async (curbId: string) => {
    const prev = overrides[curbId] ?? null;
    setUndoStack((s) => [...s.slice(-19), { curbId, previousOverride: prev }]);
    setOverrides((curr) => {
      const next = { ...curr };
      delete next[curbId];
      return next;
    });
    await deleteCurbOverride(curbId);
    showToast('Restablecido a estado base');
  };

  const handleUndo = async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((s) => s.slice(0, -1));
    if (last.previousOverride) {
      setOverrides((curr) => ({ ...curr, [last.curbId]: last.previousOverride! }));
      await saveCurbOverride(last.previousOverride);
    } else {
      setOverrides((curr) => {
        const next = { ...curr };
        delete next[last.curbId];
        return next;
      });
      await deleteCurbOverride(last.curbId);
    }
    setSelectedCurbId(last.curbId);
    showToast('Cambio deshecho');
  };

  const handleJumpNextUnverified = () => {
    const refPoint = userPosition ?? selectedCurb?.center ?? SEED_DATASET.center;
    const found = findNearestUnverifiedCurb(refPoint, curbs);
    if (!found) {
      showToast('¡Increíble! Todas las cuadras del microcentro ya están relevadas.');
      return;
    }
    setSelectedCurbId(found.curb.id);
    flyTo(found.curb.center, 18);
  };

  const handleImportJson = async (file: File) => {
    try {
      const merged = await importOverridesJson(file);
      setOverrides(merged);
      showToast(`Importadas ${Object.keys(merged).length} veredas`);
    } catch {
      showToast('El archivo JSON no es válido.');
    }
  };

  const handleApproveReport = async (report: UserReport) => {
    const targetCurb = allCurbs.find((c) => c.id === report.curbId);
    const reasonTagMap: Record<UserReport['reason'], ReasonTag> = {
      sign_forbidden: 'sign_no_parking',
      time_restricted: 'sign_no_parking',
      yellow_curb: 'yellow_curb',
      is_free: 'free_verified',
      is_paid: 'metered',
      recent_change: null,
    };

    const override: CurbOverride = {
      curbId: report.curbId,
      baseStatus: report.suggestedStatus,
      schedules: report.suggestedSchedules,
      reasonTag: reasonTagMap[report.reason],
      notes: report.comment || targetCurb?.notes || '',
      verificationStatus: 'community',
      source: 'Aporte comunitario aprobado',
      lastVerifiedAt: new Date().toISOString().slice(0, 10),
      confirmationsCount: (targetCurb?.confirmationsCount ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    };

    await saveCurbOverride(override);
    await updateReportStatus(report.id, 'approved');

    setOverrides((curr) => ({ ...curr, [override.curbId]: override }));
    setReports((curr) =>
      curr.map((r) =>
        r.id === report.id
          ? { ...r, status: 'approved', reviewedAt: new Date().toISOString() }
          : r
      )
    );
    showToast('Reporte aprobado y aplicado al mapa');
  };

  const handleRejectReport = async (report: UserReport) => {
    await updateReportStatus(report.id, 'rejected');
    setReports((curr) =>
      curr.map((r) =>
        r.id === report.id
          ? { ...r, status: 'rejected', reviewedAt: new Date().toISOString() }
          : r
      )
    );
    showToast('Reporte rechazado');
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-100 select-none">
      {/* Vector Map */}
      <ParkingMap
        curbs={curbs}
        evaluatedMap={evaluatedMap}
        selectedCurbId={selectedCurbId}
        onSelectCurb={setSelectedCurbId}
        filters={filters}
        isAdminMode={isAdminMode}
        userPosition={userPosition}
        followUser={followUser}
        cameraTarget={cameraTarget}
        pendingReportCurbIds={pendingReportCurbIds}
      />

      {/* Top Search, Time Pill, Filters & Mode Toggle */}
      <TopControls
        curbs={curbs}
        onSelectSearchResult={(curb) => {
          setSelectedCurbId(curb.id);
          flyTo(curb.center, 17.8);
        }}
        effectiveDate={effectiveDate}
        isSimulatedTime={isSimulatedTime}
        onOpenTimeSimulator={() => setTimeSheetOpen(true)}
        onResetLiveTime={() => setSimulatedDate(null)}
        filters={filters}
        onToggleFilter={handleToggleFilter}
        isAdminMode={isAdminMode}
        onToggleAdminMode={handleToggleAdminMode}
        pendingReportsCount={pendingReports.length}
        onOpenModeration={() => setModerationOpen(true)}
        onOpenInfo={() => setInfoModalOpen(true)}
        onLocateMe={handleLocateMe}
        isLocating={isLocating}
        stats={stats}
      />

      {/* Regular User Toast (when not in Admin Mode) */}
      {!isAdminMode && toastMessage && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center px-4">
          <div className="rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-lg">
            {toastMessage}
          </div>
        </div>
      )}

      {/* Subtle Bottom Hint Pill (Regular Mode when no curb selected) */}
      {!isAdminMode && !selectedCurb && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-safe">
          <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white/95 px-4 py-2.5 shadow-lg shadow-slate-900/10 backdrop-blur-md">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            </div>
            <p className="text-xs font-semibold text-slate-700">
              Tocá una vereda para ver horarios o reportar ·{' '}
              <span className="text-slate-400">Microcentro SMT</span>
            </p>
          </div>
        </div>
      )}

      {/* Regular User Curb Detail Sheet */}
      {!isAdminMode && selectedCurb && (
        <CurbDetailSheet
          curb={selectedCurb}
          evaluated={
            evaluatedMap.get(selectedCurb.id) ?? {
              liveStatus: 'unverified',
              headline: 'Sin relevar',
              subline: '',
            }
          }
          hasOppositeCurb={Boolean(oppositeCurb)}
          onSelectOppositeCurb={() => {
            if (oppositeCurb) setSelectedCurbId(oppositeCurb.id);
          }}
          onOpenReport={() => setReportModalOpen(true)}
          onClose={() => setSelectedCurbId(null)}
        />
      )}

      {/* Admin Walking Survey Dock */}
      {isAdminMode && (
        <AdminWalkDock
          selectedCurb={selectedCurb}
          hasOppositeCurb={Boolean(oppositeCurb)}
          onSelectOppositeCurb={() => {
            if (oppositeCurb) setSelectedCurbId(oppositeCurb.id);
          }}
          onSaveCurb={handleSaveCurb}
          onResetCurb={handleResetCurb}
          onCloseSelection={() => setSelectedCurbId(null)}
          canUndo={undoStack.length > 0}
          onUndo={handleUndo}
          followUser={followUser}
          onToggleFollowUser={() => setFollowUser((f) => !f)}
          onJumpNextUnverified={handleJumpNextUnverified}
          onExportJson={() => {
            exportOverridesJson(overrides);
            showToast('Backup JSON descargado');
          }}
          onImportJson={handleImportJson}
          progress={adminProgress}
          showLeftSideExceptions={showLeftSideExceptions}
          onToggleLeftSideExceptions={() =>
            setShowLeftSideExceptions((prev) => !prev)
          }
          toastMessage={toastMessage}
        />
      )}

      {/* Time Simulator Modal */}
      <TimeSimulatorSheet
        open={timeSheetOpen}
        onClose={() => setTimeSheetOpen(false)}
        effectiveDate={effectiveDate}
        isSimulated={isSimulatedTime}
        onApplySimulated={(d) => setSimulatedDate(d)}
        onResetLive={() => setSimulatedDate(null)}
      />

      {/* User Report Modal */}
      {reportModalOpen && selectedCurb && (
        <ReportModal
          curb={selectedCurb}
          onClose={() => setReportModalOpen(false)}
          onSubmit={async (payload) => {
            const created = await submitReport(payload);
            setReports((prev) => [created, ...prev]);
          }}
        />
      )}

      {/* Admin PIN Gate (triggered at /admin) */}
      <AdminPinModal
        open={pinModalOpen}
        onClose={() => {
          setPinModalOpen(false);
          if (isAdminRoute() && !isAdminMode) {
            window.history.replaceState({}, '', '/');
          }
        }}
        onSuccess={() => {
          setAdminUnlocked(true);
          setPinModalOpen(false);
          setIsAdminMode(true);
          if (!isAdminRoute()) {
            window.history.pushState({}, '', '/admin');
          }
          showToast('Modo Admin activado · ¡A relevar!');
        }}
      />

      {/* Admin Report Moderation Queue */}
      <AdminModerationDrawer
        open={moderationOpen}
        onClose={() => setModerationOpen(false)}
        reports={reports}
        onFlyToCurb={(curbId) => {
          const target = allCurbs.find((c) => c.id === curbId);
          if (target) {
            setSelectedCurbId(target.id);
            flyTo(target.center, 18);
          }
        }}
        onApprove={handleApproveReport}
        onReject={handleRejectReport}
      />

      {/* Guide & Legal Disclaimer Modal */}
      <DisclaimerModal
        open={infoModalOpen}
        onClose={() => setInfoModalOpen(false)}
      />
    </div>
  );
}
