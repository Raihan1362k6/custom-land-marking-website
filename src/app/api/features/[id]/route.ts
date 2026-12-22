import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { features } from "@/db/schema";
import { isValidGeometry, kindOf, measureGeometry } from "@/lib/geo";
import { pickFeatureFields, toFeatureDTO } from "@/lib/server";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const db = getDb();
  const id = Number((await ctx.params).id);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Record<string, unknown> = { ...pickFeatureFields(body), updatedAt: new Date() };
  if (body.geometry !== undefined) {
    if (!isValidGeometry(body.geometry))
      return NextResponse.json({ error: "Invalid geometry" }, { status: 400 });
    patch.geometry = body.geometry;
    patch.kind = kindOf(body.geometry);
    patch.measure = measureGeometry(body.geometry);
  }
  const [row] = await db.update(features).set(patch).where(eq(features.id, id)).returning();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(toFeatureDTO(row));
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const db = getDb();
  const id = Number((await ctx.params).id);
  await db.delete(features).where(eq(features.id, id));
  return NextResponse.json({ ok: true });
}
