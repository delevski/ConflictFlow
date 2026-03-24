/** Lon/lat degrees (same as missileSim `LonLat`). */
export type LonLat = [number, number];

/** Named missile arc demos (approximate WGS84 — not verified operational data). */
export type MissileScenarioPreset = {
  id: string;
  label: string;
  description?: string;
  launch: LonLat;
  impact: LonLat;
};

/** Air strike demo: plane path + missile release + impact (client-only animation). */
export type AirStrikeScenarioPreset = {
  id: string;
  label: string;
  description?: string;
  start: LonLat;
  mid: LonLat;
  impact: LonLat;
};

export const DEFAULT_MISSILE_PRESET_ID = "yazd_to_eilat";

export const MISSILE_SCENARIO_PRESETS: MissileScenarioPreset[] = [
  {
    id: "yazd_to_eilat",
    label: "Yazd → Eilat",
    description: "Approx. launch near Yazd (IR), impact near Eilat (IL).",
    launch: [54.35, 31.9],
    impact: [34.95, 29.55],
  },
  {
    id: "isfahan_to_tel_aviv",
    label: "Isfahan → Tel Aviv area",
    launch: [51.68, 32.65],
    impact: [34.78, 32.08],
  },
  {
    id: "legacy_iran_israel",
    label: "Legacy demo (central Iran → coastal IL)",
    launch: [51.389, 35.689],
    impact: [34.75, 32.02],
  },
];

export const DEFAULT_AIR_STRIKE_PRESET_ID = "lebanon_coast_demo";

export const AIR_STRIKE_SCENARIO_PRESETS: AirStrikeScenarioPreset[] = [
  {
    id: "isfahan_air_strike",
    label: "Isfahan (single strike point)",
    description: "Short demo centered on Isfahan.",
    start: [51.65, 32.65],
    mid: [51.72, 32.62],
    impact: [51.68, 32.65],
  },
  {
    id: "lebanon_coast_demo",
    label: "Lebanon offshore → Israel (original)",
    start: [35.2, 33.1],
    mid: [35.45, 32.85],
    impact: [35.2, 32.4],
  },
];

export function getMissilePreset(id: string): MissileScenarioPreset | undefined {
  return MISSILE_SCENARIO_PRESETS.find((p) => p.id === id);
}

export function getAirStrikePreset(id: string): AirStrikeScenarioPreset | undefined {
  return AIR_STRIKE_SCENARIO_PRESETS.find((p) => p.id === id);
}

/** Bounds padding for flying the map to a missile scenario. */
export function boundsForLonLats(a: LonLat, b: LonLat): [[number, number], [number, number]] {
  const west = Math.min(a[0], b[0]);
  const east = Math.max(a[0], b[0]);
  const south = Math.min(a[1], b[1]);
  const north = Math.max(a[1], b[1]);
  return [
    [west, south],
    [east, north],
  ];
}
