import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { layers } from "@/db/schema";
import { sanitizeColor, sanitizeStr } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  let rows = await db.select().from(layers).orderBy(asc(layers.sortOrder), asc(layers.id));
  if (rows.length === 0) {
    await db.insert(layers).values([
      { name: "My Lands", color: "#3fb950", sortOrder: 0 },
      { name: "Places", color: "#58a6ff", sortOrder: 1 },
    ]);
    rows = await db.select().from(layers).orderBy(asc(layers.sortOrder), asc(layers.id));
  }
  return NextResponse.json(rows);
}

export async function POST(req: Request) {
  const db = getDb();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = sanitizeStr(body.name, 80)?.trim();
  if (!name) return NextResponse.json({ error: "Name required" }, { status: 400 });
  const [row] = await db
    .insert(layers)
    .values({ name, color: sanitizeColor(body.color) ?? "#58a6ff", sortOrder: 99 })
    .returning();
  return NextResponse.json(row, { status: 201 });
}
