import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl';
import type {
  CurbSegment,
  EvaluatedCurbStatus,
  MapFilters,
} from '../types/parking';
import { LIVE_STATUS_META } from '../lib/scheduleEngine';
import { SEED_DATASET } from '../lib/repository';

export interface MapCameraTarget {
  center: [number, number];
  zoom?: number;
  nonce: number;
}

interface ParkingMapProps {
  curbs: CurbSegment[];
  evaluatedMap: Map<string, EvaluatedCurbStatus>;
  selectedCurbId: string | null;
  onSelectCurb: (curbId: string | null) => void;
  filters: MapFilters;
  isAdminMode: boolean;
  userPosition: [number, number] | null;
  followUser: boolean;
  cameraTarget: MapCameraTarget | null;
  pendingReportCurbIds: Set<string>;
}

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

function buildCurbsGeoJson(
  curbs: CurbSegment[],
  evaluatedMap: Map<string, EvaluatedCurbStatus>,
  filters: MapFilters,
  isAdminMode: boolean,
  pendingReportCurbIds: Set<string>
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];

  for (const curb of curbs) {
    const evalRes = evaluatedMap.get(curb.id);
    const liveStatus = evalRes?.liveStatus ?? 'unverified';

    // In Admin Mode we always show all curbs so nothing gets hidden while surveying
    if (!isAdminMode) {
      if ((liveStatus === 'free' || liveStatus === 'warning') && !filters.showFree) {
        continue;
      }
      if (liveStatus === 'paid' && !filters.showPaid) {
        continue;
      }
      if (liveStatus === 'forbidden' && !filters.showForbidden) {
        continue;
      }
      if (liveStatus === 'unverified' && !filters.showUnverified) {
        continue;
      }
    }

    features.push({
      type: 'Feature',
      id: curb.id,
      properties: {
        id: curb.id,
        streetName: curb.streetName,
        betweenStreets: curb.betweenStreets,
        cardinalSide: curb.cardinalSide,
        liveStatus,
        color: LIVE_STATUS_META[liveStatus].color,
        isUnverified: liveStatus === 'unverified' ? 1 : 0,
        isPedestrian: curb.side === 'both' ? 1 : 0,
        hasPendingReport: pendingReportCurbIds.has(curb.id) ? 1 : 0,
        verificationStatus: curb.verificationStatus,
      },
      geometry: {
        type: 'LineString',
        coordinates: curb.coordinates,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

function buildZoneOutlineGeoJson(): GeoJSON.FeatureCollection {
  const { south, west, north, east } = SEED_DATASET.bounds;
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: SEED_DATASET.zoneName },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [west, south],
              [east, south],
              [east, north],
              [west, north],
              [west, south],
            ],
          ],
        },
      },
    ],
  };
}

