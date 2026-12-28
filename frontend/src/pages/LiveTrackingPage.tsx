import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Anchor,
  ArrowLeftRight,
  ArrowRight,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Info,
  Layers,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Ship,
  Waves,
  Wind,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';
import {
  classifyDelay,
  getRouteDistanceNm,
  getRouteWaypoints,
  PORT_COORDINATES,
  PORT_METADATA,
  PORTS,
} from '../config/contract';
import type { PageId, PlannerFormState, PortName, PredictionRecord } from '../types/voyage';
import {
  formatDistance,
  formatSpeed,
  formatWaveHeight,
  type UnitPreferences,
} from '../utils/units';

interface LiveTrackingPageProps {
  form: PlannerFormState;
  latestPrediction: PredictionRecord | null;
  units: UnitPreferences;
  onNavigate: (page: PageId) => void;
}

type BasemapId = 'voyager' | 'osm' | 'satellite' | 'dark';

interface BasemapConfig {
  id: BasemapId;
  label: string;
  url: string;
  attribution: string;
  maxZoom: number;
}

const BASEMAPS: Record<BasemapId, BasemapConfig> = {
  voyager: {
    id: 'voyager',
    label: 'Nautical Light',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    maxZoom: 19,
  },
  osm: {
    id: 'osm',
    label: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 18,
  },
  satellite: {
    id: 'satellite',
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
    maxZoom: 18,
  },
  dark: {
    id: 'dark',
    label: 'Night Watch',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    maxZoom: 19,
  },
};

const SEAMARK_TILE_URL = 'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png';
const SPEED_MULTIPLIERS = [1, 2, 5, 10] as const;
const BASE_TRIP_SECONDS = 48;

interface RouteLeg {
  index: number;
  fromLabel: string;
  toLabel: string;
  from: [number, number];
  to: [number, number];
  distanceNm: number;
  startFraction: number;
  endFraction: number;
  bearingDeg: number;
}

