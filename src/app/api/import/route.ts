import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { features, layers } from "@/db/schema";
import { isValidGeometry, kindOf, measureGeometry } from "@/lib/geo";
import { fail, pickFeatureFields, toFeatureDTO } from "@/lib/server";
import { forbidden, getSession, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Import a GeoJSON FeatureCollection (e.g. a previous export). */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  if (session.role !== "admin") return forbidden();
  try {
    const db = getDb();
    const body = (await req.json().catch(() => null)) as {
      features?: { geometry?: unknown; properties?: Record<string, unknown> }[];
      layerId?: number | null;
    } | null;
    if (!body || !Array.isArray(body.features))
      return NextResponse.json({ error: "Expected a GeoJSON FeatureCollection" }, { status: 400 });

    let layerId: number | null = null;
    if (typeof body.layerId === "number") {
      const [layer] = await db
        .select({ id: layers.id })
        .from(layers)
        .where(eq(layers.id, body.layerId));
      if (layer) layerId = layer.id;
    }

    const values = [];
    for (const f of body.features.slice(0, 2000)) {
      if (!isValidGeometry(f.geometry)) continue;
      const props = { ...(f.properties ?? {}) };
      delete props.layerId;
      values.push({
        ...pickFeatureFields(props),
        layerId,
        kind: kindOf(f.geometry),
        geometry: f.geometry,
        measure: measureGeometry(f.geometry),
      });
    }
    if (values.length === 0)
      return NextResponse.json({ error: "No valid features found" }, { status: 400 });
    const rows = await db.insert(features).values(values).returning();
    return NextResponse.json(rows.map(toFeatureDTO), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
