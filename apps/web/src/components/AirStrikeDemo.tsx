"use client";

import maplibregl from "maplibre-gl";
import type { RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const PLANE = "✈";
const MISSILE = "🚀";

export type AirStrikeScenarioPoints = {
  start: [number, number];
  mid: [number, number];
  impact: [number, number];
};

/** Short client-only demo: plane moves east, releases missile toward a target, small flash at impact. */
export function useAirStrikeDemo(
  mapRef: RefObject<maplibregl.Map | null>,
  mapReady: boolean,
) {
  const [running, setRunning] = useState(false);
  const planeRef = useRef<maplibregl.Marker | null>(null);
  const missileRef = useRef<maplibregl.Marker | null>(null);
  const rafRef = useRef<number | null>(null);

  const cleanup = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    planeRef.current?.remove();
    planeRef.current = null;
    missileRef.current?.remove();
    missileRef.current = null;
    setRunning(false);
  }, []);

  useEffect(() => () => cleanup(), [cleanup]);

  const start = useCallback((scenario?: AirStrikeScenarioPoints) => {
    const map = mapRef.current;
    if (!map || !mapReady || running) return;
    cleanup();
    setRunning(true);

    const start = scenario?.start ?? ([35.2, 33.1] as [number, number]);
    const mid = scenario?.mid ?? ([35.45, 32.85] as [number, number]);
    const impact = scenario?.impact ?? ([35.2, 32.4] as [number, number]);

    const elPlane = document.createElement("div");
    elPlane.className =
      "flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/80 text-lg shadow-lg ring-2 ring-sky-500/50";
    elPlane.textContent = PLANE;
    planeRef.current = new maplibregl.Marker({ element: elPlane }).setLngLat(start).addTo(map);

    const elMiss = document.createElement("div");
    elMiss.className =
      "flex h-6 w-6 items-center justify-center rounded-full bg-red-900/90 text-sm shadow-md";
    elMiss.textContent = MISSILE;
    elMiss.style.display = "none";
    missileRef.current = new maplibregl.Marker({ element: elMiss }).setLngLat(start).addTo(map);

    const t0 = performance.now();
    const phase1 = 3500;
    const phase2 = 2500;

    const tick = (now: number) => {
      const t = now - t0;
      if (t < phase1) {
        const u = t / phase1;
        const lng = start[0] + u * (mid[0] - start[0]);
        const lat = start[1] + u * (mid[1] - start[1]);
        planeRef.current?.setLngLat([lng, lat]);
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      elMiss.style.display = "flex";
      if (t < phase1 + phase2) {
        const u = (t - phase1) / phase2;
        const lng = mid[0] + u * (impact[0] - mid[0]);
        const lat = mid[1] + u * (impact[1] - mid[1]);
        missileRef.current?.setLngLat([lng, lat]);
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      missileRef.current?.setLngLat(impact);
      const flash = document.createElement("div");
      flash.className =
        "h-6 w-6 rounded-full bg-orange-400/90 shadow-[0_0_20px_rgba(251,146,60,0.9)] animate-ping";
      const m = new maplibregl.Marker({ element: flash })
        .setLngLat(impact)
        .addTo(map);
      setTimeout(() => {
        m.remove();
        cleanup();
      }, 1200);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [mapRef, mapReady, running, cleanup]);

  return { startAirStrikeDemo: start, airStrikeRunning: running };
}
