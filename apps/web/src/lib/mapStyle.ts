import type { StyleSpecification } from "maplibre-gl";

export type BasemapId = "voyager" | "light" | "dark";

const ATTRIB =
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> © <a href="https://carto.com/attributions">CARTO</a>';

function rasterTiles(subdomain: string, path: string): string[] {
  return [`https://${subdomain}.basemaps.cartocdn.com/${path}/{z}/{x}/{y}.png`];
}

/** Carto Voyager — readable, balanced (default). */
const voyagerTiles = [
  ...rasterTiles("a", "rastertiles/voyager"),
  ...rasterTiles("b", "rastertiles/voyager"),
  ...rasterTiles("c", "rastertiles/voyager"),
];

/** Carto Positron — light. */
const lightTiles = [
  ...rasterTiles("a", "light_all"),
  ...rasterTiles("b", "light_all"),
  ...rasterTiles("c", "light_all"),
];

/** Carto Dark Matter. */
const darkTiles = [
  ...rasterTiles("a", "dark_all"),
  ...rasterTiles("b", "dark_all"),
  ...rasterTiles("c", "dark_all"),
];

/**
 * Single style with three mutually exclusive raster basemaps (toggle visibility in app).
 * Default: Voyager (best readability for geography).
 */
export function buildBasemapStyle(defaultBasemap: BasemapId = "voyager"): StyleSpecification {
  const vis = (id: BasemapId): "visible" | "none" =>
    id === defaultBasemap ? "visible" : "none";

  return {
    version: 8,
    name: "Carto multi-basemap",
    sources: {
      basemap_voyager: {
        type: "raster",
        tiles: voyagerTiles,
        tileSize: 256,
        attribution: ATTRIB,
      },
      basemap_light: {
        type: "raster",
        tiles: lightTiles,
        tileSize: 256,
        attribution: ATTRIB,
      },
      basemap_dark: {
        type: "raster",
        tiles: darkTiles,
        tileSize: 256,
        attribution: ATTRIB,
      },
    },
    layers: [
      {
        id: "basemap-voyager",
        type: "raster",
        source: "basemap_voyager",
        minzoom: 0,
        maxzoom: 19,
        layout: { visibility: vis("voyager") },
        paint: {
          "raster-saturation": -0.1,
          "raster-contrast": 0.05,
        },
      },
      {
        id: "basemap-light",
        type: "raster",
        source: "basemap_light",
        minzoom: 0,
        maxzoom: 19,
        layout: { visibility: vis("light") },
      },
      {
        id: "basemap-dark",
        type: "raster",
        source: "basemap_dark",
        minzoom: 0,
        maxzoom: 19,
        layout: { visibility: vis("dark") },
        paint: {
          "raster-brightness-min": 0.15,
          "raster-brightness-max": 0.85,
        },
      },
    ],
  };
}

/** @deprecated use buildBasemapStyle("dark") */
export const FREE_RASTER_DARK_STYLE: StyleSpecification = buildBasemapStyle("dark");
