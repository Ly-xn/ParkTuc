import type { CurbSegment } from '../types/parking';

const LAT_REF = -26.8305;
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = 111320 * Math.cos((LAT_REF * Math.PI) / 180);

export function distanceMeters(a: [number, number], b: [number, number]): number {
  const dx = (b[0] - a[0]) * M_PER_DEG_LON;
  const dy = (b[1] - a[1]) * M_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

/**
 * Find the opposite curb (left <-> right) on the exact same city block!
 * Makes Admin walking surveys 2x faster: tap once to map one sidewalk,
 * tap "Vereda opuesta" to immediately map the other side of the street.
 */
export function findOppositeCurb(
  curb: CurbSegment,
  allCurbs: CurbSegment[]
): CurbSegment | null {
  if (curb.side === 'both') return null;
  const targetSide = curb.side === 'left' ? 'right' : 'left';

  // Fast ID match: smt-<wayId>-<segIdx>-<side>
  const oppositeId = curb.id.replace(/-(left|right)$/, `-${targetSide}`);
  const exact = allCurbs.find((c) => c.id === oppositeId);
  if (exact) return exact;

  // Fallback geometric match on same street + closest center within 22m
  let best: CurbSegment | null = null;
  let bestDist = 25;
  for (const candidate of allCurbs) {
    if (candidate.id === curb.id) continue;
    if (candidate.streetName !== curb.streetName) continue;
    if (candidate.side !== targetSide) continue;
    const d = distanceMeters(curb.center, candidate.center);
    if (d < bestDist) {
      bestDist = d;
      best = candidate;
    }
  }
  return best;
}

/**
 * Find the nearest unverified curb to a GPS coordinate [lon, lat].
 */
export function findNearestUnverifiedCurb(
  point: [number, number],
  curbs: CurbSegment[]
): { curb: CurbSegment; distanceM: number } | null {
  let best: CurbSegment | null = null;
  let bestDist = Infinity;
  for (const c of curbs) {
    if (c.baseStatus !== 'unverified') continue;
    const d = distanceMeters(point, c.center);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best ? { curb: best, distanceM: Math.round(bestDist) } : null;
}

/**
 * Find the closest curb overall to a GPS position (within maxDistM).
 */
export function findClosestCurb(
  point: [number, number],
  curbs: CurbSegment[],
  maxDistM = 45
): { curb: CurbSegment; distanceM: number } | null {
  let best: CurbSegment | null = null;
  let bestDist = maxDistM;
  for (const c of curbs) {
    const d = distanceMeters(point, c.center);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best ? { curb: best, distanceM: Math.round(bestDist) } : null;
}