interface InterpolatedVesselState {
  position: [number, number];
  bearingDeg: number;
  activeLegIndex: number;
  traveledPoints: [number, number][];
  remainingPoints: [number, number][];
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function haversineNm(a: [number, number], b: [number, number]): number {
  const R_NM = 3440.065;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function computeBearingDeg(from: [number, number], to: [number, number]): number {
  const lat1 = toRad(from[0]);
  const lat2 = toRad(to[0]);
  const dLon = toRad(to[1] - from[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function compassCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function buildRouteLegs(
  pts: [number, number][],
  origin: PortName,
  destination: PortName,
): RouteLeg[] {
  if (pts.length < 2) return [];
  const rawLegs = pts.slice(0, -1).map((from, i) => {
    const to = pts[i + 1];
    return {
      index: i,
      fromLabel: i === 0 ? origin : `WP #${i}`,
      toLabel: i === pts.length - 2 ? destination : `WP #${i + 1}`,
      from,
      to,
      distanceNm: haversineNm(from, to),
      bearingDeg: computeBearingDeg(from, to),
    };
  });

  const totalGeoNm = rawLegs.reduce((acc, l) => acc + l.distanceNm, 0) || 1;
  let cumulative = 0;
  return rawLegs.map((leg, i) => {
    const startFraction = cumulative / totalGeoNm;
    cumulative += leg.distanceNm;
    const endFraction = i === rawLegs.length - 1 ? 1 : cumulative / totalGeoNm;
    return { ...leg, startFraction, endFraction };
  });
}

function interpolateAlongRoute(
  pts: [number, number][],
  legs: RouteLeg[],
  progress: number,
): InterpolatedVesselState {
  const clamped = Math.min(1, Math.max(0, progress));
  if (pts.length < 2 || legs.length === 0) {
    const fallback = pts[0] ?? [35.88, -5.5];
    return {
      position: fallback,
      bearingDeg: 0,
      activeLegIndex: 0,
      traveledPoints: [fallback],
      remainingPoints: [fallback],
    };
  }

  let legIdx = legs.findIndex(
    (leg) => clamped >= leg.startFraction && clamped <= leg.endFraction,
  );
  if (legIdx === -1) legIdx = legs.length - 1;

  const leg = legs[legIdx];
  const span = Math.max(leg.endFraction - leg.startFraction, 1e-9);
  const localT = Math.min(1, Math.max(0, (clamped - leg.startFraction) / span));

  const position: [number, number] = [
    leg.from[0] + (leg.to[0] - leg.from[0]) * localT,
    leg.from[1] + (leg.to[1] - leg.from[1]) * localT,
  ];

  const traveledPoints: [number, number][] = [...pts.slice(0, legIdx + 1), position];
  const remainingPoints: [number, number][] = [position, ...pts.slice(legIdx + 1)];

  return {
    position,
    bearingDeg: leg.bearingDeg,
    activeLegIndex: legIdx,
    traveledPoints,
    remainingPoints,
  };
}

function createPortAnchorIcon(color: string, label: string, darkTheme: boolean): L.DivIcon {
  const labelBg = darkTheme ? 'rgba(15,23,42,0.92)' : 'rgba(255,255,255,0.96)';
  const labelColor = darkTheme ? '#F8FAFC' : '#0F172A';
  const labelBorder = darkTheme ? '#334155' : '#CBD5E1';
  return L.divIcon({
    className: 'od-anchor-icon',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16],
    html: `
      <div style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;">
        <div style="width:28px;height:28px;border-radius:9999px;background:${color};border:2px solid #FFFFFF;box-shadow:0 3px 10px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;color:#FFFFFF;">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="5" r="3"></circle>
            <line x1="12" y1="22" x2="12" y2="8"></line>
            <path d="M5 12H2a10 10 0 0 0 20 0h-3"></path>
          </svg>
        </div>
        <span style="position:absolute;top:33px;left:50%;transform:translateX(-50%);white-space:nowrap;background:${labelBg};color:${labelColor};font-size:10.5px;font-weight:600;padding:2px 7px;border-radius:5px;border:1px solid ${labelBorder};box-shadow:0 2px 6px rgba(15,23,42,0.18);">${label}</span>
      </div>
    `,
  });
}

function createVesselIcon(accentColor: string, vesselLabel: string): L.DivIcon {
  return L.divIcon({
    className: 'od-vessel-icon',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -20],
    html: `
      <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
        <div class="od-vessel-pulse-ring" style="position:absolute;left:50%;top:50%;width:32px;height:32px;border-radius:9999px;border:2px solid ${accentColor};background:${accentColor}26;"></div>
        <div data-od-vessel-rotator="true" style="position:relative;width:30px;height:30px;display:flex;align-items:center;justify-content:center;transition:transform 80ms linear;filter:drop-shadow(0 3px 6px rgba(15,23,42,0.45));">
          <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 32 32">
            <path d="M16 2 L24 14 L22 27 L16 24 L10 27 L8 14 Z" fill="${accentColor}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
            <path d="M16 7 L19 15 L16 14 L13 15 Z" fill="#FFFFFF" opacity="0.9"/>
          </svg>
        </div>
        <span style="position:absolute;bottom:-14px;left:50%;transform:translateX(-50%);white-space:nowrap;background:rgba(15,23,42,0.92);color:#F8FAFC;font-size:9.5px;font-weight:600;padding:1px 6px;border-radius:9999px;border:1px solid rgba(255,255,255,0.22);box-shadow:0 2px 6px rgba(15,23,42,0.3);">${vesselLabel}</span>
      </div>
    `,
  });
}

export function LiveTrackingPage({
  form,
  latestPrediction,
  units,
  onNavigate,
}: LiveTrackingPageProps) {
  const [origin, setOrigin] = useState<PortName>(form.origin);
  const [destination, setDestination] = useState<PortName>(form.destination);

  // Flexible map visual & layout controls
  const [basemap, setBasemap] = useState<BasemapId>('voyager');
  const [showSeamarks, setShowSeamarks] = useState<boolean>(true);
  const [showAllCorridors, setShowAllCorridors] = useState<boolean>(true);
  const [showLegend, setShowLegend] = useState<boolean>(true);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [followVessel, setFollowVessel] = useState<boolean>(false);

  // Dynamic vessel simulation controls
  const [progress, setProgress] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(2);
  const [loopVoyage, setLoopVoyage] = useState<boolean>(true);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const basemapLayerRef = useRef<L.TileLayer | null>(null);
  const seamarkLayerRef = useRef<L.TileLayer | null>(null);
  const staticGroupRef = useRef<L.LayerGroup | null>(null);
  const dynamicGroupRef = useRef<L.LayerGroup | null>(null);
  const traveledHaloRef = useRef<L.Polyline | null>(null);
  const traveledLineRef = useRef<L.Polyline | null>(null);
  const remainingLineRef = useRef<L.Polyline | null>(null);
  const vesselMarkerRef = useRef<L.Marker | null>(null);
  const vesselPopupHtmlRef = useRef<string>('');
  const waypointMarkersRef = useRef<L.CircleMarker[]>([]);

  const destOptions = PORTS.filter((p) => p !== origin);
  const distanceNm = getRouteDistanceNm(origin, destination);
  const distanceKm = distanceNm * 1.852;
  const waypoints = useMemo(
    () => getRouteWaypoints(origin, destination),
    [origin, destination],
  );
  const legs = useMemo(
    () => buildRouteLegs(waypoints, origin, destination),
    [waypoints, origin, destination],
  );

  const matchingPrediction =
    latestPrediction &&
    latestPrediction.payload.origin === origin &&
    latestPrediction.payload.destination === destination
      ? latestPrediction
      : null;

  const activeSpeedKnots = matchingPrediction
    ? matchingPrediction.payload.vessel_speed_knots
    : form.vessel_speed_knots;
  const activeVesselType = matchingPrediction
    ? matchingPrediction.payload.vessel_type
    : form.vessel_type;
  const activeWindKnots = matchingPrediction
    ? matchingPrediction.payload.wind_speed_knots
    : form.wind_speed_knots;
  const activeWaveM = matchingPrediction
    ? matchingPrediction.payload.wave_height_m
    : form.wave_height_m;

  const theoreticalHours = activeSpeedKnots > 0 ? distanceNm / activeSpeedKnots : 0;

  const delayStatus = matchingPrediction
    ? classifyDelay(matchingPrediction.predictedDelayHours)
    : null;
  const vesselAccentColor =
    delayStatus?.tone === 'danger'
      ? '#DC2626'
      : delayStatus?.tone === 'warning'
        ? '#D97706'
        : delayStatus?.tone === 'success'
          ? '#059669'
          : '#0891B2';

  const vesselState = useMemo(
    () => interpolateAlongRoute(waypoints, legs, progress),
    [waypoints, legs, progress],
  );

  // Sync route if user updates Planner and visits Live Tracking
  useEffect(() => {
    setOrigin(form.origin);
    setDestination(form.destination);
    setProgress(0);
  }, [form.origin, form.destination]);

  // Animation loop via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min((now - lastTs) / 1000, 0.1);
      lastTs = now;

      setProgress((prev) => {
        const next = prev + (dtSec * speedMultiplier) / BASE_TRIP_SECONDS;
        if (next >= 1) {
          if (loopVoyage) {
            return next - 1;
          }
          setIsPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, speedMultiplier, loopVoyage]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.control
      .scale({
        position: 'bottomleft',
        metric: true,
        imperial: true,
        maxWidth: 180,
      })
      .addTo(map);

    staticGroupRef.current = L.layerGroup().addTo(map);
    dynamicGroupRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      basemapLayerRef.current = null;
      seamarkLayerRef.current = null;
      staticGroupRef.current = null;
      dynamicGroupRef.current = null;
    };
  }, []);

  // Swap basemap & OpenSeaMap seamark layers dynamically
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (basemapLayerRef.current) {
      map.removeLayer(basemapLayerRef.current);
      basemapLayerRef.current = null;
    }

    const cfg = BASEMAPS[basemap];
    basemapLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    basemapLayerRef.current.bringToBack();

    if (seamarkLayerRef.current) {
      map.removeLayer(seamarkLayerRef.current);
      seamarkLayerRef.current = null;
    }

    if (showSeamarks) {
      seamarkLayerRef.current = L.tileLayer(SEAMARK_TILE_URL, {
        attribution: '&copy; OpenSeaMap',
        maxZoom: 18,
        opacity: 0.85,
      }).addTo(map);
    }
  }, [basemap, showSeamarks]);

