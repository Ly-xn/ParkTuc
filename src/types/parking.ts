export type ParkingBaseStatus =
  | 'free'       // Libre 24 hs (verde)
  | 'restricted' // Permitido con restricciones horarias (ej. No estacionar Lun-Vie 7-21)
  | 'paid'       // Estacionamiento medido / pago en franja horaria
  | 'forbidden'  // Prohibido 24 hs (carril exclusivo, cordón amarillo, peatonal, etc.)
  | 'unverified'; // Aún sin relevar en calle

export type LiveParkingStatus = 'free' | 'warning' | 'paid' | 'forbidden' | 'unverified';

export type VerificationStatus = 'verified' | 'normativa' | 'community' | 'unverified';

export type CurbSide = 'left' | 'right' | 'both';

export type ReasonTag =
  | 'bus_lane'
  | 'pedestrian'
  | 'semipeatonal'
  | 'yellow_curb'
  | 'sign_no_parking'
  | 'loading_zone'
  | 'bus_stop'
  | 'garage_hospital'
  | 'school_zone'
  | 'metered'
  | 'free_verified'
  | null;

export interface ScheduleWindow {
  /** 0 = Domingo, 1 = Lunes, ..., 6 = Sábado */
  days: number[];
  /** HH:mm in 24h format, e.g. "07:00" */
  startTime: string;
  /** HH:mm in 24h format, e.g. "21:00" */
  endTime: string;
  /** Effect while inside this window */
  effect: 'forbidden' | 'paid';
  label?: string;
}

export interface CurbSegment {
  id: string;
  streetName: string;
  betweenStreets: string;
  fromStreet: string | null;
  toStreet: string | null;
  side: CurbSide;
  cardinalSide: string;
  drivingSideLabel: string;
  oneway: boolean;
  highway: string;
  lengthMeters: number;
  coordinates: [number, number][];
  center: [number, number];
  baseStatus: ParkingBaseStatus;
  schedules: ScheduleWindow[];
  reasonTag: ReasonTag;
  notes: string;
  verificationStatus: VerificationStatus;
  source: string;
  lastVerifiedAt: string | null;
  confirmationsCount: number;
}

export interface CurbOverride {
  curbId: string;
  baseStatus: ParkingBaseStatus;
  schedules: ScheduleWindow[];
  reasonTag: ReasonTag;
  notes: string;
  verificationStatus: VerificationStatus;
  source: string;
  lastVerifiedAt: string | null;
  confirmationsCount: number;
  updatedAt: string;
}

export interface EvaluatedCurbStatus {
  liveStatus: LiveParkingStatus;
  headline: string;
  subline: string;
  activeWindowLabel?: string;
  minutesUntilChange?: number;
}

export type ReportReason =
  | 'sign_forbidden'
  | 'time_restricted'
  | 'yellow_curb'
  | 'is_free'
  | 'is_paid'
  | 'recent_change';

export interface UserReport {
  id: string;
  curbId: string;
  streetLabel: string;
  reason: ReportReason;
  suggestedStatus: Exclude<ParkingBaseStatus, 'unverified'>;
  suggestedSchedules: ScheduleWindow[];
  comment: string;
  photoDataUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  reviewedAt?: string | null;
}

export interface MicrocentroDataset {
  version: number;
  generatedAt: string;
  city: string;
  zoneName: string;
  center: [number, number];
  bounds: {
    south: number;
    west: number;
    north: number;
    east: number;
  };
  curbs: CurbSegment[];
}

export interface MapFilters {
  showFree: boolean;
  showPaid: boolean;
  showForbidden: boolean;
  showUnverified: boolean;
}
