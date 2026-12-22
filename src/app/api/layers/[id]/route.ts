import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { layers } from "@/db/schema";
import { fail, sanitizeColor, sanitizeStr } from "@/lib/server";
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
    const patch: Partial<{ name: string; color: string }> = {};
    const name = sanitizeStr(body.name, 80)?.trim();
    if (name) patch.name = name;
    const c = sanitizeColor(body.color);
    if (c) patch.color = c;
    if (Object.keys(patch).length === 0)
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    const [row] = await db.update(layers).set(patch).where(eq(layers.id, id)).returning();
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(row);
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
    await db.delete(layers).where(eq(layers.id, id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
