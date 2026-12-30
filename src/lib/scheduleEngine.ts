import type {
  CurbSegment,
  EvaluatedCurbStatus,
  LiveParkingStatus,
  ReasonTag,
  ScheduleWindow,
} from '../types/parking';

export const DAY_LABELS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;
export const DAY_LABELS_FULL = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export const REASON_TAG_LABELS: Record<Exclude<ReasonTag, null>, string> = {
  bus_lane: 'Carril exclusivo de colectivos (PIMU)',
  pedestrian: 'Calle peatonal',
  semipeatonal: 'Calle semipeatonal (1 carril)',
  yellow_curb: 'Cordón amarillo',
  sign_no_parking: 'Cartel de prohibido estacionar',
  loading_zone: 'Carga y descarga',
  bus_stop: 'Parada de colectivo',
  garage_hospital: 'Garajes / Sanatorio / Acceso',
  school_zone: 'Horario escolar / Ascenso y descenso',
  metered: 'Estacionamiento medido',
  free_verified: 'Verificado libre en calle',
};

export interface SchedulePreset {
  id: string;
  label: string;
  shortLabel: string;
  baseStatus: 'restricted' | 'paid';
  reasonTag: ReasonTag;
  schedules: ScheduleWindow[];
}

export const SCHEDULE_PRESETS: SchedulePreset[] = [
  {
    id: 'no-park-lv-7-21',
    label: 'Prohibido Lun–Vie 07:00 a 21:00',
    shortLabel: 'No est. L–V 7–21',
    baseStatus: 'restricted',
    reasonTag: 'sign_no_parking',
    schedules: [
      {
        days: [1, 2, 3, 4, 5],
        startTime: '07:00',
        endTime: '21:00',
        effect: 'forbidden',
        label: 'No estacionar Lun–Vie 07 a 21 hs',
      },
    ],
  },
  {
    id: 'no-park-ls-7-21',
    label: 'Prohibido Lun–Vie 07–21 y Sáb 08–14',
    shortLabel: 'No est. L–V / Sáb mañ.',
    baseStatus: 'restricted',
    reasonTag: 'sign_no_parking',
    schedules: [
      {
        days: [1, 2, 3, 4, 5],
        startTime: '07:00',
        endTime: '21:00',
        effect: 'forbidden',
        label: 'No estacionar Lun–Vie 07 a 21 hs',
      },
      {
        days: [6],
        startTime: '08:00',
        endTime: '14:00',
        effect: 'forbidden',
        label: 'No estacionar Sáb 08 a 14 hs',
      },
    ],
  },
  {
    id: 'loading-7-12',
    label: 'Carga y descarga Lun–Sáb 07:00 a 12:00',
    shortLabel: 'Carga/desc. 7–12',
    baseStatus: 'restricted',
    reasonTag: 'loading_zone',
    schedules: [
      {
        days: [1, 2, 3, 4, 5, 6],
        startTime: '07:00',
        endTime: '12:00',
        effect: 'forbidden',
        label: 'Carga y descarga 07 a 12 hs',
      },
    ],
  },
  {
    id: 'school-7-19',
    label: 'Horario escolar Lun–Vie 07:00 a 19:00',
    shortLabel: 'Escolar L–V 7–19',
    baseStatus: 'restricted',
    reasonTag: 'school_zone',
    schedules: [
      {
        days: [1, 2, 3, 4, 5],
        startTime: '07:00',
        endTime: '19:00',
        effect: 'forbidden',
        label: 'Reserva escolar Lun–Vie 07 a 19 hs',
      },
    ],
  },
  {
    id: 'metered-smt',
    label: 'Medido Lun–Vie 08–21 y Sáb 08–14',
    shortLabel: 'Medido L–V / Sáb mañ.',
    baseStatus: 'paid',
    reasonTag: 'metered',
    schedules: [
      {
        days: [1, 2, 3, 4, 5],
        startTime: '08:00',
        endTime: '21:00',
        effect: 'paid',
        label: 'Estacionamiento medido 08 a 21 hs',
      },
      {
        days: [6],
        startTime: '08:00',
        endTime: '14:00',
        effect: 'paid',
        label: 'Estacionamiento medido Sáb 08 a 14 hs',
      },
    ],
  },
];

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Extract day-of-week (0..6) and minutes-from-midnight in Tucumán local time
 * (America/Argentina/Tucuman, UTC-3) unless already working with a simulated Date.
 */