  // Resize Leaflet cleanly when expanding/collapsing map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => {
      map.invalidateSize({ animate: true });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [isExpanded]);

  // Rebuild static corridor geometry, network ghost routes, ports & dynamic layer skeletons when route/style changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    const staticGroup = staticGroupRef.current;
    const dynamicGroup = dynamicGroupRef.current;
    if (!map || !staticGroup || !dynamicGroup) return;

    staticGroup.clearLayers();
    dynamicGroup.clearLayers();
    waypointMarkersRef.current = [];

    const isDarkTheme = basemap === 'dark' || basemap === 'satellite';

    // Optional background network corridors (Tanger Med - Casablanca - Dakar triangle)
    if (showAllCorridors) {
      const pairs: [PortName, PortName][] = [
        ['Tanger Med', 'Casablanca'],
        ['Casablanca', 'Dakar'],
        ['Tanger Med', 'Dakar'],
      ];
      pairs.forEach(([pA, pB]) => {
        const isCurrent =
          (pA === origin && pB === destination) ||
          (pB === origin && pA === destination);
        if (isCurrent) return;
        const ghostPts = getRouteWaypoints(pA, pB);
        L.polyline(ghostPts, {
          color: isDarkTheme ? '#94A3B8' : '#64748B',
          weight: 2,
          opacity: 0.35,
          dashArray: '4 6',
        })
          .bindTooltip(`${pA} ↔ ${pB} (${getRouteDistanceNm(pA, pB)} NM)`, {
            sticky: true,
          })
          .addTo(staticGroup);
      });
    }

    // Port markers
    PORTS.forEach((portName) => {
      const coords = PORT_COORDINATES[portName];
      const meta = PORT_METADATA[portName];
      const isOrigin = portName === origin;
      const isDest = portName === destination;
      const role = isOrigin
        ? 'Origin Port'
        : isDest
          ? 'Destination Port'
          : 'Network Port';

      const popupHtml = `<div style="font-size:12px;line-height:1.45;">
        <strong style="font-size:13px;">${portName}</strong> (${meta.code})<br/>
        Role: ${role}<br/>
        Country: ${meta.country}<br/>
        Corridor: ${meta.corridor}<br/>
        Coords: ${coords[0].toFixed(2)}&deg;, ${coords[1].toFixed(2)}&deg;
      </div>`;

      if (isOrigin || isDest) {
        const markerColor = isOrigin ? '#059669' : '#0F4C81';
        const fullLabel = `${isOrigin ? 'Origin' : 'Destination'}: ${portName} (${meta.code})`;
        L.marker(coords, {
          icon: createPortAnchorIcon(markerColor, fullLabel, isDarkTheme),
          zIndexOffset: 200,
        })
          .bindPopup(popupHtml)
          .bindTooltip(`${portName} (${role})`, { direction: 'top', offset: [0, -14] })
          .addTo(staticGroup);
      } else {
        L.circleMarker(coords, {
          radius: 6,
          color: '#FFFFFF',
          weight: 2,
          fillColor: '#64748B',
          fillOpacity: 0.95,
        })
          .bindPopup(popupHtml)
          .bindTooltip(`${portName} (${role})`, { direction: 'top' })
          .addTo(staticGroup);
      }
    });

    // Dynamic trajectory lines (remaining + traveled halo + traveled core)
    const remainingLine = L.polyline(waypoints, {
      color: isDarkTheme ? '#93C5FD' : '#0F4C81',
      weight: 3.5,
      opacity: 0.72,
      dashArray: '8 6',
      className: 'od-animated-track',
    }).addTo(dynamicGroup);
    remainingLineRef.current = remainingLine;

    const traveledHalo = L.polyline([waypoints[0]], {
      color: '#06B6D4',
      weight: 8,
      opacity: 0.25,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(dynamicGroup);
    traveledHaloRef.current = traveledHalo;

    const traveledLine = L.polyline([waypoints[0]], {
      color: '#06B6D4',
      weight: 4,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(dynamicGroup);
    traveledLineRef.current = traveledLine;

    // Interactive waypoint markers (clicking jumps vessel to that leg)
    waypoints.slice(1, -1).forEach((wp, idx) => {
      const legStart = legs[idx + 1]?.startFraction ?? 0;
      const wpMarker = L.circleMarker(wp, {
        radius: 5.5,
        color: '#0F4C81',
        weight: 2,
        fillColor: '#FFFFFF',
        fillOpacity: 1,
      })
        .bindTooltip(`Waypoint #${idx + 1} — Click to jump boat here`, {
          direction: 'top',
        })
        .on('click', () => {
          setProgress(legStart);
        })
        .addTo(dynamicGroup);
      waypointMarkersRef.current.push(wpMarker);
    });

    // Animated Vessel Marker
    const vesselMarker = L.marker(waypoints[0], {
      icon: createVesselIcon(vesselAccentColor, `${activeVesselType} · ${formatSpeed(activeSpeedKnots, units.speed)}`),
      zIndexOffset: 500,
    })
      .bindPopup(() => vesselPopupHtmlRef.current)
      .addTo(dynamicGroup);
    vesselMarkerRef.current = vesselMarker;

    const bounds = L.latLngBounds(waypoints);
    map.fitBounds(bounds, { padding: [56, 56] });
  }, [
    origin,
    destination,
    waypoints,
    legs,
    basemap,
    showAllCorridors,
    vesselAccentColor,
    activeVesselType,
    activeSpeedKnots,
    units.speed,
  ]);

  // Update dynamic trajectory & rotated vessel position every frame without rebuilding layers
  useEffect(() => {
    traveledHaloRef.current?.setLatLngs(vesselState.traveledPoints);
    traveledLineRef.current?.setLatLngs(vesselState.traveledPoints);
    remainingLineRef.current?.setLatLngs(vesselState.remainingPoints);

    const marker = vesselMarkerRef.current;
    if (marker) {
      marker.setLatLng(vesselState.position);
      const el = marker.getElement();
      const rotator = el?.querySelector<HTMLElement>('[data-od-vessel-rotator="true"]');
      if (rotator) {
        rotator.style.transform = `rotate(${vesselState.bearingDeg.toFixed(1)}deg)`;
      }
      vesselPopupHtmlRef.current = `<div style="font-size:12px;line-height:1.45;">
        <strong>${activeVesselType} (Simulated Voyage)</strong><br/>
        Route: ${origin} &rarr; ${destination}<br/>
        Progress: <strong>${(progress * 100).toFixed(1)}%</strong><br/>
        Heading: ${vesselState.bearingDeg.toFixed(0)}&deg; (${compassCardinal(vesselState.bearingDeg)})<br/>
        Speed: ${formatSpeed(activeSpeedKnots, units.speed)}<br/>
        Weather: ${formatSpeed(activeWindKnots, units.speed)} wind · ${formatWaveHeight(activeWaveM, units.wave)} wave<br/>
        Position: ${vesselState.position[0].toFixed(2)}&deg;, ${vesselState.position[1].toFixed(2)}&deg;
      </div>`;
      if (marker.isPopupOpen()) {
        marker.setPopupContent(vesselPopupHtmlRef.current);
      }
    }

    // Highlight passed vs upcoming waypoints
    waypointMarkersRef.current.forEach((wpMarker, idx) => {
      const passed = vesselState.activeLegIndex > idx;
      wpMarker.setStyle({
        color: passed ? '#06B6D4' : '#0F4C81',
        fillColor: passed ? '#06B6D4' : '#FFFFFF',
      });
    });

    if (followVessel && mapInstanceRef.current) {
      mapInstanceRef.current.panTo(vesselState.position, { animate: false });
    }
  }, [
    vesselState,
    progress,
    followVessel,
    origin,
    destination,
    activeVesselType,
    activeSpeedKnots,
    activeWindKnots,
    activeWaveM,
    units.speed,
    units.wave,
  ]);

  const handleOriginChange = (nextOrigin: PortName) => {
    setOrigin(nextOrigin);
    setProgress(0);
    if (destination === nextOrigin) {
      const fallback = PORTS.find((p) => p !== nextOrigin);
      if (fallback) setDestination(fallback);
    }
  };

  const handleSwapPorts = () => {
    setOrigin(destination);
    setDestination(origin);
    setProgress(0);
  };

  const handleFitRoute = () => {
    if (!mapInstanceRef.current) return;
    setFollowVessel(false);
    mapInstanceRef.current.fitBounds(L.latLngBounds(waypoints), { padding: [56, 56] });
  };

  const coveredNm = distanceNm * progress;
  const remainingNm = Math.max(0, distanceNm - coveredNm);
  const predictedDelayHours = matchingPrediction ? matchingPrediction.predictedDelayHours : 0;
  const totalEtaHours = theoreticalHours + predictedDelayHours;
  const elapsedHours = totalEtaHours * progress;
  const remainingBaseTransitHours = activeSpeedKnots > 0 ? remainingNm / activeSpeedKnots : 0;
  const remainingDelayHours = predictedDelayHours * (1 - progress);
  const remainingTotalEtaHours = remainingBaseTransitHours + remainingDelayHours;
  const currentLeg = legs[vesselState.activeLegIndex];
  const completionPct = (progress * 100).toFixed(1);

  return (
    <div className="space-y-4">
      {/* Context Banner + Quick Map Style Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center gap-2.5 text-xs text-slate-600">
          <Info className="h-4 w-4 shrink-0 text-[#0F4C81]" />
          <span>
            <strong className="text-slate-900">Voyage Trajectory:</strong> Interactive route tracking along{' '}
            <span className="font-medium text-slate-800">{origin} → {destination}</span> ({waypoints.length} waypoints, Strait of Gibraltar &amp; Atlantic corridor).
          </span>
        </div>

        {/* Basemap Switcher Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <MapIcon className="h-3.5 w-3.5" />
            Theme:
          </span>
          {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => {
            const active = basemap === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setBasemap(id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-[#0F4C81] text-white shadow-xs'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {BASEMAPS[id].label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Map + Interactive Trajectory Playback Dock */}
        <div
          className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
            isExpanded ? 'lg:col-span-3' : 'lg:col-span-2'
          }`}
        >
          {/* Map Top Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-800 ring-1 ring-cyan-600/20">
                <span className={`h-1.5 w-1.5 rounded-full ${isPlaying ? 'animate-pulse bg-cyan-500' : 'bg-slate-400'}`} />
                {isPlaying ? 'Vessel En Route (Simulated)' : progress >= 1 ? 'Arrived at Port' : 'Simulation Paused'}
              </span>
              <span className="tabular-nums text-[11px] font-medium text-slate-600">
                Leg {vesselState.activeLegIndex + 1}/{legs.length}:{' '}
                <strong className="text-slate-900">
                  {currentLeg ? `${currentLeg.fromLabel} → ${currentLeg.toLabel}` : `${origin} → ${destination}`}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowSeamarks((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  showSeamarks
                    ? 'border-[#0F4C81]/30 bg-[#EFF6FF] text-[#0F4C81]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
                title="Toggle OpenSeaMap nautical seamarks & buoys"
              >
                <Anchor className="h-3 w-3" />
                <span>Seamarks</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAllCorridors((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  showAllCorridors
                    ? 'border-[#0F4C81]/30 bg-[#EFF6FF] text-[#0F4C81]'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
                title="Show other corridors in the Tanger Med - Casablanca - Dakar network"
              >
                <Layers className="h-3 w-3" />
                <span>Network</span>
              </button>

              <button
                type="button"
                onClick={() => setFollowVessel((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                  followVessel
                    ? 'border-cyan-600/30 bg-cyan-50 text-cyan-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
                title="Keep camera centered on the moving vessel"
              >
                <Crosshair className="h-3 w-3" />
                <span>Follow</span>
              </button>

              <button
                type="button"
                onClick={handleFitRoute}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
                title="Zoom & center map to full route trajectory"
              >
                <LocateFixed className="h-3 w-3" />
                <span>Fit Route</span>
              </button>

              <button
                type="button"
                onClick={() => setShowLegend((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100"
                title="Toggle map legend overlay"
              >
                {showLegend ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                <span>Legend</span>
              </button>

              <button
                type="button"
                onClick={() => setIsExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
                title={isExpanded ? 'Return to split view' : 'Expand map full width'}
              >
                {isExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                <span>{isExpanded ? 'Split View' : 'Expand'}</span>
              </button>
            </div>
          </div>

            {/* Map Canvas + Non-Overlapping Legend */}
            <div className="od-leaflet-map relative">
              <div
                ref={mapContainerRef}
                className={`w-full transition-all duration-200 ${
                  isExpanded ? 'h-[560px]' : 'h-[450px]'
                }`}
              />

              {/* Collapsible Floating Map Legend (top-right, clear of top-left zoom & bottom-left scale) */}
              {showLegend && (
                <div className="pointer-events-auto absolute right-3 top-3 z-[450] w-60 rounded-lg border border-slate-200 bg-white/95 p-3 text-[11px] shadow-lg backdrop-blur">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Trajectory Legend
                </div>
                <div className="space-y-1.5 text-slate-800">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full border-2 border-white shadow-xs"
                      style={{ backgroundColor: vesselAccentColor }}
                    />
                    <span>Animated Vessel (Heading Arrow)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-1 w-5 rounded-full bg-cyan-500" />
                    <span>Traveled Trajectory</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-0.5 w-5 border-t-2 border-dashed border-[#0F4C81]" />
                    <span>Remaining Planned Route</span>
                  </div>
                  {showAllCorridors && (
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-0.5 w-5 border-t border-dotted border-slate-400" />
                      <span>Other Network Corridors</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                      <Anchor className="h-2.5 w-2.5" />
                    </span>
                    <span>Origin / Destination Ports</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="ml-0.5 inline-block h-2.5 w-2.5 rounded-full border-2 border-[#0F4C81] bg-white" />
                    <span>Interactive Waypoint (Click)</span>
                  </div>
                </div>
              </div>
            )}
          </div>

            {/* Live Vessel Telemetry & Simulated Weather Bar (Zero Map Control Overlap) */}
            <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-white px-4 py-2.5 text-xs tabular-nums sm:grid-cols-5">
              <div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Vessel Speed
                </span>
                <div className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-900">
                  <Ship className="h-3.5 w-3.5 text-[#0F4C81]" />
                  <span>{activeVesselType} · {formatSpeed(activeSpeedKnots, units.speed)}</span>
                </div>
              </div>
              <div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Position &amp; Heading
                </span>
                <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
                  {vesselState.position[0].toFixed(2)}°, {vesselState.position[1].toFixed(2)}° · {vesselState.bearingDeg.toFixed(0)}° {compassCardinal(vesselState.bearingDeg)}
                </div>
              </div>
              <div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Simulated Wind Speed
                </span>
                <div className="mt-0.5 flex items-center gap-1 font-semibold text-slate-800">
                  <Wind className="h-3.5 w-3.5 text-slate-400" />
                  <span>{formatSpeed(activeWindKnots, units.speed)}</span>
                </div>
              </div>
              <div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Simulated Wave Height
                </span>
                <div className="mt-0.5 flex items-center gap-1 font-semibold text-slate-800">
                  <Waves className="h-3.5 w-3.5 text-slate-400" />
                  <span>{formatWaveHeight(activeWaveM, units.wave)}</span>
                </div>
              </div>
              <div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                  Operational Progress
                </span>
                <div className="mt-0.5 font-semibold text-[#0F4C81]">
                  Leg {vesselState.activeLegIndex + 1}/{legs.length} · {completionPct}%
                </div>
              </div>
            </div>

            {/* Trajectory Playback & Scrubber Dock */}
            <div className="border-t border-slate-200 bg-slate-50/90 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              {/* Play / Pause & Reset */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (progress >= 1 && !isPlaying) setProgress(0);
                    setIsPlaying((p) => !p);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-[#163A5F]"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isPlaying ? 'Pause' : progress >= 1 ? 'Replay' : 'Play'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProgress(0);
                    setIsPlaying(true);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                  title="Restart voyage from Origin"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setLoopVoyage((l) => !l)}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                    loopVoyage
                      ? 'border-[#0F4C81]/30 bg-[#EFF6FF] text-[#0F4C81]'
                      : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
                  }`}
                  title={loopVoyage ? 'Loop enabled' : 'Loop disabled'}
                >
                  <Repeat className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Progress Scrubber */}
              <div className="min-w-[180px] flex-1">
                <div className="mb-1 flex items-center justify-between text-[11px] tabular-nums text-slate-600">
                  <span>
                    Completed:{' '}
                    <strong className="text-slate-900">
                      {formatDistance(coveredNm, units.distance)}
                    </strong>{' '}
                    ({elapsedHours.toFixed(2)} h elapsed)
                  </span>
                  <span>
                    Remaining:{' '}
                    <strong className="text-[#0F4C81]">
                      {formatDistance(remainingNm, units.distance)}
                    </strong>{' '}
                    ({remainingTotalEtaHours.toFixed(2)} h ETA left)
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Voyage trajectory progress"
                  min={0}
                  max={1000}
                  value={Math.round(progress * 1000)}
                  style={{
                    background: `linear-gradient(to right, #06B6D4 0%, #06B6D4 ${progress * 100}%, #CBD5E1 ${progress * 100}%, #CBD5E1 100%)`,
                  }}
                  onChange={(e) => {
                    setProgress(Number(e.target.value) / 1000);
                  }}
                  className="od-slider"
                />
              </div>

              {/* Speed Multiplier */}
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
                <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Sim
                </span>
                {SPEED_MULTIPLIERS.map((mult) => (
                  <button
                    key={mult}
                    type="button"
                    onClick={() => setSpeedMultiplier(mult)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums transition ${
                      speedMultiplier === mult
                        ? 'bg-[#0F4C81] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {mult}×
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Route Inspector & Trajectory Legs Side Panel */}
        <div className={`space-y-4 ${isExpanded ? 'grid grid-cols-1 gap-4 space-y-0 lg:col-span-3 lg:grid-cols-3' : ''}`}>
          {/* Corridor Selector & Metrics */}
          <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Navigation className="h-4 w-4 text-[#0F4C81]" />
                <h2 className="text-sm font-semibold text-slate-900">Route Inspector</h2>
              </div>
              <button
                type="button"
                onClick={handleSwapPorts}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
                title="Reverse corridor direction"
              >
                <ArrowLeftRight className="h-3 w-3" />
                <span>Swap</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Origin Port
                </label>
                <select
                  value={origin}
                  onChange={(e) => handleOriginChange(e.target.value as PortName)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#0F4C81] focus:outline-none"
                >
                  {PORTS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Destination Port
                </label>
                <select
                  value={destination}
                  onChange={(e) => {
                    setDestination(e.target.value as PortName);
                    setProgress(0);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#0F4C81] focus:outline-none"
                >
                  {destOptions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-xs tabular-nums">
              <div>
                <span className="text-slate-500">Corridor Distance</span>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {formatDistance(distanceNm, units.distance)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {units.distance === 'km'
                    ? `${distanceNm.toFixed(0)} NM`
                    : `${distanceKm.toFixed(0)} km`}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Base Transit</span>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {theoreticalHours.toFixed(2)} h
                </div>
                <div className="text-[11px] text-slate-500">
                  at {formatSpeed(activeSpeedKnots, units.speed)}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Heading / Bearing</span>
                <div className="mt-0.5 inline-flex items-center gap-1 font-semibold text-slate-900">
                  <Compass className="h-3.5 w-3.5 text-cyan-600" />
                  <span>
                    {vesselState.bearingDeg.toFixed(0)}° ({compassCardinal(vesselState.bearingDeg)})
                  </span>
                </div>
              </div>
              <div>
                <span className="text-slate-500">Route Codes</span>
                <div className="mt-0.5 font-semibold text-[#0F4C81]">
                  {PORT_METADATA[origin].code} → {PORT_METADATA[destination].code}
                </div>
              </div>
            </div>
          </section>

          {/* Trajectory Leg-by-Leg Breakdown */}
          <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Ship className="h-4 w-4 text-cyan-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Trajectory Legs ({legs.length})
                </h2>
              </div>
              <span className="text-[11px] tabular-nums text-slate-500">
                Click leg to jump
              </span>
            </div>

            <div className="max-h-[210px] space-y-1.5 overflow-y-auto pr-1">
              {legs.map((leg) => {
                const isDone = progress >= leg.endFraction;
                const isActive =
                  !isDone &&
                  vesselState.activeLegIndex === leg.index;
                return (
                  <button
                    key={leg.index}
                    type="button"
                    onClick={() => setProgress(leg.startFraction)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                      isActive
                        ? 'border-cyan-500/50 bg-cyan-50/70 text-slate-900'
                        : isDone
                          ? 'border-emerald-200 bg-emerald-50/40 text-slate-700'
                          : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            isActive
                              ? 'animate-pulse bg-cyan-500'
                              : isDone
                                ? 'bg-emerald-500'
                                : 'bg-slate-300'
                          }`}
                        />
                        <span className="truncate">
                          {leg.fromLabel} → {leg.toLabel}
                        </span>
                      </div>
                      <div className="mt-0.5 pl-3.5 text-[10.5px] tabular-nums text-slate-500">
                        {leg.bearingDeg.toFixed(0)}° {compassCardinal(leg.bearingDeg)} ·{' '}
                        {formatDistance(leg.distanceNm, units.distance)}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isActive
                          ? 'bg-cyan-100 text-cyan-800'
                          : isDone
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200/70 text-slate-600'
                      }`}
                    >
                      {isActive ? 'Sailing' : isDone ? 'Done' : 'Next'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Operational Progress & Consistent ETA Model */}
          <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#0F4C81]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Operational Progress &amp; ETA
                </h2>
              </div>
              <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#0F4C81]">
                Leg {vesselState.activeLegIndex + 1} / {legs.length} · {completionPct}%
              </span>
            </div>

            <div className="mb-3">
              <div className="mb-1 flex justify-between text-[11px] text-slate-600 tabular-nums">
                <span>
                  {currentLeg ? `${currentLeg.fromLabel} → ${currentLeg.toLabel}` : `${origin} → ${destination}`}
                </span>
                <span className="font-semibold text-slate-900">
                  {formatDistance(remainingNm, units.distance)} Remaining
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-cyan-500 transition-all duration-100"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-2.5 text-xs tabular-nums">
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Voyage
                </div>
                <div className="grid grid-cols-2 gap-y-1">
                  <span className="text-slate-500">Total Distance</span>
                  <span className="text-right font-medium text-slate-900">
                    {formatDistance(distanceNm, units.distance)}
                  </span>
                  <span className="text-slate-500">Base Transit</span>
                  <span className="text-right font-medium text-slate-900">
                    {theoreticalHours.toFixed(2)} h
                  </span>
                  <span className="text-slate-500">Predicted Total Delay</span>
                  <span className="text-right font-medium text-slate-900">
                    {matchingPrediction ? `${predictedDelayHours.toFixed(2)} h` : 'Not predicted'}
                  </span>
                  <span className="font-semibold text-slate-700">Total Voyage ETA</span>
                  <span className="text-right font-semibold text-[#0F4C81]">
                    {totalEtaHours.toFixed(2)} h
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-cyan-200 bg-cyan-50/40 p-3">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-800">
                  Current Voyage Progress
                </div>
                <div className="grid grid-cols-2 gap-y-1">
                  <span className="text-slate-600">Distance Completed</span>
                  <span className="text-right font-medium text-slate-900">
                    {formatDistance(coveredNm, units.distance)} ({completionPct}%)
                  </span>
                  <span className="text-slate-600">Elapsed Time</span>
                  <span className="text-right font-medium text-slate-900">
                    {elapsedHours.toFixed(2)} h
                  </span>
                  <span className="text-slate-600">Remaining Base Transit</span>
                  <span className="text-right font-medium text-slate-900">
                    {remainingBaseTransitHours.toFixed(2)} h
                  </span>
                  <span className="text-slate-600">Remaining Est. Delay</span>
                  <span className="text-right font-medium text-slate-900">
                    {matchingPrediction ? `${remainingDelayHours.toFixed(2)} h` : '0.00 h'}
                  </span>
                  <span className="font-semibold text-cyan-900">Remaining Arrival Time</span>
                  <span className="text-right font-semibold text-cyan-800">
                    {remainingTotalEtaHours.toFixed(2)} h
                  </span>
                </div>
              </div>
            </div>

            {matchingPrediction ? (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-600">
                    Voyage {matchingPrediction.runId} ({matchingPrediction.payload.vessel_type})
                  </span>
                  <StatusBadge delayHours={matchingPrediction.predictedDelayHours} />
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('predictions')}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 transition hover:border-[#0F4C81]/40 hover:bg-[#EFF6FF] hover:text-[#0F4C81]"
                >
                  <span>Inspect Prediction Details</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="mt-3">
                <EmptyState
                  title="No Delay Prediction for This Corridor"
                  description="Run Voyage Planner for this route to include predicted delay in the Total and Remaining ETA."
                  action={
                    <button
                      type="button"
                      onClick={() => onNavigate('planner')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#163A5F]"
                    >
                      <span>Open Voyage Planner</span>
                    </button>
                  }
                />
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
