import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { features, layers } from "@/db/schema";
import { isValidGeometry, kindOf, measureGeometry } from "@/lib/geo";
import { fail, pickFeatureFields, toFeatureDTO } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const rows = await db.select().from(features).orderBy(asc(features.id));
    return NextResponse.json(rows.map(toFeatureDTO));
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const db = getDb();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (!isValidGeometry(body.geometry))
      return NextResponse.json({ error: "Invalid geometry" }, { status: 400 });
    const geometry = body.geometry;
    const fields = pickFeatureFields(body);
    // A layer that no longer exists must not block the save.
    if (typeof fields.layerId === "number") {
      const [layer] = await db
        .select({ id: layers.id })
        .from(layers)
        .where(eq(layers.id, fields.layerId));
      if (!layer) fields.layerId = null;
    }
    const [row] = await db
      .insert(features)
      .values({
        ...fields,
        kind: kindOf(geometry),
        geometry,
        measure: measureGeometry(geometry),
      })
      .returning();
    return NextResponse.json(toFeatureDTO(row), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
