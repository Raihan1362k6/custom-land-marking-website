import { NextResponse } from "next/server";
import { asc, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { layers } from "@/db/schema";
import { fail, sanitizeColor, sanitizeStr } from "@/lib/server";
import { forbidden, getSession, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await getSession())) return unauthorized();
  try {
    const db = getDb();
    let rows = await db.select().from(layers).orderBy(asc(layers.sortOrder), asc(layers.id));
    if (rows.length === 0) {
      // Seed the two default layers once, even if two requests arrive together.
      await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(1729)`);
        const existing = await tx.select({ id: layers.id }).from(layers).limit(1);
        if (existing.length === 0) {
          await tx.insert(layers).values([
            { name: "My Lands", color: "#3fb950", sortOrder: 0 },
            { name: "Places", color: "#58a6ff", sortOrder: 1 },
          ]);
        }
      });
      rows = await db.select().from(layers).orderBy(asc(layers.sortOrder), asc(layers.id));
    }
    return NextResponse.json(rows);
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  if (session.role !== "admin") return forbidden();
  try {
    const db = getDb();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const name = sanitizeStr(body.name, 80)?.trim();
    if (!name) return NextResponse.json({ error: "Name required" }, { status: 400 });
    const [row] = await db
      .insert(layers)
      .values({ name, color: sanitizeColor(body.color) ?? "#58a6ff", sortOrder: 99 })
      .returning();
    return NextResponse.json(row, { status: 201 });
  } catch (e) {
    return fail(e);
  }
}
