import type { Pos } from "./geo";

// Where the map opens: Chechra village and the area right around it.
export const FOCUS_CENTER: Pos = [88.600785, 25.325992];

export const CORRIDOR_RADIUS_KM = 3.5;

export type Place = {
  name: string;
  lon: number;
  lat: number;
  main?: boolean;
  // OpenStreetMap already labels this place on the street base map.
  osmLabel?: boolean;
};

// Places that get a name label on the map (normal map text, like Google Maps).
export const FOCUS_PLACES: Place[] = [
  { name: "Chechra", lon: FOCUS_CENTER[0], lat: FOCUS_CENTER[1], main: true },
  { name: "Hosenpur", lon: 88.6091, lat: 25.3345 },
  { name: "Karai", lon: 88.5921, lat: 25.3366 },
  { name: "Santirhati", lon: 88.6174, lat: 25.3257 },
  { name: "Jaminipara", lon: 88.59397, lat: 25.34344 },
  { name: "Nischinta", lon: 88.611389, lat: 25.342721 },
  { name: "Kamalpur", lon: 88.603547, lat: 25.350776 },
  { name: "Minapara", lon: 88.619477, lat: 25.350253 },
  // Main towns of Dakshin Dinajpur.
  { name: "Tapan", lon: 88.57085, lat: 25.30776, osmLabel: true },
  { name: "Balurghat", lon: 88.7780654, lat: 25.2234352, osmLabel: true },
];

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LON = 111.32 * Math.cos((25.3 * Math.PI) / 180);

function circle(center: Pos, km: number): Pos[] {
  const out: Pos[] = [];
  const dLat = km / KM_PER_DEG_LAT;
  const dLon = km / KM_PER_DEG_LON;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    out.push([center[0] + Math.cos(a) * dLon, center[1] + Math.sin(a) * dLat]);
  }
  return out;
}

const ring = circle(FOCUS_CENTER, CORRIDOR_RADIUS_KM);

// Bounds of the Chechra area. The map opens on this view.
export const FOCUS_BOUNDS: [Pos, Pos] = ring.reduce<[Pos, Pos]>(
  ([min, max], p) => [
    [Math.min(min[0], p[0]), Math.min(min[1], p[1])],
    [Math.max(max[0], p[0]), Math.max(max[1], p[1])],
  ],
  [
    [Infinity, Infinity],
    [-Infinity, -Infinity],
  ],
);

// Bounds of Dakshin Dinajpur district (from public/data/district.geojson).
export const DISTRICT_BOUNDS: [Pos, Pos] = [
  [88.1652641, 25.1644216],
  [89.0093706, 25.6070207],
];

// Limits for panning: the whole district plus a small margin.
export const DISTRICT_MAX_BOUNDS: [Pos, Pos] = [
  [DISTRICT_BOUNDS[0][0] - 0.03, DISTRICT_BOUNDS[0][1] - 0.03],
  [DISTRICT_BOUNDS[1][0] + 0.03, DISTRICT_BOUNDS[1][1] + 0.03],
];
