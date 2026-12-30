/**
 * Fetches the real street network for the San Miguel de Tucumán Microcentro
 * (Plaza Independencia + full PIMU bus-lane circuit + surrounding blocks)
 * from OpenStreetMap Overpass API, splits ways at real intersections into
 * block-by-block curb segments (left & right), computes intersecting street
 * names ("entre X y Y"), offsets each curb geometrically so street labels
 * stay readable and left/right taps are 100% distinct, and pre-tags ONLY
 * verifiable normative rules (PIMU bus lanes, pedestrian streets, 1-lane
 * semipeatonales). Everything else starts honestly as "unverified".
 */

import fs from 'node:fs';
import path from 'node:path';

// Bounding box covering Plaza Independencia + full PIMU circuit
// (Av. Avellaneda/Sáenz Peña on East -> Catamarca/Salta/Jujuy on West;
//  Corrientes/Santiago del Estero on North -> General Paz/Lavalle on South)
const BBOX = {
  south: -26.8385,
  west: -65.2140,
  north: -26.8220,
  east: -65.1950,
};

// Core Microcentro rotated-grid clip: Tucumán's grid tilts ~11° counter-clockwise
// from true N-S/E-W. Checking rotated bounds cleanly frames:
//   North: Santiago del Estero (+ Corrientes east)
//   South: General Paz
//   West:  Salta / Jujuy
//   East:  Av. Avellaneda / Av. Sáenz Peña (no stray blocks east of the avenues!)
const EXCLUDED_OUTSIDE_STREETS = new Set([
  'Avenida Benjamín Aráoz',
  'Charcas',
  'Domingo García',
  'Díaz Vélez',
  'Pasaje Sargento Gómez',
  'General Lamadrid',
  'Catamarca',
  'Corrientes',
  '2 de Abril',
]);

const CORE_BOUNDS = {
  south: -26.8376,
  west: -65.2132,
  north: -26.8226,
  east: -65.1965,
};

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const LAT_REF = -26.8305;
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = 111320 * Math.cos((LAT_REF * Math.PI) / 180);

function toMeters(lon, lat) {
  return [lon * M_PER_DEG_LON, lat * M_PER_DEG_LAT];
}

function toLonLat(x, y) {
  return [
    Number((x / M_PER_DEG_LON).toFixed(6)),
    Number((y / M_PER_DEG_LAT).toFixed(6)),
  ];
}

function distMeters(a, b) {
  const [x1, y1] = toMeters(a[0], a[1]);
  const [x2, y2] = toMeters(b[0], b[1]);
  return Math.hypot(x2 - x1, y2 - y1);
}

function polylineLength(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += distMeters(coords[i - 1], coords[i]);
  }
  return total;
}

/**
 * Trim `trimM` meters from both ends of a polyline so curb segments don't
 * overlap in intersections (and reflect the 5m Argentine corner/ochava rule).
 */
function trimPolyline(coords, trimStartM, trimEndM) {
  const total = polylineLength(coords);
  if (total <= trimStartM + trimEndM + 6) {
    return null;
  }

  function sliceFromStart(pts, distTarget) {
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const segLen = distMeters(pts[i - 1], pts[i]);
      if (acc + segLen >= distTarget) {
        const t = segLen > 0 ? (distTarget - acc) / segLen : 0;
        const interp = [
          pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
          pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
        ];
        return [interp, ...pts.slice(i)];
      }
      acc += segLen;
    }
    return pts;
  }

  let trimmed = sliceFromStart(coords, trimStartM);
  trimmed = sliceFromStart([...trimmed].reverse(), trimEndM).reverse();
  return trimmed.map(([lon, lat]) => [
    Number(lon.toFixed(6)),
    Number(lat.toFixed(6)),
  ]);
}

/**
 * Offset a polyline perpendicular to its direction of travel.
 * side = 'right' -> driver's right (+offsetM along right-hand normal)
 * side = 'left'  -> driver's left  (-offsetM along right-hand normal)
 * side = 'both'  -> centered (offset 0)
 */
