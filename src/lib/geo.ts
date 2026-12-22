export type Pos = [number, number];

export type Geometry =
  | { type: "Point"; coordinates: Pos }
  | { type: "LineString"; coordinates: Pos[] }
  | { type: "Polygon"; coordinates: Pos[][] };

export type Kind = "point" | "line" | "polygon";

const R = 6378137;
const rad = (d: number) => (d * Math.PI) / 180;

export function ringArea(ring: Pos[]): number {
  if (ring.length < 3) return 0;
  let total = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % n];
    total += rad(p2[0] - p1[0]) * (2 + Math.sin(rad(p1[1])) + Math.sin(rad(p2[1])));
  }
  return Math.abs((total * R * R) / 2);
}

export function distance(a: Pos, b: Pos): number {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function lineLength(coords: Pos[]): number {
  let t = 0;
  for (let i = 1; i < coords.length; i++) t += distance(coords[i - 1], coords[i]);
  return t;
}

export function perimeter(ring: Pos[]): number {
  if (ring.length < 2) return 0;
  return lineLength([...ring, ring[0]]);
}

export function measureGeometry(g: Geometry): number {
  if (g.type === "Polygon") return ringArea(g.coordinates[0]);
  if (g.type === "LineString") return lineLength(g.coordinates);
  return 0;
}

export function kindOf(g: Geometry): Kind {
  return g.type === "Point" ? "point" : g.type === "LineString" ? "line" : "polygon";
}

export function isValidGeometry(g: unknown): g is Geometry {
  if (!g || typeof g !== "object") return false;
  const geo = g as { type?: string; coordinates?: unknown };
  const isPos = (p: unknown) =>
    Array.isArray(p) &&
    p.length >= 2 &&
    typeof p[0] === "number" &&
    typeof p[1] === "number" &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90;
  if (geo.type === "Point") return isPos(geo.coordinates);
  if (geo.type === "LineString")
    return Array.isArray(geo.coordinates) && geo.coordinates.length >= 2 && geo.coordinates.every(isPos);
  if (geo.type === "Polygon")
    return (
      Array.isArray(geo.coordinates) &&
      geo.coordinates.length >= 1 &&
      Array.isArray(geo.coordinates[0]) &&
      (geo.coordinates[0] as unknown[]).length >= 4 &&
      (geo.coordinates[0] as unknown[]).every(isPos)
    );
  return false;
}

export function centroid(g: Geometry): Pos {
  if (g.type === "Point") return g.coordinates;
  const pts = g.type === "LineString" ? g.coordinates : g.coordinates[0];
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}

export function bounds(g: Geometry): [Pos, Pos] {
  const pts: Pos[] =
    g.type === "Point" ? [g.coordinates] : g.type === "LineString" ? g.coordinates : g.coordinates[0];
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]);
    minY = Math.min(minY, p[1]);
    maxX = Math.max(maxX, p[0]);
    maxY = Math.max(maxY, p[1]);
  }
  return [
    [minX, minY],
    [maxX, maxY],
  ];
}

// ---- formatting -------------------------------------------------------------
const SQFT = 0.09290304;
export const DECIMAL = 40.468564224; // 1 decimal (শতক) = 1/100 acre
export const KATHA = 720 * SQFT; // West Bengal katha = 720 sq ft
export const BIGHA = 20 * KATHA; // 1 bigha = 20 katha = 14,400 sq ft
export const ACRE = 4046.8564224;

const nf = (n: number, d = 2) =>
  n.toLocaleString("en-IN", { maximumFractionDigits: d, minimumFractionDigits: 0 });

export type AreaRow = { label: string; value: string };

export function areaBreakdown(m2: number): AreaRow[] {
  return [
    { label: "Bigha", value: nf(m2 / BIGHA, 3) },
    { label: "Katha", value: nf(m2 / KATHA, 2) },
    { label: "Decimal (শতক)", value: nf(m2 / DECIMAL, 2) },
    { label: "Acre", value: nf(m2 / ACRE, 4) },
    { label: "Hectare", value: nf(m2 / 10000, 4) },
    { label: "Sq. metre", value: nf(m2, 1) },
    { label: "Sq. feet", value: nf(m2 / SQFT, 0) },
  ];
}

export function shortArea(m2: number): string {
  if (m2 <= 0) return "—";
  if (m2 >= BIGHA * 0.5) return `${nf(m2 / BIGHA, 2)} bigha`;
  if (m2 >= KATHA * 0.5) return `${nf(m2 / KATHA, 1)} katha`;
  return `${nf(m2, 0)} m²`;
}

export function formatLength(m: number): string {
  if (m >= 1000) return `${nf(m / 1000, 2)} km`;
  return `${nf(m, 1)} m`;
}