export function getTucumanTimeParts(date: Date, isSimulated = false): {
  day: number;
  minutes: number;
  hhmm: string;
  dayName: string;
} {
  if (isSimulated) {
    const day = date.getDay();
    const h = date.getHours();
    const m = date.getMinutes();
    return {
      day,
      minutes: h * 60 + m,
      hhmm: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      dayName: DAY_LABELS_FULL[day],
    };
  }

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Argentina/Tucuman',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const wdMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const wdStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
    const hourVal = Number(parts.find((p) => p.type === 'hour')?.value ?? '12') % 24;
    const minVal = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const day = wdMap[wdStr] ?? date.getDay();

    return {
      day,
      minutes: hourVal * 60 + minVal,
      hhmm: `${String(hourVal).padStart(2, '0')}:${String(minVal).padStart(2, '0')}`,
      dayName: DAY_LABELS_FULL[day],
    };
  } catch {
    const day = date.getDay();
    const h = date.getHours();
    const m = date.getMinutes();
    return {
      day,
      minutes: h * 60 + m,
      hhmm: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      dayName: DAY_LABELS_FULL[day],
    };
  }
}

function isInsideWindow(window: ScheduleWindow, day: number, minutes: number): boolean {
  if (!window.days.includes(day)) return false;
  const start = parseMinutes(window.startTime);
  const end = parseMinutes(window.endTime);
  if (start <= end) {
    return minutes >= start && minutes < end;
  }
  // Overnight window (e.g. 22:00 - 06:00)
  return minutes >= start || minutes < end;
}

