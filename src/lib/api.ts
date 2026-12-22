import type { FeatureDTO, LayerDTO } from "./types";
import type { Geometry } from "./geo";

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const e = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(e.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const api = {
  layers: () => fetch("/api/layers", { cache: "no-store" }).then((r) => json<LayerDTO[]>(r)),
  features: () => fetch("/api/features", { cache: "no-store" }).then((r) => json<FeatureDTO[]>(r)),
  createLayer: (b: { name: string; color: string }) =>
    fetch("/api/layers", send("POST", b)).then((r) => json<LayerDTO>(r)),
  updateLayer: (id: number, b: Partial<{ name: string; color: string }>) =>
    fetch(`/api/layers/${id}`, send("PATCH", b)).then((r) => json<LayerDTO>(r)),
  deleteLayer: (id: number) => fetch(`/api/layers/${id}`, send("DELETE")).then((r) => json(r)),
  createFeature: (b: Partial<FeatureDTO> & { geometry: Geometry }) =>
    fetch("/api/features", send("POST", b)).then((r) => json<FeatureDTO>(r)),
  updateFeature: (id: number, b: Partial<FeatureDTO>) =>
    fetch(`/api/features/${id}`, send("PATCH", b)).then((r) => json<FeatureDTO>(r)),
  deleteFeature: (id: number) => fetch(`/api/features/${id}`, send("DELETE")).then((r) => json(r)),
  importGeoJSON: (b: unknown) =>
    fetch("/api/import", send("POST", b)).then((r) => json<FeatureDTO[]>(r)),
  geocode: (q: string, signal?: AbortSignal) =>
    fetch(`/api/geocode?q=${encodeURIComponent(q)}`, { signal }).then((r) =>
      json<GeoResult[]>(r),
    ),
};

export type GeoResult = {
  name: string;
  detail: string;
  type: string;
  lat: number;
  lon: number;
};
