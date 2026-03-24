import {
  DEFAULT_MISSILE_PRESET_ID,
  getMissilePreset,
} from "@/lib/scenarioPresets";

/** Great-circle interpolation (WGS84), lon/lat degrees. */

export type LonLat = [number, number];

const _defaultMissile = getMissilePreset(DEFAULT_MISSILE_PRESET_ID)!;

/** Default demo arc (first named missile preset). */
export const DEFAULT_MISSILE_LAUNCH: LonLat = _defaultMissile.launch;
export const DEFAULT_MISSILE_IMPACT: LonLat = _defaultMissile.impact;

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export function greatCirclePoint(
  start: LonLat,
  end: LonLat,
  t: number,
): LonLat {
  const lon1 = start[0] * D2R;
  const lat1 = start[1] * D2R;
  const lon2 = end[0] * D2R;
  const lat2 = end[1] * D2R;
  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((lat1 - lat2) / 2) ** 2 +
          Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon1 - lon2) / 2) ** 2,
      ),
    );
  if (d < 1e-10) return [start[0], start[1]];
  const a = Math.sin((1 - t) * d) / Math.sin(d);
  const b = Math.sin(t * d) / Math.sin(d);
  const x =
    a * Math.cos(lat1) * Math.cos(lon1) + b * Math.cos(lat2) * Math.cos(lon2);
  const y =
    a * Math.cos(lat1) * Math.sin(lon1) + b * Math.cos(lat2) * Math.sin(lon2);
  const z = a * Math.sin(lat1) + b * Math.sin(lat2);
  const lat = Math.atan2(z, Math.sqrt(x * x + y * y));
  const lon = Math.atan2(y, x);
  return [lon * R2D, lat * R2D];
}

/** Sample the arc for LineString display and interpolation index. */
export function greatCircleLine(
  start: LonLat,
  end: LonLat,
  segments: number,
): LonLat[] {
  const pts: LonLat[] = [];
  for (let i = 0; i <= segments; i++) {
    pts.push(greatCirclePoint(start, end, i / segments));
  }
  return pts;
}

/** Position along precomputed line by fractional index 0..line.length-1 */
export function pointAlongLine(line: LonLat[], t: number): LonLat {
  if (line.length === 0) return [0, 0];
  if (line.length === 1) return line[0];
  const max = line.length - 1;
  const x = t * max;
  const i = Math.min(Math.floor(x), max - 1);
  const f = x - i;
  const a = line[i];
  const b = line[i + 1];
  return [
    a[0] + f * (b[0] - a[0]),
    a[1] + f * (b[1] - a[1]),
  ];
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return "0:00";
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
