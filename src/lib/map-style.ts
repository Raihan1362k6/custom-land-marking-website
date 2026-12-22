import type { Map as MapLibreMap, StyleSpecification } from "maplibre-gl";

export type Base = "dark" | "street" | "sat";

export const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

const FONT = ["Noto Sans Bold"];
const FONT_REGULAR = ["Noto Sans Regular"];

// CARTO raster tiles need a (free) API key. Set NEXT_PUBLIC_CARTO_API_KEY in .env.
const CARTO_KEY = process.env.NEXT_PUBLIC_CARTO_API_KEY;
const CARTO_Q = CARTO_KEY ? `?key=${encodeURIComponent(CARTO_KEY)}` : "";

export function buildStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
    sources: {
      dark: {
        type: "raster",
        tiles: [
          `https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png${CARTO_Q}`,
          `https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png${CARTO_Q}`,
          `https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png${CARTO_Q}`,
        ],
        tileSize: 256,
        // CARTO serves raster tiles up to zoom 18; above that MapLibre overzooms.
        maxzoom: 18,
      },
      street: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        maxzoom: 19,
      },
      sat: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 18,
      },
      places: { type: "geojson", data: EMPTY },
      district: { type: "geojson", data: EMPTY },
      feats: { type: "geojson", data: EMPTY },
      selected: { type: "geojson", data: EMPTY },
      draft: { type: "geojson", data: EMPTY },
      handles: { type: "geojson", data: EMPTY },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#0b0d10" } },
      { id: "base-dark", type: "raster", source: "dark" },
      { id: "base-street", type: "raster", source: "street", layout: { visibility: "none" } },
      { id: "base-sat", type: "raster", source: "sat", layout: { visibility: "none" } },
      {
        id: "district-line",
        type: "line",
        source: "district",
        paint: {
          "line-color": "#58a6ff",
          "line-width": 2,
          "line-opacity": 0.85,
          "line-dasharray": [3, 2],
        },
      },
      // --- saved features ---
      {
        id: "feat-fill",
        type: "fill",
        source: "feats",
        filter: ["==", ["get", "kind"], "polygon"],
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.3 },
      },
      {
        id: "feat-poly-line",
        type: "line",
        source: "feats",
        filter: ["==", ["get", "kind"], "polygon"],
        layout: { "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 2.2 },
      },
      {
        id: "feat-line",
        type: "line",
        source: "feats",
        filter: ["==", ["get", "kind"], "line"],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 4 },
      },
      // --- selection highlight ---
      {
        id: "sel-fill",
        type: "fill",
        source: "selected",
        filter: ["==", ["get", "kind"], "polygon"],
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.18 },
      },
      {
        id: "sel-glow",
        type: "line",
        source: "selected",
        filter: ["!=", ["get", "kind"], "point"],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#ffffff", "line-width": 8, "line-opacity": 0.35, "line-blur": 2 },
      },
      {
        id: "sel-line",
        type: "line",
        source: "selected",
        filter: ["!=", ["get", "kind"], "point"],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 3.5 },
      },
      {
        id: "sel-point-glow",
        type: "circle",
        source: "selected",
        filter: ["==", ["get", "kind"], "point"],
        paint: {
          "circle-radius": 17,
          "circle-color": "#ffffff",
          "circle-opacity": 0.28,
          "circle-blur": 0.4,
        },
      },
      {
        id: "feat-point",
        type: "circle",
        source: "feats",
        filter: ["==", ["get", "kind"], "point"],
        paint: {
          "circle-radius": 8,
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2.5,
        },
      },
      {
        id: "feat-line-label",
        type: "symbol",
        source: "feats",
        minzoom: 12,
        filter: ["==", ["get", "kind"], "line"],
        layout: {
          "symbol-placement": "line",
          "text-field": ["get", "label"],
          "text-font": FONT,
          "text-size": 12,
        },
        paint: { "text-color": "#ffffff", "text-halo-color": "rgba(8,10,14,.9)", "text-halo-width": 1.6 },
      },
      {
        id: "feat-label",
        type: "symbol",
        source: "feats",
        minzoom: 10,
        filter: ["!=", ["get", "kind"], "line"],
        layout: {
          "text-field": ["get", "label"],
          "text-font": FONT,
          "text-size": 12,
          "text-anchor": "top",
          "text-offset": [
            "case",
            ["==", ["get", "kind"], "point"],
            ["literal", [0, 0.9]],
            ["literal", [0, -0.6]],
          ],
          "text-max-width": 9,
          "text-optional": true,
        },
        paint: { "text-color": "#ffffff", "text-halo-color": "rgba(8,10,14,.9)", "text-halo-width": 1.6 },
      },
      // --- drawing in progress ---
      {
        id: "draft-fill",
        type: "fill",
        source: "draft",
        filter: ["==", ["get", "part"], "fill"],
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.25 },
      },
      {
        id: "draft-line",
        type: "line",
        source: "draft",
        filter: ["==", ["get", "part"], "line"],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 3, "line-dasharray": [2, 1.5] },
      },
      {
        id: "draft-pts",
        type: "circle",
        source: "draft",
        filter: ["==", ["get", "part"], "vertex"],
        paint: {
          "circle-radius": 5,
          "circle-color": "#ffffff",
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 2.5,
        },
      },
      // --- vertex editing ---
      {
        id: "edit-mid",
        type: "circle",
        source: "handles",
        filter: ["==", ["get", "part"], "mid"],
        paint: {
          "circle-radius": 4.5,
          "circle-color": "#ffffff",
          "circle-opacity": 0.55,
          "circle-stroke-color": "#0b0d10",
          "circle-stroke-width": 1,
        },
      },
      {
        id: "edit-vertex",
        type: "circle",
        source: "handles",
        filter: ["==", ["get", "part"], "vertex"],
        paint: {
          "circle-radius": 7,
          "circle-color": "#ffffff",
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 3,
        },
      },
      // --- place names (normal map text: small, regular weight, soft halo) ---
      {
        id: "place-label-side",
        type: "symbol",
        source: "places",
        minzoom: 11,
        filter: ["!=", ["get", "main"], true],
        layout: {
          "text-field": ["get", "name"],
          "text-font": FONT_REGULAR,
          "text-size": ["interpolate", ["linear"], ["zoom"], 11, 11, 16, 13],
          "text-max-width": 8,
          "text-optional": true,
        },
        paint: { "text-color": "#3c4043", "text-halo-color": "#ffffff", "text-halo-width": 2 },
      },
      {
        id: "place-label-main",
        type: "symbol",
        source: "places",
        minzoom: 9,
        filter: ["==", ["get", "main"], true],
        layout: {
          "text-field": ["get", "name"],
          "text-font": FONT,
          "text-size": ["interpolate", ["linear"], ["zoom"], 10, 12.5, 16, 15],
          "text-max-width": 8,
        },
        paint: { "text-color": "#202124", "text-halo-color": "#ffffff", "text-halo-width": 2.2 },
      },
    ],
  };
}

