"use client";

import MapboxDraw from "@mapbox/mapbox-gl-draw";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import type {
  EventDto,
  EventPathDto,
  EventTypeDto,
  MapAnnotationDto,
} from "@conflict-flow/shared";
import {
  createAnnotation,
  createEvent,
  createPath,
  type DailyBucketRow,
  fetchAnalyticsDaily,
  fetchAnnotations,
  fetchEventTypes,
  fetchEvents,
  getToken,
  loginAdmin,
  setToken,
} from "@/lib/api";
import { DEFAULT_BOUNDS, socketBase } from "@/lib/config";
import {
  DEFAULT_MISSILE_IMPACT,
  DEFAULT_MISSILE_LAUNCH,
  formatCountdown,
  greatCircleLine,
  pointAlongLine,
  type LonLat,
} from "@/lib/missileSim";
import {
  AIR_STRIKE_SCENARIO_PRESETS,
  boundsForLonLats,
  DEFAULT_AIR_STRIKE_PRESET_ID,
  DEFAULT_MISSILE_PRESET_ID,
  getAirStrikePreset,
  getMissilePreset,
  MISSILE_SCENARIO_PRESETS,
} from "@/lib/scenarioPresets";
import {
  useAirStrikeDemo,
  type AirStrikeScenarioPoints,
} from "@/components/AirStrikeDemo";
import { buildBasemapStyle, type BasemapId } from "@/lib/mapStyle";

function endOfDayIso(d: Date): string {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x.toISOString();
}

function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function parseLonLatPair(lonStr: string, latStr: string): LonLat | null {
  const lon = Number(lonStr);
  const lat = Number(latStr);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null;
  return [lon, lat];
}

const emptyFc: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function eventsToGeoJSON(
  events: EventDto[],
  colorByType: Map<string, string>,
  highlightedIds: Set<string>,
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: events.map((e) => ({
      type: "Feature" as const,
      properties: {
        id: e.id,
        title: e.title,
        typeCode: e.typeCode,
        color: colorByType.get(e.typeCode) ?? "#64748b",
        highlight: highlightedIds.has(e.id) ? 1 : 0,
      },
      geometry: {
        type: "Point" as const,
        coordinates: [e.longitude, e.latitude],
      },
    })),
  };
}

function pathsToGeoJSON(
  paths: EventPathDto[],
  highlightedIds: Set<string>,
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: paths.map((p) => ({
      type: "Feature" as const,
      properties: {
        id: p.id,
        highlight: highlightedIds.has(p.id) ? 1 : 0,
      },
      geometry: {
        type: "LineString" as const,
        coordinates: p.coordinates,
      },
    })),
  };
}

function annotationsToGeoJSON(
  items: MapAnnotationDto[],
): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: items.map((a) => ({
      type: "Feature" as const,
      properties: { id: a.id },
      geometry: a.geometry as GeoJSON.Geometry,
    })),
  };
}