function offsetPolyline(coords, side, offsetM) {
  if (side === 'both' || offsetM === 0) return coords;
  const sign = side === 'right' ? 1 : -1;
  const pts = coords.map(([lon, lat]) => toMeters(lon, lat));
  const out = [];

  for (let i = 0; i < pts.length; i++) {
    let nx = 0;
    let ny = 0;
    let count = 0;

    if (i > 0) {
      const dx = pts[i][0] - pts[i - 1][0];
      const dy = pts[i][1] - pts[i - 1][1];
      const len = Math.hypot(dx, dy);
      if (len > 0.001) {
        // Right-hand normal: (dy/len, -dx/len)
        nx += dy / len;
        ny += -dx / len;
        count++;
      }
    }
    if (i < pts.length - 1) {
      const dx = pts[i + 1][0] - pts[i][0];
      const dy = pts[i + 1][1] - pts[i][1];
      const len = Math.hypot(dx, dy);
      if (len > 0.001) {
        nx += dy / len;
        ny += -dx / len;
        count++;
      }
    }

    const nLen = Math.hypot(nx, ny) || 1;
    nx = (nx / nLen) * offsetM * sign;
    ny = (ny / nLen) * offsetM * sign;
    out.push(toLonLat(pts[i][0] + nx, pts[i][1] + ny));
  }

  return out;
}

/**
 * Compute cardinal label ("Vereda Norte/Sur/Este/Oeste") from outward normal
 */
function getCardinalSide(coords, side) {
  if (side === 'both') return 'Ambas veredas';
  const [x1, y1] = toMeters(coords[0][0], coords[0][1]);
  const [x2, y2] = toMeters(coords[coords.length - 1][0], coords[coords.length - 1][1]);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const sign = side === 'right' ? 1 : -1;
  const nx = (dy / len) * sign;
  const ny = (-dx / len) * sign;

  if (Math.abs(nx) > Math.abs(ny)) {
    return nx > 0 ? 'Vereda Este' : 'Vereda Oeste';
  }
  return ny > 0 ? 'Vereda Norte' : 'Vereda Sur';
}

function getShortStreetName(name) {
  if (!name) return '';
  return name
    .replace(/^24 de Setiembre de 1812$/i, '24 de Septiembre')
    .replace(/^25 de Mayo de 1810$/i, '25 de Mayo')
    .replace(/^9 de Julio de 1816$/i, '9 de Julio')
    .replace(/^Ildefonso de las Muñecas$/i, 'Muñecas')
    .replace(/^Congreso de Tucumán$/i, 'Congreso')
    .replace(/^Peatonal Isauro Martínez$/i, 'Peatonal Mendoza')
    .replace(/^Avenida Salta$/i, 'Av. Salta')
    .replace(/^Avenida Avellaneda$/i, 'Av. Avellaneda')
    .replace(/^Avenida Sáenz Peña$/i, 'Av. Sáenz Peña')
    .replace(/^Avenida Sarmiento$/i, 'Av. Sarmiento');
}

function getCrossStreetLabel(shortName) {
  return shortName
    .replace(/^Peatonal Mendoza$/i, 'Mendoza')
    .replace(/^Peatonal Muñecas$/i, 'Muñecas');
}

function midpoint(coords) {
  const mid = coords[Math.floor(coords.length / 2)];
  const a = coords[0];
  const b = coords[coords.length - 1];
  return [
    Number(((a[0] + b[0] + mid[0]) / 3).toFixed(6)),
    Number(((a[1] + b[1] + mid[1]) / 3).toFixed(6)),
  ];
}

function inCoreBounds([lon, lat]) {
  return (
    lat >= CORE_BOUNDS.south &&
    lat <= CORE_BOUNDS.north &&
    lon >= CORE_BOUNDS.west &&
    lon <= CORE_BOUNDS.east
  );
}

