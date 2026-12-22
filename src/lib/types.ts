import type { Geometry, Kind } from "./geo";

/** admin = can view and edit. viewer = view only. */
export type Role = "admin" | "viewer";

export type LayerDTO = {
  id: number;
  name: string;
  color: string;
  sortOrder: number;
};

export type FeatureDTO = {
  id: number;
  layerId: number | null;
  kind: Kind;
  name: string;
  notes: string;
  color: string;
  plotNo: string;
  khatianNo: string;
  mouza: string;
  owner: string;
  geometry: Geometry;
  measure: number;
  updatedAt: string;
};

export const PALETTE = [
  "#58a6ff",
  "#3fb950",
  "#f2cc60",
  "#ff7b72",
  "#d2a8ff",
  "#ff9bce",
  "#56d4dd",
  "#ffa657",
];