export default function ConflictMap() {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const drawRef = useRef<MapboxDraw | null>(null);
  const missileLineRef = useRef<LonLat[]>([]);
  const missileRafRef = useRef<number | null>(null);
  const missileDurationMsRef = useRef(0);

  const [mapReady, setMapReady] = useState(false);
  const [basemap, setBasemap] = useState<BasemapId>("voyager");
  const [eventTypes, setEventTypes] = useState<EventTypeDto[]>([]);
  const [events, setEvents] = useState<EventDto[]>([]);
  const [paths, setPaths] = useState<EventPathDto[]>([]);
  const [annotations, setAnnotations] = useState<MapAnnotationDto[]>([]);
  const [until, setUntil] = useState(() => endOfDayIso(new Date()));
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [adminSecret, setAdminSecret] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [newEvent, setNewEvent] = useState({
    title: "",
    typeCode: "air_strike",
    lon: "35.2",
    lat: "31.8",
    occurredAt: new Date().toISOString().slice(0, 16),
  });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [highlightedEventIds, setHighlightedEventIds] = useState(
    () => new Set<string>(),
  );
  const [highlightedPathIds, setHighlightedPathIds] = useState(
    () => new Set<string>(),
  );

  const [missileRunning, setMissileRunning] = useState(false);
  const [missileRemainMs, setMissileRemainMs] = useState(0);
  const [missileFast, setMissileFast] = useState(true);
  const [missilePresetId, setMissilePresetId] = useState(
    DEFAULT_MISSILE_PRESET_ID,
  );
  const [missileUseCustom, setMissileUseCustom] = useState(false);
  const [missileCustomLaunchLon, setMissileCustomLaunchLon] = useState("54.35");
  const [missileCustomLaunchLat, setMissileCustomLaunchLat] = useState("31.9");
  const [missileCustomImpactLon, setMissileCustomImpactLon] =
    useState("34.95");
  const [missileCustomImpactLat, setMissileCustomImpactLat] =
    useState("29.55");

  const [airStrikePresetId, setAirStrikePresetId] = useState(
    DEFAULT_AIR_STRIKE_PRESET_ID,
  );
  const [airStrikeUseCustom, setAirStrikeUseCustom] = useState(false);
  const [airCustomStartLon, setAirCustomStartLon] = useState("35.2");
  const [airCustomStartLat, setAirCustomStartLat] = useState("33.1");
  const [airCustomMidLon, setAirCustomMidLon] = useState("35.45");
  const [airCustomMidLat, setAirCustomMidLat] = useState("32.85");
  const [airCustomImpactLon, setAirCustomImpactLon] = useState("35.2");
  const [airCustomImpactLat, setAirCustomImpactLat] = useState("32.4");

  const [statsOpen, setStatsOpen] = useState(false);
  const [statsFrom, setStatsFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return d.toISOString().slice(0, 10);
  });
  const [statsTo, setStatsTo] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [statsCountry, setStatsCountry] = useState("");
  const [statsType, setStatsType] = useState("");
  const [statsRows, setStatsRows] = useState<DailyBucketRow[]>([]);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const resolvedMissile = useMemo(() => {
    if (missileUseCustom) {
      const launch = parseLonLatPair(
        missileCustomLaunchLon,
        missileCustomLaunchLat,
      );
      const impact = parseLonLatPair(
        missileCustomImpactLon,
        missileCustomImpactLat,
      );
      if (launch && impact) {
        return { launch, impact, valid: true as const };
      }
      return {
        launch: DEFAULT_MISSILE_LAUNCH,
        impact: DEFAULT_MISSILE_IMPACT,
        valid: false as const,
      };
    }
    const p = getMissilePreset(missilePresetId);
    if (p) return { launch: p.launch, impact: p.impact, valid: true as const };
    return {
      launch: DEFAULT_MISSILE_LAUNCH,
      impact: DEFAULT_MISSILE_IMPACT,
      valid: true as const,
    };
  }, [
    missileUseCustom,
    missilePresetId,
    missileCustomLaunchLon,
    missileCustomLaunchLat,
    missileCustomImpactLon,
    missileCustomImpactLat,
  ]);

  const resolvedAirStrike = useMemo((): AirStrikeScenarioPoints | null => {
    if (airStrikeUseCustom) {
      const s = parseLonLatPair(airCustomStartLon, airCustomStartLat);
      const m = parseLonLatPair(airCustomMidLon, airCustomMidLat);
      const i = parseLonLatPair(airCustomImpactLon, airCustomImpactLat);
      if (s && m && i) return { start: s, mid: m, impact: i };
      return null;
    }
    const p = getAirStrikePreset(airStrikePresetId);
    if (!p) return null;
    return { start: p.start, mid: p.mid, impact: p.impact };
  }, [
    airStrikeUseCustom,
    airStrikePresetId,
    airCustomStartLon,
    airCustomStartLat,
    airCustomMidLon,
    airCustomMidLat,
    airCustomImpactLon,
    airCustomImpactLat,
  ]);

  const { startAirStrikeDemo, airStrikeRunning } = useAirStrikeDemo(
    mapRef,
    mapReady,
  );

  const flyToMissileScenario = useCallback(() => {
    const map = mapRef.current;
    if (!map || missileUseCustom) return;
    const p = getMissilePreset(missilePresetId);
    if (!p) return;
    map.fitBounds(boundsForLonLats(p.launch, p.impact), {
      padding: 80,
      duration: 1200,
    });
  }, [missilePresetId, missileUseCustom]);

  const flyToAirStrikeScenario = useCallback(() => {
    const map = mapRef.current;
    if (!map || airStrikeUseCustom) return;
    const p = getAirStrikePreset(airStrikePresetId);
    if (!p) return;
    const lngs = [p.start[0], p.mid[0], p.impact[0]];
    const lats = [p.start[1], p.mid[1], p.impact[1]];
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 80, duration: 1200 },
    );
  }, [airStrikePresetId, airStrikeUseCustom]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    setStatsError(null);
    try {
      const from = new Date(`${statsFrom}T00:00:00.000Z`);
      const to = new Date(`${statsTo}T23:59:59.999Z`);
      const rows = await fetchAnalyticsDaily({
        from: from.toISOString(),
        to: to.toISOString(),
        country: statsCountry.trim() || undefined,
        type: statsType.trim() || undefined,
      });
      setStatsRows(rows);
    } catch (e) {
      setStatsError(e instanceof Error ? e.message : String(e));
    } finally {
      setStatsLoading(false);
    }
  }, [statsFrom, statsTo, statsCountry, statsType]);

  const typeFilterKey = selectedTypes.slice().sort().join(",");

  const colorByType = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of eventTypes) {
      if (t.color) m.set(t.code, t.color);
    }
    return m;
  }, [eventTypes]);

  const reload = useCallback(async () => {
    const u = new Date(until);
    const types =
      selectedTypes.length > 0 ? selectedTypes : undefined;
    try {
      setLoadError(null);
      const [et, data, ann] = await Promise.all([
        fetchEventTypes(),
        fetchEvents(endOfDayIso(u), types),
        fetchAnnotations(),
      ]);
      setEventTypes(et);
      setEvents(data.events);
      setPaths(data.paths);
      setAnnotations(ann);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      let friendly = raw;
      try {
        const j = JSON.parse(raw) as { message?: string };
        if (typeof j.message === "string") friendly = j.message;
      } catch {
        /* keep raw */
      }
      setLoadError(friendly || "Could not load data from the API.");
      console.error(err);
    }
  }, [until, typeFilterKey]);

  useEffect(() => {
    if (!getToken()) setLoggedIn(false);
    else setLoggedIn(true);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!mapEl.current || mapRef.current) return;
    setMapError(null);
    let map: maplibregl.Map;
    try {
      const [w, s, e, n] = DEFAULT_BOUNDS;
      map = new maplibregl.Map({
        container: mapEl.current,
        style: buildBasemapStyle("voyager"),
        bounds: [
          [w, s],
          [e, n],
        ],
        fitBoundsOptions: { padding: 48, duration: 0 },
      });
    } catch (err) {
      setMapError(
        err instanceof Error ? err.message : "Failed to initialize map.",
      );
      return;
    }
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.on("error", (e: { error?: { message?: string } }) => {
      const msg = e.error?.message ?? "Map error";
      setMapError((prev) => prev ?? msg);
    });
    map.on("load", () => {
      map.addSource("country-borders-focus", {
        type: "geojson",
        data: "/country-borders-focus.geojson",
      });
      map.addLayer({
        id: "country-borders-focus-halo",
        type: "line",
        source: "country-borders-focus",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": [
            "match",
            ["get", "ADM0_A3"],
            "ISR",
            "#2563eb",
            "IRN",
            "#16a34a",
            "#64748b",
          ],
          "line-width": 10,
          "line-opacity": 0.22,
          "line-blur": 1,
        },
      });
      map.addLayer({
        id: "country-borders-focus-line",
        type: "line",
        source: "country-borders-focus",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": [
            "match",
            ["get", "ADM0_A3"],
            "ISR",
            "#1d4ed8",
            "IRN",
            "#15803d",
            "#64748b",
          ],
          "line-width": 4,
          "line-opacity": 1,
        },
      });

      map.addSource("events", {
        type: "geojson",
        data: emptyFc,
      });
      map.addLayer({
        id: "events-glow",
        type: "circle",
        source: "events",
        paint: {
          "circle-radius": [
            "case",
            [">", ["get", "highlight"], 0],
            26,
            18,
          ],
          "circle-color": ["get", "color"],
          "circle-opacity": [
            "case",
            [">", ["get", "highlight"], 0],
            0.45,
            0.25,
          ],
          "circle-blur": 0.8,
        },
      });
      map.addLayer({
        id: "events-core",
        type: "circle",
        source: "events",
        paint: {
          "circle-radius": [
            "case",
            [">", ["get", "highlight"], 0],
            12,
            7,
          ],
          "circle-color": ["get", "color"],
          "circle-opacity": 0.95,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#0f172a",
        },
      });
      map.addSource("paths", {
        type: "geojson",
        data: emptyFc,
      });
      map.addLayer({
        id: "paths-line",
        type: "line",
        source: "paths",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#f97316",
          "line-width": [
            "case",
            [">", ["get", "highlight"], 0],
            5,
            3,
          ],
          "line-opacity": [
            "case",
            [">", ["get", "highlight"], 0],
            1,
            0.85,
          ],
          "line-dasharray": [2, 1],
        },
      });
      map.addSource("annotations", {
        type: "geojson",
        data: emptyFc,
      });
      map.addLayer({
        id: "annotations-fill",
        type: "fill",
        source: "annotations",
        filter: [
          "match",
          ["geometry-type"],
          "Polygon",
          true,
          "MultiPolygon",
          true,
          false,
        ],
        paint: {
          "fill-color": "#38bdf8",
          "fill-opacity": 0.12,
          "fill-outline-color": "#38bdf8",
        },
      });
      map.addLayer({
        id: "annotations-line",
        type: "line",
        source: "annotations",
        filter: [
          "match",
          ["geometry-type"],
          "LineString",
          true,
          "MultiLineString",
          true,
          false,
        ],
        paint: {
          "line-color": "#38bdf8",
          "line-width": 2,
          "line-opacity": 0.85,
        },
      });

      map.addSource("sim-missile-path", { type: "geojson", data: emptyFc });
      map.addLayer({
        id: "sim-missile-line",
        type: "line",
        source: "sim-missile-path",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#f87171",
          "line-width": 2,
          "line-opacity": 0.9,
          "line-dasharray": [2, 2],
        },
      });
      map.addSource("sim-missile-head", { type: "geojson", data: emptyFc });
      map.addLayer({
        id: "sim-missile-head",
        type: "circle",
        source: "sim-missile-head",
        paint: {
          "circle-radius": 9,
          "circle-color": "#fecaca",
          "circle-opacity": 0.95,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });
      map.addSource("sim-impact", { type: "geojson", data: emptyFc });
      map.addLayer({
        id: "sim-impact",
        type: "circle",
        source: "sim-impact",
        paint: {
          "circle-radius": 14,
          "circle-color": "#fb923c",
          "circle-opacity": 0.85,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#fff7ed",
        },
      });

      const draw = new MapboxDraw({
        displayControlsDefault: false,
        controls: { polygon: true, line_string: true, trash: true },
      });
      drawRef.current = draw;
      mapRef.current = map;
      setMapReady(true);
    });
    return () => {
      if (missileRafRef.current != null) {
        cancelAnimationFrame(missileRafRef.current);
      }
      map.remove();
      mapRef.current = null;
      drawRef.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map?.getLayer("basemap-voyager")) return;
    const vis = (id: BasemapId) => (id === basemap ? "visible" : "none");
    map.setLayoutProperty("basemap-voyager", "visibility", vis("voyager"));
    map.setLayoutProperty("basemap-light", "visibility", vis("light"));
    map.setLayoutProperty("basemap-dark", "visibility", vis("dark"));
  }, [basemap, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map?.getSource("events")) return;
    (map.getSource("events") as maplibregl.GeoJSONSource).setData(
      eventsToGeoJSON(events, colorByType, highlightedEventIds),
    );
    (map.getSource("paths") as maplibregl.GeoJSONSource).setData(
      pathsToGeoJSON(paths, highlightedPathIds),
    );
    (map.getSource("annotations") as maplibregl.GeoJSONSource).setData(
      annotationsToGeoJSON(annotations),
    );
  }, [
    mapReady,
    events,
    paths,
    annotations,
    colorByType,
    highlightedEventIds,
    highlightedPathIds,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    const draw = drawRef.current;
    if (!mapReady || !map || !draw) return;
    const ctl = draw as unknown as maplibregl.IControl;
    if (drawEnabled && loggedIn) {
      if (!map.hasControl(ctl)) map.addControl(ctl);
    } else if (map.hasControl(ctl)) {
      map.removeControl(ctl);
    }
  }, [drawEnabled, loggedIn, mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    const draw = drawRef.current;
    if (!mapReady || !map || !draw || !drawEnabled || !loggedIn) return;
    const onCreate = async (e: { features: GeoJSON.Feature[] }) => {
      const f = e.features[0];
      if (!f?.geometry) return;
      try {
        await createAnnotation({ geometry: f.geometry, style: {} });
        draw.deleteAll();
      } catch (err) {
        console.error(err);
        alert(String(err));
      }
    };
    map.on("draw.create", onCreate);
    return () => {
      map.off("draw.create", onCreate);
    };
  }, [mapReady, drawEnabled, loggedIn]);

  const flashHighlightEvent = useCallback((id: string) => {
    setHighlightedEventIds((prev) => {
      const n = new Set(prev);
      n.add(id);
      return n;
    });
    window.setTimeout(() => {
      setHighlightedEventIds((prev) => {
        const n = new Set(prev);
        n.delete(id);
        return n;
      });
    }, 2800);
  }, []);

  const flashHighlightPath = useCallback((id: string) => {
    setHighlightedPathIds((prev) => {
      const n = new Set(prev);
      n.add(id);
      return n;
    });
    window.setTimeout(() => {
      setHighlightedPathIds((prev) => {
        const n = new Set(prev);
        n.delete(id);
        return n;
      });
    }, 2200);
  }, []);

  useEffect(() => {
    const s = io(socketBase(), { transports: ["websocket", "polling"] });
    s.on("event:created", (payload: { event: EventDto }) => {
      flashHighlightEvent(payload.event.id);
      setEvents((prev) => [payload.event, ...prev]);
    });
    s.on("event:updated", (payload: { event: EventDto }) => {
      setEvents((prev) =>
        prev.map((e) => (e.id === payload.event.id ? payload.event : e)),
      );
    });
    s.on("event:deleted", (payload: { id: string }) => {
      setEvents((prev) => prev.filter((e) => e.id !== payload.id));
    });
    s.on("path:created", (payload: { path: EventPathDto }) => {
      flashHighlightPath(payload.path.id);
      setPaths((prev) => [payload.path, ...prev]);
    });
    s.on("annotation:created", (payload: { annotation: MapAnnotationDto }) => {
      setAnnotations((prev) => [payload.annotation, ...prev]);
    });
    return () => {
      s.disconnect();
    };
  }, [flashHighlightEvent, flashHighlightPath]);

  const stopMissileSim = useCallback(() => {
    if (missileRafRef.current != null) {
      cancelAnimationFrame(missileRafRef.current);
      missileRafRef.current = null;
    }
    setMissileRunning(false);
    setMissileRemainMs(0);
    const map = mapRef.current;
    if (map?.getSource("sim-missile-path")) {
      (map.getSource("sim-missile-path") as maplibregl.GeoJSONSource).setData(
        emptyFc,
      );
      (map.getSource("sim-missile-head") as maplibregl.GeoJSONSource).setData(
        emptyFc,
      );
      (map.getSource("sim-impact") as maplibregl.GeoJSONSource).setData(
        emptyFc,
      );
    }
  }, []);

  const startMissileSim = useCallback(() => {
    const map = mapRef.current;
    if (!mapReady || !map?.getSource("sim-missile-path")) {
      return;
    }
    if (!resolvedMissile.valid) {
      window.alert("Enter valid launch and impact longitude / latitude.");
      return;
    }
    const launch = resolvedMissile.launch;
    const impact = resolvedMissile.impact;
    stopMissileSim();
    const durationMs = missileFast ? 30_000 : 6 * 60_000;
    missileDurationMsRef.current = durationMs;
    const line = greatCircleLine(launch, impact, 96);
    missileLineRef.current = line;
    const endAt = Date.now() + durationMs;
    (map.getSource("sim-missile-path") as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: line },
        },
      ],
    });
    setMissileRunning(true);

    const tick = () => {
      const m = mapRef.current;
      if (!m?.getSource("sim-missile-head")) return;
      const now = Date.now();
      const remain = endAt - now;
      setMissileRemainMs(Math.max(0, remain));
      if (remain <= 0) {
        (m.getSource("sim-missile-head") as maplibregl.GeoJSONSource).setData(
          emptyFc,
        );
        (m.getSource("sim-impact") as maplibregl.GeoJSONSource).setData({
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: {},
              geometry: {
                type: "Point",
                coordinates: impact,
              },
            },
          ],
        });
        let pulses = 0;
        const pulse = () => {
          const map2 = mapRef.current;
          if (!map2?.getLayer("sim-impact")) return;
          const o = 0.35 + (pulses % 2) * 0.5;
          map2.setPaintProperty("sim-impact", "circle-opacity", o);
          map2.setPaintProperty("sim-impact", "circle-radius", 10 + (pulses % 5) * 4);
          pulses += 1;
          if (pulses < 12) {
            window.setTimeout(pulse, 120);
          } else {
            window.setTimeout(() => {
              stopMissileSim();
            }, 400);
          }
        };
        pulse();
        missileRafRef.current = null;
        return;
      }
      const t = 1 - remain / durationMs;
      const pos = pointAlongLine(line, t);
      (m.getSource("sim-missile-head") as maplibregl.GeoJSONSource).setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: pos },
          },
        ],
      });
      missileRafRef.current = requestAnimationFrame(tick);
    };
    missileRafRef.current = requestAnimationFrame(tick);
  }, [mapReady, missileFast, stopMissileSim, resolvedMissile]);

  const toggleType = (code: string) => {
    setSelectedTypes((prev) => {
      if (prev.length === 0) return [code];
      if (prev.includes(code)) {
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  };

  const typeActive = (code: string) =>
    selectedTypes.length === 0 || selectedTypes.includes(code);

  const fly = (kind: "region" | "israel" | "iran") => {
    const map = mapRef.current;
    if (!map) return;
    if (kind === "region") {
      const [w, s, e, n] = DEFAULT_BOUNDS;
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 56, duration: 1200 },
      );
    } else if (kind === "israel") {
      map.fitBounds(
        [
          [34.2, 29.4],
          [35.95, 33.45],
        ],
        { padding: 48, duration: 1200 },
      );
    } else {
      map.fitBounds(
        [
          [44.0, 25.0],
          [63.5, 40.0],
        ],
        { padding: 48, duration: 1200 },
      );
    }
  };

  const onLogin = async () => {
    try {
      const r = await loginAdmin(adminSecret);
      setToken(r.accessToken);
      setLoggedIn(true);
    } catch (e) {
      alert(String(e));
    }
  };

  const onLogout = () => {
    setToken(null);
    setLoggedIn(false);
    setDrawEnabled(false);
  };

  const onAddEvent = async () => {
    try {
      await createEvent({
        typeCode: newEvent.typeCode,
        title: newEvent.title || "Untitled",
        occurredAt: new Date(newEvent.occurredAt).toISOString(),
        coordinates: [Number(newEvent.lon), Number(newEvent.lat)],
      });
      setNewEvent((x) => ({ ...x, title: "" }));
    } catch (e) {
      alert(String(e));
    }
  };

  const onAddSamplePath = async () => {
    try {
      await createPath({
        coordinates: [
          [34.8, 32.1],
          [40.2, 29.5],
          [48.5, 32.0],
        ],
      });
    } catch (e) {
      alert(String(e));
    }
  };

  const typesForUi =
    eventTypes.length > 0
      ? eventTypes
      : [
          {
            id: 1,
            code: "air_strike",
            label: "Air strike",
            icon: null,
            color: "#ef4444",
            metadata: {},
          } as EventTypeDto,
        ];

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {(loadError || mapError) && (
        <div
          className="pointer-events-auto z-20 border-b border-amber-800/80 bg-amber-950/95 px-4 py-2 text-sm text-amber-100"
          role="alert"
        >
          {loadError && (
            <p>
              <strong className="font-semibold">API: </strong>
              {loadError}
            </p>
          )}
          {mapError && (
            <p className={loadError ? "mt-1" : ""}>
              <strong className="font-semibold">Map: </strong>
              {mapError}
            </p>
          )}
          <p className="mt-2 text-xs text-amber-200/90">
            If data fails to load, ensure the API is running (port 3001) and
            Postgres is up (
            <code className="rounded bg-black/30 px-1">docker compose up -d</code>{" "}
            then <code className="rounded bg-black/30 px-1">pnpm migrate</code>{" "}
            in <code className="rounded bg-black/30 px-1">apps/api</code>).
          </p>
        </div>
      )}
      <div ref={mapEl} className="relative min-h-0 flex-1 w-full" />
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-sm flex-col gap-3">
        <div className="pointer-events-auto rounded-lg border border-slate-700/80 bg-slate-900/90 p-3 text-slate-100 shadow-xl backdrop-blur">
          <h1 className="text-sm font-semibold tracking-tight">
            ConflictFlow — Israel / Iran region
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Live data updates in real time; filters only change which stored
            events are loaded.
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            <span className="text-[10px] uppercase text-slate-500">Basemap</span>
            {(
              [
                ["voyager", "Voyager"],
                ["light", "Light"],
                ["dark", "Dark"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`rounded px-2 py-0.5 text-xs ${
                  basemap === id
                    ? "bg-emerald-700 text-white"
                    : "bg-slate-800 hover:bg-slate-700"
                }`}
                onClick={() => setBasemap(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700"
              onClick={() => fly("region")}
            >
              Region
            </button>
            <button
              type="button"
              className="rounded bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700"
              onClick={() => fly("israel")}
            >
              Israel
            </button>
            <button
              type="button"
              className="rounded bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700"
              onClick={() => fly("iran")}
            >
              Iran
            </button>
          </div>
          <label className="mt-3 block text-xs text-slate-400">
            Timeline (as of)
            <input
              type="datetime-local"
              className="mt-1 w-full rounded border border-slate-600 bg-slate-950 px-2 py-1 text-slate-100"
              value={toLocalInputValue(until)}
              onChange={(e) => {
                const d = new Date(e.target.value);
                setUntil(endOfDayIso(d));
              }}
            />
          </label>
          <div className="mt-3 border-t border-slate-700 pt-2">
            <p className="text-xs font-medium text-slate-300">Filter by type</p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Only affects which events are loaded from the server — not
              animations.
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              {typesForUi.map((t) => (
                <button
                  key={t.code}
                  type="button"
                  className={`rounded px-2 py-0.5 text-xs ${
                    typeActive(t.code)
                      ? "bg-sky-700 text-white"
                      : "bg-slate-800 text-slate-400 line-through"
                  }`}
                  onClick={() => toggleType(t.code)}
                >
                  {t.label ?? t.code}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[10px] text-slate-500">
              Empty = show all types. Click to narrow; click again to toggle off.
            </p>
          </div>
        </div>

        <div className="pointer-events-auto rounded-lg border border-slate-700/80 bg-slate-900/90 p-3 text-slate-100 shadow-xl backdrop-blur">
          <p className="text-xs font-medium text-slate-300">Demos (local)</p>
          <p className="mt-0.5 text-[10px] text-slate-500">
            Approximate coordinates for illustration only.
          </p>
          <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
            <input
              type="checkbox"
              checked={missileFast}
              onChange={(e) => setMissileFast(e.target.checked)}
            />
            Quick test (30s) — off = 6:00 countdown
          </label>
          <p className="mt-2 text-[10px] font-medium uppercase text-slate-500">
            Missile arc
          </p>
          <label className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
            <input
              type="checkbox"
              checked={missileUseCustom}
              onChange={(e) => setMissileUseCustom(e.target.checked)}
            />
            Custom launch / impact
          </label>
          {!missileUseCustom ? (
            <div className="mt-1 flex flex-wrap gap-1">
              <select
                className="max-w-full flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-[11px]"
                value={missilePresetId}
                onChange={(e) => {
                  setMissilePresetId(e.target.value);
                  setTimeout(() => flyToMissileScenario(), 0);
                }}
              >
                {MISSILE_SCENARIO_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="rounded bg-slate-800 px-2 py-1 text-[10px] hover:bg-slate-700"
                onClick={() => flyToMissileScenario()}
              >
                Fly
              </button>
            </div>
          ) : (
            <div className="mt-1 grid grid-cols-2 gap-1 text-[10px]">
              <span className="col-span-2 text-slate-500">Launch</span>
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1 py-0.5"
                placeholder="Lon"
                value={missileCustomLaunchLon}
                onChange={(e) => setMissileCustomLaunchLon(e.target.value)}
              />
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1 py-0.5"
                placeholder="Lat"
                value={missileCustomLaunchLat}
                onChange={(e) => setMissileCustomLaunchLat(e.target.value)}
              />
              <span className="col-span-2 text-slate-500">Impact</span>
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1 py-0.5"
                placeholder="Lon"
                value={missileCustomImpactLon}
                onChange={(e) => setMissileCustomImpactLon(e.target.value)}
              />
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1 py-0.5"
                placeholder="Lat"
                value={missileCustomImpactLat}
                onChange={(e) => setMissileCustomImpactLat(e.target.value)}
              />
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={missileRunning}
              className="rounded bg-rose-700 px-2 py-1 text-xs font-medium hover:bg-rose-600 disabled:opacity-50"
              onClick={() => startMissileSim()}
            >
              {missileRunning
                ? `Missile ${formatCountdown(missileRemainMs)}`
                : "Simulate missile"}
            </button>
            {missileRunning && (
              <button
                type="button"
                className="rounded bg-slate-700 px-2 py-1 text-xs hover:bg-slate-600"
                onClick={() => stopMissileSim()}
              >
                Stop
              </button>
            )}
          </div>
          <p className="mt-3 text-[10px] font-medium uppercase text-slate-500">
            Air strike
          </p>
          <label className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
            <input
              type="checkbox"
              checked={airStrikeUseCustom}
              onChange={(e) => setAirStrikeUseCustom(e.target.checked)}
            />
            Custom path (start / mid / impact)
          </label>
          {!airStrikeUseCustom ? (
            <div className="mt-1 flex flex-wrap gap-1">
              <select
                className="max-w-full flex-1 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-[11px]"
                value={airStrikePresetId}
                onChange={(e) => {
                  setAirStrikePresetId(e.target.value);
                  setTimeout(() => flyToAirStrikeScenario(), 0);
                }}
              >
                {AIR_STRIKE_SCENARIO_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="rounded bg-slate-800 px-2 py-1 text-[10px] hover:bg-slate-700"
                onClick={() => flyToAirStrikeScenario()}
              >
                Fly
              </button>
            </div>
          ) : (
            <div className="mt-1 grid grid-cols-2 gap-1 text-[10px]">
              <span className="col-span-2 text-slate-500">Start</span>
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1"
                value={airCustomStartLon}
                onChange={(e) => setAirCustomStartLon(e.target.value)}
              />
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1"
                value={airCustomStartLat}
                onChange={(e) => setAirCustomStartLat(e.target.value)}
              />
              <span className="col-span-2 text-slate-500">Mid</span>
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1"
                value={airCustomMidLon}
                onChange={(e) => setAirCustomMidLon(e.target.value)}
              />
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1"
                value={airCustomMidLat}
                onChange={(e) => setAirCustomMidLat(e.target.value)}
              />
              <span className="col-span-2 text-slate-500">Impact</span>
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1"
                value={airCustomImpactLon}
                onChange={(e) => setAirCustomImpactLon(e.target.value)}
              />
              <input
                className="rounded border border-slate-600 bg-slate-950 px-1"
                value={airCustomImpactLat}
                onChange={(e) => setAirCustomImpactLat(e.target.value)}
              />
            </div>
          )}
          <button
            type="button"
            disabled={airStrikeRunning}
            className="mt-2 w-full rounded bg-orange-800 px-2 py-1.5 text-xs font-medium hover:bg-orange-700 disabled:opacity-50"
            onClick={() => {
              const fallback: AirStrikeScenarioPoints = {
                start: [35.2, 33.1],
                mid: [35.45, 32.85],
                impact: [35.2, 32.4],
              };
              startAirStrikeDemo(resolvedAirStrike ?? fallback);
            }}
          >
            {airStrikeRunning ? "Air strike demo…" : "Play air strike demo"}
          </button>
        </div>

        <div className="pointer-events-auto rounded-lg border border-slate-700/80 bg-slate-900/90 p-3 text-slate-100 shadow-xl backdrop-blur">
          <button
            type="button"
            className="flex w-full items-center justify-between text-left text-xs font-medium text-slate-300"
            onClick={() => setStatsOpen((o) => !o)}
          >
            History / stats
            <span className="text-slate-500">{statsOpen ? "−" : "+"}</span>
          </button>
          {statsOpen && (
            <div className="mt-2 space-y-2 text-[11px]">
              <p className="text-[10px] text-slate-500">
                Daily counts from the API (UTC days).
              </p>
              <div className="grid grid-cols-2 gap-1">
                <label className="text-slate-500">
                  From
                  <input
                    type="date"
                    className="mt-0.5 w-full rounded border border-slate-600 bg-slate-950 px-1 py-0.5"
                    value={statsFrom}
                    onChange={(e) => setStatsFrom(e.target.value)}
                  />
                </label>
                <label className="text-slate-500">
                  To
                  <input
                    type="date"
                    className="mt-0.5 w-full rounded border border-slate-600 bg-slate-950 px-1 py-0.5"
                    value={statsTo}
                    onChange={(e) => setStatsTo(e.target.value)}
                  />
                </label>
              </div>
              <input
                className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1 text-[11px]"
                placeholder="Country (e.g. IR)"
                value={statsCountry}
                onChange={(e) => setStatsCountry(e.target.value.toUpperCase())}
              />
              <input
                className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1 text-[11px]"
                placeholder="Type code (e.g. missile)"
                value={statsType}
                onChange={(e) => setStatsType(e.target.value)}
              />
              <button
                type="button"
                className="w-full rounded bg-sky-800 py-1 text-xs hover:bg-sky-700"
                disabled={statsLoading}
                onClick={() => void loadStats()}
              >
                {statsLoading ? "Loading…" : "Load rollup"}
              </button>
              {statsError && (
                <p className="text-[10px] text-rose-400">{statsError}</p>
              )}
              {statsRows.length > 0 && (
                <div className="max-h-40 overflow-auto rounded border border-slate-700">
                  <table className="w-full text-[10px]">
                    <thead>
                      <tr className="border-b border-slate-700 text-left text-slate-500">
                        <th className="px-1 py-0.5">Date</th>
                        <th className="px-1 py-0.5">CC</th>
                        <th className="px-1 py-0.5">Type</th>
                        <th className="px-1 py-0.5">N</th>
                      </tr>
                    </thead>
                    <tbody>
                      {statsRows.map((r, i) => (
                        <tr key={`${r.date}-${r.countryCode ?? ""}-${r.typeCode}-${i}`} className="border-b border-slate-800/80">
                          <td className="px-1 py-0.5">{r.date}</td>
                          <td className="px-1 py-0.5">{r.countryCode ?? "—"}</td>
                          <td className="px-1 py-0.5">{r.typeCode}</td>
                          <td className="px-1 py-0.5">{r.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pointer-events-auto rounded-lg border border-slate-700/80 bg-slate-900/90 p-3 text-slate-100 shadow-xl backdrop-blur">
          <p className="text-xs font-medium text-slate-300">Moderator</p>
          {!loggedIn ? (
            <div className="mt-2 space-y-2">
              <input
                type="password"
                placeholder="Admin secret"
                className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1 text-sm"
                value={adminSecret}
                onChange={(e) => setAdminSecret(e.target.value)}
              />
              <button
                type="button"
                className="w-full rounded bg-sky-600 py-1.5 text-sm font-medium hover:bg-sky-500"
                onClick={() => void onLogin()}
              >
                Get token
              </button>
            </div>
          ) : (
            <div className="mt-2 space-y-2 text-xs">
              <p className="text-emerald-400">Signed in (JWT)</p>
              <button
                type="button"
                className="w-full rounded bg-slate-800 py-1 hover:bg-slate-700"
                onClick={onLogout}
              >
                Log out
              </button>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={drawEnabled}
                  onChange={(e) => setDrawEnabled(e.target.checked)}
                />
                Draw shapes (annotations)
              </label>
              <div className="space-y-1 border-t border-slate-700 pt-2">
                <input
                  className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1"
                  placeholder="Title"
                  value={newEvent.title}
                  onChange={(e) =>
                    setNewEvent((x) => ({ ...x, title: e.target.value }))
                  }
                />
                <div className="grid grid-cols-2 gap-1">
                  <input
                    className="rounded border border-slate-600 bg-slate-950 px-2 py-1"
                    placeholder="Lon"
                    value={newEvent.lon}
                    onChange={(e) =>
                      setNewEvent((x) => ({ ...x, lon: e.target.value }))
                    }
                  />
                  <input
                    className="rounded border border-slate-600 bg-slate-950 px-2 py-1"
                    placeholder="Lat"
                    value={newEvent.lat}
                    onChange={(e) =>
                      setNewEvent((x) => ({ ...x, lat: e.target.value }))
                    }
                  />
                </div>
                <select
                  className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1"
                  value={newEvent.typeCode}
                  onChange={(e) =>
                    setNewEvent((x) => ({ ...x, typeCode: e.target.value }))
                  }
                >
                  {typesForUi.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="w-full rounded bg-emerald-700 py-1 hover:bg-emerald-600"
                  onClick={() => void onAddEvent()}
                >
                  Add event
                </button>
                <button
                  type="button"
                  className="w-full rounded bg-amber-700 py-1 hover:bg-amber-600"
                  onClick={() => void onAddSamplePath()}
                >
                  Add sample path
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