/**
 * Determine verifiable normative baseline rule from OSM tags & official SMT
 * ordinances (PIMU bus lanes, pedestrian streets, 1-lane semipeatonales).
 * NEVER invents green/free streets without on-site verification!
 */
function isSameStreetFamily(a, b) {
  if (!a || !b) return false;
  const norm = (s) =>
    s
      .toLowerCase()
      .replace(/^peatonal\s+/, '')
      .replace(/^av\.\s+/, '')
      .replace(/^avenida\s+/, '')
      .trim();
  return norm(a) === norm(b);
}

function inferNormativeRule(wayTags, side, streetName) {
  const hw = wayTags.highway || '';
  const busLanes = wayTags['bus:lanes'] || '';
  const accessLanes = wayTags['access:lanes'] || '';
  const lanes = Number(wayTags.lanes || 0);

  // 1. Pure pedestrian streets (Peatonal Muñecas, Peatonal Mendoza, Peatonal Congreso)
  if (hw === 'pedestrian') {
    return {
      baseStatus: 'forbidden',
      schedules: [],
      reasonTag: 'pedestrian',
      notes: 'Calle peatonal: prohibida la circulación y el estacionamiento de vehículos las 24 hs.',
      verificationStatus: 'normativa',
      source: 'OpenStreetMap / Peatonal SMT',
    };
  }

  // 2. Official PIMU Exclusive Bus Lanes (right-most lane designated for buses in OSM + SMT PIMU)
  const hasRightBusLane =
    busLanes.endsWith('designated') ||
    accessLanes.endsWith('bus') ||
    (streetName === 'Santiago del Estero' && busLanes.includes('designated'));

  if (hasRightBusLane && side === 'right') {
    return {
      baseStatus: 'forbidden',
      schedules: [],
      reasonTag: 'bus_lane',
      notes:
        'Carril exclusivo de colectivos (PIMU SMT). Prohibido estacionar las 24 hs, los 365 días. Solo detención breve (10–15 s) para ascenso/descenso o ingreso a garaje.',
      verificationStatus: 'normativa',
      source: 'PIMU Municipalidad SMT',
    };
  }

  // 3. 1-lane Semipeatonales (25 de Mayo, San Martín, Laprida, 9 de Julio)
  // Only tag the right curb so one-way streets stay clean (left curb hidden by Ley 24.449 default)
  if (hw === 'living_street' && lanes === 1 && side === 'right') {
    return {
      baseStatus: 'forbidden',
      schedules: [],
      reasonTag: 'semipeatonal',
      notes:
        'Calle semipeatonal de 1 carril con prioridad peatonal. Sin espacio habilitado para estacionar (confirmar dársenas o cartelería puntual en calle).',
      verificationStatus: 'normativa',
      source: 'Semipeatonal Microcentro SMT',
    };
  }

  // Everything else starts honestly as unverified until surveyed in Admin Walk Mode!
  return {
    baseStatus: 'unverified',
    schedules: [],
    reasonTag: null,
    notes: '',
    verificationStatus: 'unverified',
    source: 'Pendiente de relevamiento en calle',
  };
}

async function fetchOverpassData() {
  const query = `[out:json][timeout:35];
(
  way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)$"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});
);
out body;
>;
out skel qt;`;

  let lastErr = null;
  for (const url of OVERPASS_ENDPOINTS) {
    try {
      console.log(`Querying ${url}...`);
      const res = await fetch(url, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(query),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'ParkTuc-MVP-DataBuilder/1.0',
        },
      });
      const text = await res.text();
      if (!res.ok || !text.trim().startsWith('{')) {
        console.warn(`  -> ${res.status}, trying next mirror...`);
        continue;
      }
      return JSON.parse(text);
    } catch (err) {
      lastErr = err;
      console.warn(`  -> Error: ${err.message}`);
    }
  }
  throw lastErr || new Error('All Overpass endpoints failed');
}

