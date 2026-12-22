import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { features } from "@/db/schema";
import { isValidGeometry, kindOf, measureGeometry } from "@/lib/geo";
import { pickFeatureFields, toFeatureDTO } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Import a GeoJSON FeatureCollection (e.g. a previous export). */
export async function POST(req: Request) {
  const db = getDb();
  const body = (await req.json().catch(() => null)) as {
    features?: { geometry?: unknown; properties?: Record<string, unknown> }[];
    layerId?: number | null;
  } | null;
  if (!body || !Array.isArray(body.features))
    return NextResponse.json({ error: "Expected a GeoJSON FeatureCollection" }, { status: 400 });

  const values = [];
  for (const f of body.features.slice(0, 2000)) {
    if (!isValidGeometry(f.geometry)) continue;
    const props = { ...(f.properties ?? {}) };
    delete props.layerId;
    values.push({
      ...pickFeatureFields(props),
      layerId: typeof body.layerId === "number" ? body.layerId : null,
      kind: kindOf(f.geometry),
      geometry: f.geometry,
      measure: measureGeometry(f.geometry),
    });
  }
  if (values.length === 0)
    return NextResponse.json({ error: "No valid features found" }, { status: 400 });
  const rows = await db.insert(features).values(values).returning();
  return NextResponse.json(rows.map(toFeatureDTO), { status: 201 });
}
