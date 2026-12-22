import { NextResponse } from "next/server";
import { getSession, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return unauthorized();
  return NextResponse.json(session);
}
