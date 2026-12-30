import seedJson from '../data/microcentro-seed.json';
import type {
  CurbOverride,
  CurbSegment,
  MicrocentroDataset,
  UserReport,
} from '../types/parking';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

const STORAGE_OVERRIDES_KEY = 'parktuc_curb_overrides_v1';
const STORAGE_REPORTS_KEY = 'parktuc_user_reports_v1';

export const SEED_DATASET = seedJson as unknown as MicrocentroDataset;

export type StorageBackend = 'supabase' | 'local';

export function getActiveBackend(): StorageBackend {
  return isSupabaseConfigured ? 'supabase' : 'local';
}

function readLocalOverrides(): Record<string, CurbOverride> {
  try {
    const raw = localStorage.getItem(STORAGE_OVERRIDES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, CurbOverride>;
  } catch {
    return {};
  }
}

function writeLocalOverrides(overrides: Record<string, CurbOverride>): void {
  try {
    localStorage.setItem(STORAGE_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch (err) {
    console.warn('Could not persist overrides to localStorage:', err);
  }
}

function readLocalReports(): UserReport[] {
  try {
    const raw = localStorage.getItem(STORAGE_REPORTS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as UserReport[];
  } catch {
    return [];
  }
}

function writeLocalReports(reports: UserReport[]): void {
  try {
    localStorage.setItem(STORAGE_REPORTS_KEY, JSON.stringify(reports));
  } catch (err) {
    console.warn('Could not persist reports to localStorage:', err);
  }
}

export function mergeSeedWithOverrides(
  overrides: Record<string, CurbOverride>
): CurbSegment[] {
  return SEED_DATASET.curbs.map((curb) => {
    const ov = overrides[curb.id];
    if (!ov) return curb;
    return {
      ...curb,
      baseStatus: ov.baseStatus,
      schedules: ov.schedules,
      reasonTag: ov.reasonTag,
      notes: ov.notes,
      verificationStatus: ov.verificationStatus,
      source: ov.source,
      lastVerifiedAt: ov.lastVerifiedAt,
      confirmationsCount: ov.confirmationsCount,
    };
  });
}

export async function loadCurbOverrides(): Promise<Record<string, CurbOverride>> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return readLocalOverrides();
  }

  try {
    const { data, error } = await supabase.from('curb_overrides').select('*');
    if (error) throw error;
    const map: Record<string, CurbOverride> = {};
    for (const row of data || []) {
      map[row.curb_id] = {
        curbId: row.curb_id,
        baseStatus: row.base_status,
        schedules: Array.isArray(row.schedules) ? row.schedules : [],
        reasonTag: row.reason_tag ?? null,
        notes: row.notes ?? '',
        verificationStatus: row.verification_status,
        source: row.source ?? 'Relevamiento Admin',
        lastVerifiedAt: row.last_verified_at ?? null,
        confirmationsCount: row.confirmations_count ?? 0,
        updatedAt: row.updated_at,
      };
    }
    writeLocalOverrides(map); // Keep local cache warm
    return map;
  } catch (err) {
    console.error('Supabase loadCurbOverrides failed, falling back to local:', err);
    return readLocalOverrides();
  }
}

export async function saveCurbOverride(override: CurbOverride): Promise<void> {
  const current = readLocalOverrides();
  current[override.curbId] = override;
  writeLocalOverrides(current);

  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('curb_overrides').upsert(
    {
      curb_id: override.curbId,
      base_status: override.baseStatus,
      schedules: override.schedules,
      reason_tag: override.reasonTag,
      notes: override.notes,
      verification_status: override.verificationStatus,
      source: override.source,
      last_verified_at: override.lastVerifiedAt,
      confirmations_count: override.confirmationsCount,
      updated_at: override.updatedAt,
    },
    { onConflict: 'curb_id' }
  );

  if (error) {
    console.error('Supabase saveCurbOverride error:', error);
    throw error;
  }
}

export async function deleteCurbOverride(curbId: string): Promise<void> {
  const current = readLocalOverrides();
  delete current[curbId];
  writeLocalOverrides(current);

  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase.from('curb_overrides').delete().eq('curb_id', curbId);
  if (error) {
    console.error('Supabase deleteCurbOverride error:', error);
    throw error;
  }
}

export async function loadReports(): Promise<UserReport[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return readLocalReports();
  }

  try {
    // curb_reports SELECT is restricted to Admin by RLS; skip if not authenticated
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      return [];
    }

    const { data, error } = await supabase
      .from('curb_reports')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    const reports: UserReport[] = (data || []).map((row) => ({
      id: row.id,
      curbId: row.curb_id,
      streetLabel: row.street_label,
      reason: row.reason,
      suggestedStatus: row.suggested_status,
      suggestedSchedules: Array.isArray(row.suggested_schedules) ? row.suggested_schedules : [],
      comment: row.comment ?? '',
      photoDataUrl: row.photo_url ?? null,
      status: row.status,
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at ?? null,
    }));
    writeLocalReports(reports);
    return reports;
  } catch (err) {
    console.warn('loadReports skipped or failed:', err);
    return [];
  }
}

