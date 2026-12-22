import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { features, layers } from "@/db/schema";
import { isValidGeometry, kindOf, measureGeometry } from "@/lib/geo";
import { fail, pickFeatureFields, toFeatureDTO } from "@/lib/server";
import { forbidden, getSession, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const session = await getSession();
  if (!session) return unauthorized();
  if (session.role !== "admin") return forbidden();
  try {
    const db = getDb();
    const id = Number((await ctx.params).id);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const fields = pickFeatureFields(body);
    const patch: Record<string, unknown> = { ...fields, updatedAt: new Date() };
    if (typeof fields.layerId === "number") {
      const [layer] = await db
        .select({ id: layers.id })
        .from(layers)
        .where(eq(layers.id, fields.layerId));
      if (!layer) patch.layerId = null;
    }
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
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const session = await getSession();
  if (!session) return unauthorized();
  if (session.role !== "admin") return forbidden();
  try {
    const db = getDb();
    const id = Number((await ctx.params).id);
    await db.delete(features).where(eq(features.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