function buildPendingMarkersGeoJson(
  curbs: CurbSegment[],
  pendingReportCurbIds: Set<string>
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const curb of curbs) {
    if (!pendingReportCurbIds.has(curb.id)) continue;
    features.push({
      type: 'Feature',
      properties: { id: curb.id },
      geometry: {
        type: 'Point',
        coordinates: curb.center,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

export function ParkingMap({
  curbs,
  evaluatedMap,
  selectedCurbId,
  onSelectCurb,
  filters,
  isAdminMode,
  userPosition,
  followUser,
  cameraTarget,
  pendingReportCurbIds,
}: ParkingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const onSelectCurbRef = useRef(onSelectCurb);
  onSelectCurbRef.current = onSelectCurb;

  const curbsGeoJson = useMemo(
    () =>
      buildCurbsGeoJson(
        curbs,
        evaluatedMap,
        filters,
        isAdminMode,
        pendingReportCurbIds
      ),
    [curbs, evaluatedMap, filters, isAdminMode, pendingReportCurbIds]
  );

  const pendingGeoJson = useMemo(
    () => buildPendingMarkersGeoJson(curbs, pendingReportCurbIds),
    [curbs, pendingReportCurbIds]
  );

  const latestCurbsGeoJsonRef = useRef(curbsGeoJson);
  latestCurbsGeoJsonRef.current = curbsGeoJson;

  const latestPendingGeoJsonRef = useRef(pendingGeoJson);
  latestPendingGeoJsonRef.current = pendingGeoJson;

  // Initialize MapLibre GL map
  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: SEED_DATASET.center,
      zoom: 15.6,
      minZoom: 13.5,
      maxZoom: 19.5,
      pitch: 0,
      attributionControl: { compact: true },
    });

    mapRef.current = map;

    map.on('error', (e) => {
      if (e.error && String(e.error).includes('Failed to fetch')) {
        setMapError('No se pudieron cargar los mapas base. Revisá tu conexión a internet.');
      }
    });

    map.on('load', () => {
      setMapError(null);
      const style = map.getStyle();

      // Find the FIRST text/road label layer so ALL curb lines sit strictly UNDER street names!
      const firstLabelLayer = style.layers?.find(
        (layer) =>
          layer.type === 'symbol' &&
          Boolean((layer.layout as Record<string, unknown> | undefined)?.['text-field'])
      );
      const beforeId = firstLabelLayer?.id;

      // 1. Microcentro pilot zone subtle boundary
      map.addSource('microcentro-zone', {
        type: 'geojson',
        data: buildZoneOutlineGeoJson(),
      });
      map.addLayer(
        {
          id: 'microcentro-zone-outline',
          type: 'line',
          source: 'microcentro-zone',
          paint: {
            'line-color': '#64748B',
            'line-width': 1.5,
            'line-opacity': 0.35,
            'line-dasharray': [4, 4],
          },
        },
        beforeId
      );

      // 2. Curb segments source
      map.addSource('curbs', {
        type: 'geojson',
        data: latestCurbsGeoJsonRef.current,
      });

      // Subtle white casing underneath active drivable curbs for instant legibility
      map.addLayer(
        {
          id: 'curbs-casing',
          type: 'line',
          source: 'curbs',
          filter: [
            'all',
            ['==', ['get', 'isUnverified'], 0],
            ['==', ['get', 'isPedestrian'], 0],
          ],
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': '#FFFFFF',
            'line-opacity': 0.9,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              3.0,
              15.5,
              4.6,
              17,
              7.2,
              18.5,
              10.2,
            ],
          },
        },
        beforeId
      );

      // Pedestrian streets (subtle translucent band so center street labels stay 100% crisp)
      map.addLayer(
        {
          id: 'curbs-pedestrian',
          type: 'line',
          source: 'curbs',
          filter: [
            'all',
            ['==', ['get', 'isUnverified'], 0],
            ['==', ['get', 'isPedestrian'], 1],
          ],
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-opacity': 0.34,
            'line-dasharray': [2.2, 1.4],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              2.2,
              16,
              4.5,
              18,
              7.5,
            ],
          },
        },
        beforeId
      );

      // Unverified curbs (delicate dashed slate line)
      map.addLayer(
        {
          id: 'curbs-unverified',
          type: 'line',
          source: 'curbs',
          filter: ['==', ['get', 'isUnverified'], 1],
          layout: {
            'line-cap': 'butt',
            'line-join': 'round',
          },
          paint: {
            'line-color': '#94A3B8',
            'line-opacity': 0.52,
            'line-dasharray': [1.8, 1.8],
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              1.3,
              16,
              2.4,
              18,
              4.0,
            ],
          },
        },
        beforeId
      );

      // Verified / Normative active curbs (Green / Amber / Blue / Red)
      map.addLayer(
        {
          id: 'curbs-active',
          type: 'line',
          source: 'curbs',
          filter: [
            'all',
            ['==', ['get', 'isUnverified'], 0],
            ['==', ['get', 'isPedestrian'], 0],
          ],
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-opacity': 0.94,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              1.9,
              15.5,
              3.1,
              17,
              5.0,
              18.5,
              7.2,
            ],
          },
        },
        beforeId
      );

      // Selected curb strong highlight halo (still below street name labels!)
      map.addLayer(
        {
          id: 'curbs-selected-halo',
          type: 'line',
          source: 'curbs',
          filter: ['==', ['get', 'id'], ''],
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': '#0F172A',
            'line-opacity': 0.95,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              8,
              16,
              12,
              18,
              16,
            ],
          },
        },
        beforeId
      );

      map.addLayer(
        {
          id: 'curbs-selected-core',
          type: 'line',
          source: 'curbs',
          filter: ['==', ['get', 'id'], ''],
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-opacity': 1,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              4.5,
              16,
              7,
              18,
              9.5,
            ],
          },
        },
        beforeId
      );

      // Invisible generous touch/click hit target for mobile thumbs
      map.addLayer(
        {
          id: 'curbs-hit',
          type: 'line',
          source: 'curbs',
          layout: {
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#000000',
            'line-opacity': 0,
            'line-width': [
              'interpolate',
              ['linear'],
              ['zoom'],
              14,
              12,
              16,
              18,
              18,
              24,
            ],
          },
        },
        beforeId
      );

      // Pending community report indicator dots (shown in Admin Mode)
      map.addSource('pending-reports', {
        type: 'geojson',
        data: latestPendingGeoJsonRef.current,
      });

      map.addLayer({
        id: 'pending-reports-dots',
        type: 'circle',
        source: 'pending-reports',
        layout: {
          visibility: 'none',
        },
        paint: {
          'circle-radius': 6,
          'circle-color': '#F59E0B',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });

      // Live GPS user puck
      map.addSource('user-location', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'user-location-halo',
        type: 'circle',
        source: 'user-location',
        paint: {
          'circle-radius': 18,
          'circle-color': '#3B82F6',
          'circle-opacity': 0.18,
        },
      });

      map.addLayer({
        id: 'user-location-dot',
        type: 'circle',
        source: 'user-location',
        paint: {
          'circle-radius': 7,
          'circle-color': '#2563EB',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF',
        },
      });

      // Pointer cursor on hover
      map.on('mouseenter', 'curbs-hit', () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', 'curbs-hit', () => {
        map.getCanvas().style.cursor = '';
      });

      // Accurate tap selection: if two curbs are within hit radius, pick the closest to click lngLat
      map.on('click', (e: MapMouseEvent) => {
        const bbox: [maplibregl.PointLike, maplibregl.PointLike] = [
          [e.point.x - 10, e.point.y - 10],
          [e.point.x + 10, e.point.y + 10],
        ];
        const hits = map.queryRenderedFeatures(bbox, { layers: ['curbs-hit'] });
        if (!hits.length) {
          onSelectCurbRef.current(null);
          return;
        }

        // Pick feature whose geometry is geometrically closest to the click point
        const clickLon = e.lngLat.lng;
        const clickLat = e.lngLat.lat;
        let bestId: string | null = null;
        let bestDistSq = Infinity;

        for (const feat of hits) {
          const id = feat.properties?.id as string | undefined;
          if (!id || feat.geometry.type !== 'LineString') continue;
          const coords = feat.geometry.coordinates;
          for (let i = 0; i < coords.length - 1; i++) {
            const [x1, y1] = coords[i];
            const [x2, y2] = coords[i + 1];
            const dx = x2 - x1;
            const dy = y2 - y1;
            const lenSq = dx * dx + dy * dy || 1e-12;
            const t = Math.max(
              0,
              Math.min(1, ((clickLon - x1) * dx + (clickLat - y1) * dy) / lenSq)
            );
            const px = x1 + t * dx;
            const py = y1 + t * dy;
            const dSq = (clickLon - px) ** 2 + (clickLat - py) ** 2;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestId = id;
            }
          }
        }

        onSelectCurbRef.current(bestId);
      });

      setMapReady(true);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Update curb GeoJSON source reactively
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('curbs') as GeoJSONSource | undefined;
    if (src) src.setData(curbsGeoJson);
  }, [curbsGeoJson, mapReady]);

  // Update pending reports markers & unverified visibility in Admin Mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('pending-reports') as GeoJSONSource | undefined;
    if (src) src.setData(pendingGeoJson);

    if (map.getLayer('pending-reports-dots')) {
      map.setLayoutProperty(
        'pending-reports-dots',
        'visibility',
        isAdminMode ? 'visible' : 'none'
      );
    }
    if (map.getLayer('curbs-unverified')) {
      map.setPaintProperty('curbs-unverified', 'line-opacity', isAdminMode ? 0.8 : 0.5);
    }
  }, [pendingGeoJson, isAdminMode, mapReady]);

  // Highlight selected curb
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const filter: maplibregl.FilterSpecification = [
      '==',
      ['get', 'id'],
      selectedCurbId ?? '',
    ];
    if (map.getLayer('curbs-selected-halo')) {
      map.setFilter('curbs-selected-halo', filter);
    }
    if (map.getLayer('curbs-selected-core')) {
      map.setFilter('curbs-selected-core', filter);
    }
  }, [selectedCurbId, mapReady]);

  // Update GPS blue dot & optionally follow camera
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('user-location') as GeoJSONSource | undefined;
    if (!src) return;

    if (!userPosition) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    src.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: userPosition },
        },
      ],
    });

    if (followUser) {
      map.easeTo({
        center: userPosition,
        zoom: Math.max(map.getZoom(), 17),
        duration: 600,
      });
    }
  }, [userPosition, followUser, mapReady]);

  // Fly to requested camera target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !cameraTarget) return;
    map.flyTo({
      center: cameraTarget.center,
      zoom: cameraTarget.zoom ?? Math.max(map.getZoom(), 17.2),
      duration: 650,
      essential: true,
    });
  }, [cameraTarget, mapReady]);

  return (
    <div className="relative h-full w-full bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />

      {!mapReady && !mapError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-100/80 backdrop-blur-xs">
          <div className="flex items-center gap-3 rounded-2xl bg-white px-5 py-3.5 shadow-lg border border-slate-200/80">
            <span className="h-3 w-3 animate-ping rounded-full bg-emerald-500" />
            <span className="text-sm font-medium text-slate-700">
              Cargando microcentro de Tucumán…
            </span>
          </div>
        </div>
      )}

      {mapError && (
        <div className="absolute inset-x-4 top-24 z-20 mx-auto max-w-md rounded-2xl border border-rose-200 bg-white/95 p-4 text-center shadow-lg">
          <p className="text-sm font-semibold text-rose-700">{mapError}</p>
        </div>
      )}
    </div>
  );
}