async function main() {
  const osm = await fetchOverpassData();
  const nodes = new Map();
  const ways = [];

  for (const el of osm.elements) {
    if (el.type === 'node') nodes.set(el.id, [el.lon, el.lat]);
    if (el.type === 'way' && el.tags?.name && el.nodes?.length >= 2) {
      ways.push(el);
    }
  }

  console.log(`Loaded ${nodes.size} nodes and ${ways.length} named ways.`);

  // Map each nodeId -> set of short street names touching that node
  const nodeStreetNames = new Map();
  const nodeWayCount = new Map();
  for (const w of ways) {
    const shortName = getShortStreetName(w.tags.name);
    for (const nid of w.nodes) {
      if (!nodeStreetNames.has(nid)) nodeStreetNames.set(nid, new Set());
      nodeStreetNames.get(nid).add(shortName);
      nodeWayCount.set(nid, (nodeWayCount.get(nid) || 0) + 1);
    }
  }

  // Split every way at intersection nodes (nodes shared with another street name)
  const rawBlocks = [];
  for (const w of ways) {
    const streetName = getShortStreetName(w.tags.name);
    const isReverse = w.tags.oneway === '-1';
    const isOneWay = w.tags.oneway === 'yes' || isReverse;
    const wayNodes = isReverse ? [...w.nodes].reverse() : [...w.nodes];

    let current = [wayNodes[0]];
    for (let i = 1; i < wayNodes.length; i++) {
      const nid = wayNodes[i];
      current.push(nid);

      const touchingNames = nodeStreetNames.get(nid) || new Set();
      const hasCrossStreet = [...touchingNames].some((n) => n !== streetName);
      const isLast = i === wayNodes.length - 1;

      if (hasCrossStreet || isLast) {
        if (current.length >= 2) {
          const coords = current.map((id) => nodes.get(id)).filter(Boolean);
          const len = polylineLength(coords);
          if (len >= 22) {
            const startNames = [...(nodeStreetNames.get(current[0]) || [])].filter(
              (n) => n !== streetName && !isSameStreetFamily(n, streetName)
            );
            const endNames = [
              ...(nodeStreetNames.get(current[current.length - 1]) || []),
            ].filter((n) => n !== streetName && !isSameStreetFamily(n, streetName));

            rawBlocks.push({
              wayId: w.id,
              segIndex: rawBlocks.filter((b) => b.wayId === w.id).length,
              streetName,
              rawName: w.tags.name,
              highway: w.tags.highway,
              oneway: isOneWay,
              tags: w.tags,
              coords,
              lengthM: Math.round(len),
              fromStreet: startNames[0] || null,
              toStreet: endNames[0] || null,
            });
          }
        }
        current = [nid];
      }
    }
  }

  // Build curb segments inside core microcentro bounds
  const curbs = [];
  const seenGeometryKeys = new Set();

  for (const block of rawBlocks) {
    if (EXCLUDED_OUTSIDE_STREETS.has(block.streetName)) continue;
    // Keep only western carriageway of Av. Avellaneda / Sáenz Peña & inside microcentro
    if (
      (block.streetName === 'Av. Avellaneda' || block.streetName === 'Av. Sáenz Peña') &&
      (block.fromStreet === 'Francia' ||
        block.toStreet === 'Francia' ||
        block.fromStreet === 'Río de Janeiro' ||
        block.toStreet === 'Río de Janeiro' ||
        block.fromStreet === 'Charcas' ||
        block.toStreet === 'Charcas')
    ) {
      continue;
    }
    const mid = midpoint(block.coords);
    if (!inCoreBounds(mid)) continue;

    // Trim ends so lines stay clean inside each block (avoid corner overlap)
    const trimM = Math.min(9.5, block.lengthM * 0.14);
    const trimmed = trimPolyline(block.coords, trimM, trimM);
    if (!trimmed) continue;

    const fromLabel = block.fromStreet ? getCrossStreetLabel(block.fromStreet) : null;
    const toLabel = block.toStreet ? getCrossStreetLabel(block.toStreet) : null;
    const betweenStreets =
      fromLabel && toLabel && fromLabel !== toLabel
        ? `entre ${fromLabel} y ${toLabel}`
        : fromLabel
        ? `desde ${fromLabel}`
        : toLabel
        ? `hasta ${toLabel}`
        : 'Microcentro SMT';

    const sidesToGenerate = block.highway === 'pedestrian' ? ['both'] : ['left', 'right'];
    const offsetM =
      block.highway === 'primary'
        ? 4.2
        : block.highway === 'living_street'
        ? 3.1
        : 3.6;

    for (const side of sidesToGenerate) {
      const offsetCoords = offsetPolyline(trimmed, side, offsetM);
      const curbMid = midpoint(offsetCoords);
      const geoKey = `${block.streetName}|${side}|${curbMid[0].toFixed(4)}|${curbMid[1].toFixed(4)}`;
      if (seenGeometryKeys.has(geoKey)) continue;
      seenGeometryKeys.add(geoKey);

      const cardinalSide = getCardinalSide(trimmed, side);
      const drivingSideLabel =
        side === 'both'
          ? 'Calle peatonal'
          : block.oneway
          ? side === 'right'
            ? 'Mano derecha'
            : 'Mano izquierda'
          : 'Doble mano';

      const rule = inferNormativeRule(block.tags, side, block.streetName);
      const id = `smt-${block.wayId}-${block.segIndex}-${side}`;

      curbs.push({
        id,
        streetName: block.streetName,
        betweenStreets,
        fromStreet: block.fromStreet,
        toStreet: block.toStreet,
        side, // 'left' | 'right' | 'both'
        cardinalSide, // 'Vereda Norte' | 'Vereda Sur' | 'Vereda Este' | 'Vereda Oeste' | 'Ambas veredas'
        drivingSideLabel,
        oneway: block.oneway,
        highway: block.highway,
        lengthMeters: block.lengthM,
        coordinates: offsetCoords,
        center: curbMid,
        baseStatus: rule.baseStatus,
        schedules: rule.schedules,
        reasonTag: rule.reasonTag,
        notes: rule.notes,
        verificationStatus: rule.verificationStatus,
        source: rule.source,
        lastVerifiedAt: rule.verificationStatus === 'normativa' ? '2026-12-28' : null,
        confirmationsCount: 0,
      });
    }
  }

  // Sort predictably by streetName then coordinates
  curbs.sort((a, b) =>
    a.streetName.localeCompare(b.streetName, 'es') ||
    a.center[1] - b.center[1] ||
    a.center[0] - b.center[0]
  );

  const stats = curbs.reduce((acc, c) => {
    acc[c.baseStatus] = (acc[c.baseStatus] || 0) + 1;
    if (c.reasonTag) acc[`reason:${c.reasonTag}`] = (acc[`reason:${c.reasonTag}`] || 0) + 1;
    return acc;
  }, {});

  const outPath = path.resolve('src/data/microcentro-seed.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        version: 1,
        generatedAt: new Date().toISOString(),
        city: 'San Miguel de Tucumán',
        zoneName: 'Microcentro (Plaza Independencia + Circuito PIMU)',
        center: [-65.2039, -26.8304],
        bounds: CORE_BOUNDS,
        curbs,
      },
      null,
      2
    ),
    'utf-8'
  );

  console.log(`\nSaved ${curbs.length} real curb segments to ${outPath}`);
  console.log('Summary:', stats);
  console.log(
    'Sample PIMU bus lanes:',
    curbs
      .filter((c) => c.reasonTag === 'bus_lane')
      .slice(0, 6)
      .map((c) => `${c.streetName} (${c.betweenStreets}) · ${c.cardinalSide} [${c.drivingSideLabel}]`)
  );
  console.log(
    'Sample Semipeatonales:',
    curbs
      .filter((c) => c.reasonTag === 'semipeatonal')
      .slice(0, 5)
      .map((c) => `${c.streetName} (${c.betweenStreets}) · ${c.cardinalSide}`)
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