export async function submitReport(
  input: Omit<UserReport, 'id' | 'status' | 'createdAt' | 'reviewedAt'>
): Promise<UserReport> {
  const report: UserReport = {
    ...input,
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    status: 'pending',
    createdAt: new Date().toISOString(),
    reviewedAt: null,
  };

  const supabase = getSupabaseClient();
  if (supabase) {
    let photoUrl: string | null = input.photoDataUrl ?? null;

    // If user uploaded a data URL photo, upload it to Supabase Storage bucket
    if (photoUrl && photoUrl.startsWith('data:image/')) {
      try {
        const blob = await (await fetch(photoUrl)).blob();
        const filePath = `${report.curbId}/${report.id}.jpg`;
        const { error: uploadErr } = await supabase.storage
          .from('report-photos')
          .upload(filePath, blob, { contentType: 'image/jpeg', upsert: true });
        if (!uploadErr) {
          const { data: pub } = supabase.storage
            .from('report-photos')
            .getPublicUrl(filePath);
          photoUrl = pub.publicUrl;
        }
      } catch (e) {
        console.warn('Storage photo upload skipped:', e);
      }
    }

    // Do NOT chain .select() here because public users only have INSERT permission on curb_reports (strict RLS)
    const { error } = await supabase.from('curb_reports').insert({
      id: report.id,
      curb_id: report.curbId,
      street_label: report.streetLabel,
      reason: report.reason,
      suggested_status: report.suggestedStatus,
      suggested_schedules: report.suggestedSchedules,
      comment: report.comment,
      photo_url: photoUrl,
      status: 'pending',
    });

    if (error) {
      console.error('Supabase submitReport error:', error);
      throw error;
    }

    const saved: UserReport = {
      ...report,
      photoDataUrl: photoUrl,
    };
    const local = [saved, ...readLocalReports()];
    writeLocalReports(local);
    return saved;
  }

  const local = [report, ...readLocalReports()];
  writeLocalReports(local);
  return report;
}

export async function updateReportStatus(
  reportId: string,
  status: 'approved' | 'rejected'
): Promise<void> {
  const reviewedAt = new Date().toISOString();
  const local = readLocalReports().map((r) =>
    r.id === reportId ? { ...r, status, reviewedAt } : r
  );
  writeLocalReports(local);

  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from('curb_reports')
    .update({ status, reviewed_at: reviewedAt })
    .eq('id', reportId);

  if (error) {
    console.error('Supabase updateReportStatus error:', error);
    throw error;
  }
}

/**
 * Compress an uploaded image File to a lightweight JPEG data URL (< 900px wide)
 * so it stores cleanly both in localStorage (MVP) and Supabase Storage.
 */
export function compressImageFile(file: File, maxWidth = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen inválido'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function exportOverridesJson(overrides: Record<string, CurbOverride>): void {
  const payload = {
    app: 'ParkTuc',
    exportedAt: new Date().toISOString(),
    count: Object.keys(overrides).length,
    overrides,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `parktuc-relevamiento-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importOverridesJson(
  file: File
): Promise<Record<string, CurbOverride>> {
  const text = await file.text();
  const parsed = JSON.parse(text) as {
    overrides?: Record<string, CurbOverride>;
  };
  const incoming = parsed.overrides || (parsed as unknown as Record<string, CurbOverride>);
  const merged = { ...readLocalOverrides(), ...incoming };
  writeLocalOverrides(merged);

  const supabase = getSupabaseClient();
  if (supabase) {
    const rows = Object.values(incoming).map((o) => ({
      curb_id: o.curbId,
      base_status: o.baseStatus,
      schedules: o.schedules,
      reason_tag: o.reasonTag,
      notes: o.notes,
      verification_status: o.verificationStatus,
      source: o.source,
      last_verified_at: o.lastVerifiedAt,
      confirmations_count: o.confirmationsCount,
      updated_at: o.updatedAt || new Date().toISOString(),
    }));
    if (rows.length > 0) {
      await supabase.from('curb_overrides').upsert(rows, { onConflict: 'curb_id' });
    }
  }
  return merged;
}