export function setBase(map: MapLibreMap, base: Base) {
  const vis = (id: string, on: boolean) =>
    map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
  vis("base-dark", base === "dark");
  vis("base-street", base === "street");
  vis("base-sat", base === "sat");
  // Place names: dark text on the light map, light text on dark / aerial maps.
  const light = base === "street";
  for (const id of ["place-label-main", "place-label-side"]) {
    map.setPaintProperty(id, "text-color", light ? "#202124" : "#f2f5f9");
    map.setPaintProperty(id, "text-halo-color", light ? "#ffffff" : "rgba(8,10,14,.92)");
  }
  // Places marked osmLabel are already printed on the street map (OpenStreetMap).
  // Hide our copies there so names are not shown twice.
  map.setFilter(
    "place-label-main",
    light
      ? ["all", ["==", ["get", "main"], true], ["!=", ["get", "osmLabel"], true]]
      : ["==", ["get", "main"], true],
  );
  map.setFilter(
    "place-label-side",
    light
      ? ["all", ["!=", ["get", "main"], true], ["!=", ["get", "osmLabel"], true]]
      : ["!=", ["get", "main"], true],
  );
  for (const id of ["feat-label", "feat-line-label"]) {
    map.setPaintProperty(id, "text-color", light ? "#1f2937" : "#ffffff");
    map.setPaintProperty(id, "text-halo-color", light ? "rgba(255,255,255,.95)" : "rgba(8,10,14,.9)");
  }
}
