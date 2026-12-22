import { NextResponse } from "next/server";
import type { FeatureRow } from "@/db/schema";
import type { FeatureDTO } from "./types";
import type { Geometry, Kind } from "./geo";

/** Turn an unexpected database error into a JSON reply with a short, readable cause. */
export function fail(e: unknown) {
  console.error("[api]", e);
  const cause = (e instanceof Error ? (e as { cause?: unknown }).cause : undefined) as
    | { message?: string; code?: string; detail?: string; constraint?: string }
    | undefined;
  const base = cause?.message || (e instanceof Error ? e.message : "Server error");
  const extra = [cause?.code, cause?.detail, cause?.constraint && `constraint ${cause.constraint}`]
    .filter(Boolean)
    .join(" · ");
  return NextResponse.json(
    { error: `Database error: ${base}${extra ? ` (${extra})` : ""}` },
    { status: 500 },
  );
}

export function toFeatureDTO(r: FeatureRow): FeatureDTO {
  return {
    id: r.id,
    layerId: r.layerId,
    kind: r.kind as Kind,
    name: r.name,
    notes: r.notes,
    color: r.color,
    plotNo: r.plotNo,
    khatianNo: r.khatianNo,
    mouza: r.mouza,
    owner: r.owner,
    geometry: r.geometry as Geometry,
    measure: r.measure,
    updatedAt: r.updatedAt.toISOString(),
  };
}

const str = (v: unknown, max = 4000) =>
  typeof v === "string" ? v.slice(0, max) : undefined;

const color = (v: unknown) =>
  typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined;

/** Pull the editable text fields out of an untrusted body. */
export function pickFeatureFields(body: Record<string, unknown>) {
  const out: Partial<{
    name: string;
    notes: string;
    color: string;
    plotNo: string;
    khatianNo: string;
    mouza: string;
    owner: string;
    layerId: number | null;
  }> = {};
  const name = str(body.name, 200);
  if (name !== undefined) out.name = name;
  const notes = str(body.notes);
  if (notes !== undefined) out.notes = notes;
  const c = color(body.color);
  if (c) out.color = c;
  const plotNo = str(body.plotNo, 100);
  if (plotNo !== undefined) out.plotNo = plotNo;
  const khatianNo = str(body.khatianNo, 100);
  if (khatianNo !== undefined) out.khatianNo = khatianNo;
  const mouza = str(body.mouza, 200);
  if (mouza !== undefined) out.mouza = mouza;
  const owner = str(body.owner, 200);
  if (owner !== undefined) out.owner = owner;
  if ("layerId" in body) {
    out.layerId = typeof body.layerId === "number" ? body.layerId : null;
  }
  return out;
}

export { color as sanitizeColor, str as sanitizeStr };