function formatDuration(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatDaysCompact(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return 'Todos los días';
  if (sorted.join(',') === '1,2,3,4,5') return 'Lun a Vie';
  if (sorted.join(',') === '1,2,3,4,5,6') return 'Lun a Sáb';
  if (sorted.join(',') === '0,6') return 'Sáb y Dom';
  return sorted.map((d) => DAY_LABELS_SHORT[d]).join(', ');
}

export function formatScheduleSummary(schedules: ScheduleWindow[]): string {
  if (!schedules || schedules.length === 0) return '';
  return schedules
    .map((w) => {
      const prefix = w.effect === 'paid' ? 'Medido' : 'Prohibido';
      return `${prefix} ${formatDaysCompact(w.days)} ${w.startTime}–${w.endTime}`;
    })
    .join(' · ');
}

/**
 * Evaluate a curb segment's real-time parking status at `atDate`.
 */
export function evaluateCurbStatus(
  curb: CurbSegment,
  atDate: Date,
  isSimulated = false
): EvaluatedCurbStatus {
  if (curb.baseStatus === 'unverified') {
    return {
      liveStatus: 'unverified',
      headline: 'Sin relevar todavía',
      subline: 'Verificá carteles y cordón amarillo en el lugar o ayudanos reportándola.',
    };
  }

  if (curb.baseStatus === 'forbidden') {
    const reasonText = curb.reasonTag ? REASON_TAG_LABELS[curb.reasonTag] : 'Prohibido estacionar las 24 hs';
    return {
      liveStatus: 'forbidden',
      headline: 'Prohibido estacionar',
      subline: `${reasonText} · Rige las 24 hs.`,
    };
  }

  if (curb.baseStatus === 'free' && curb.schedules.length === 0) {
    return {
      liveStatus: 'free',
      headline: 'Se puede estacionar',
      subline: 'Libre las 24 hs (respetá garajes, rampas y 5 m de esquina).',
    };
  }

  const { day, minutes } = getTucumanTimeParts(atDate, isSimulated);

  // Check active window right now
  for (const w of curb.schedules) {
    if (isInsideWindow(w, day, minutes)) {
      const endMin = parseMinutes(w.endTime);
      const minsLeft = endMin > minutes ? endMin - minutes : 24 * 60 - minutes + endMin;

      if (w.effect === 'forbidden') {
        return {
          liveStatus: 'forbidden',
          headline: 'Prohibido ahora',
          subline: `Se libera a las ${w.endTime} hs (en ${formatDuration(minsLeft)}).`,
          activeWindowLabel: w.label || formatScheduleSummary([w]),
          minutesUntilChange: minsLeft,
        };
      }

      return {
        liveStatus: 'paid',
        headline: 'Permitido · Medido ahora',
        subline: `Estacionamiento pago hasta las ${w.endTime} hs (luego libre).`,
        activeWindowLabel: w.label || formatScheduleSummary([w]),
        minutesUntilChange: minsLeft,
      };
    }
  }

  // Not currently inside any restricted/paid window -> FREE right now!
  // Check if a forbidden/paid window starts soon today (within 60 minutes)
  let soonestMinutes: number | null = null;
  let soonestWindow: ScheduleWindow | null = null;

  for (const w of curb.schedules) {
    if (!w.days.includes(day)) continue;
    const startMin = parseMinutes(w.startTime);
    if (startMin > minutes) {
      const diff = startMin - minutes;
      if (soonestMinutes === null || diff < soonestMinutes) {
        soonestMinutes = diff;
        soonestWindow = w;
      }
    }
  }

  if (soonestWindow && soonestMinutes !== null && soonestMinutes <= 60) {
    const verb = soonestWindow.effect === 'paid' ? 'Pasa a medido' : 'Se prohíbe';
    return {
      liveStatus: soonestWindow.effect === 'forbidden' ? 'warning' : 'free',
      headline:
        soonestWindow.effect === 'forbidden'
          ? `Libre ahora · ${verb} pronto`
          : 'Se puede estacionar gratis ahora',
      subline: `${verb} a las ${soonestWindow.startTime} hs (en ${formatDuration(soonestMinutes)}).`,
      minutesUntilChange: soonestMinutes,
    };
  }

  if (soonestWindow && soonestMinutes !== null) {
    const verb = soonestWindow.effect === 'paid' ? 'Medido desde' : 'Restricción desde';
    return {
      liveStatus: 'free',
      headline: 'Se puede estacionar ahora',
      subline: `Libre hoy hasta las ${soonestWindow.startTime} hs (${verb} las ${soonestWindow.startTime}).`,
      minutesUntilChange: soonestMinutes,
    };
  }

  // No more windows today
  return {
    liveStatus: 'free',
    headline: 'Se puede estacionar ahora',
    subline:
      curb.baseStatus === 'paid'
        ? 'Sin cobro por el resto del día (fuera de horario medido).'
        : 'Libre por el resto del día (fuera de horario restringido).',
  };
}

export const LIVE_STATUS_META: Record<
  LiveParkingStatus,
  {
    color: string;
    bgSoft: string;
    text: string;
    border: string;
    label: string;
    shortLabel: string;
  }
> = {
  free: {
    color: '#10B981',
    bgSoft: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    label: 'Permitido ahora',
    shortLabel: 'Libre',
  },
  warning: {
    color: '#F59E0B',
    bgSoft: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
    label: 'Libre (vence pronto)',
    shortLabel: 'Vence pronto',
  },
  paid: {
    color: '#2563EB',
    bgSoft: 'bg-blue-50',
    text: 'text-blue-700',
    border: 'border-blue-200',
    label: 'Medido / Pago',
    shortLabel: 'Medido',
  },
  forbidden: {
    color: '#EF4444',
    bgSoft: 'bg-rose-50',
    text: 'text-rose-700',
    border: 'border-rose-200',
    label: 'Prohibido',
    shortLabel: 'Prohibido',
  },
  unverified: {
    color: '#94A3B8',
    bgSoft: 'bg-slate-100',
    text: 'text-slate-600',
    border: 'border-slate-200',
    label: 'Sin relevar',
    shortLabel: 'Sin relevar',
  },
};
