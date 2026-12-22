import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { features } from "@/db/schema";
import { isValidGeometry, kindOf, measureGeometry } from "@/lib/geo";
import { pickFeatureFields, toFeatureDTO } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const rows = await db.select().from(features).orderBy(asc(features.id));
  return NextResponse.json(rows.map(toFeatureDTO));
}

export async function POST(req: Request) {
  const db = getDb();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!isValidGeometry(body.geometry))
    return NextResponse.json({ error: "Invalid geometry" }, { status: 400 });
  const geometry = body.geometry;
  const [row] = await db
    .insert(features)
    .values({
      ...pickFeatureFields(body),
      kind: kindOf(geometry),
      geometry,
      measure: measureGeometry(geometry),
    })
    .returning();
  return NextResponse.json(toFeatureDTO(row), { status: 201 });
}
