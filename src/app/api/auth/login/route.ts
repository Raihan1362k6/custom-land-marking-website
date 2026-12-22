import { NextResponse } from "next/server";
import { accountsConfigured, checkLogin, setSessionCookie } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Simple in-memory limit: 8 wrong tries per address in 10 minutes.
const fails = new Map<string, { n: number; until: number }>();

export async function POST(req: Request) {
  if (!accountsConfigured()) {
    return NextResponse.json(
      { error: "Login is not set up. Add ADMIN_PASSWORD and VIEWER_PASSWORD in the settings." },
      { status: 500 },
    );
  }
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
  const now = Date.now();
  const rec = fails.get(ip);
  if (rec && rec.until > now && rec.n >= 8) {
    return NextResponse.json(
      { error: "Too many wrong tries. Wait 10 minutes and try again." },
      { status: 429 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { username?: unknown; password?: unknown };
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const session = username && password ? checkLogin(username, password) : null;
  if (!session) {
    fails.set(
      ip,
      rec && rec.until > now
        ? { n: rec.n + 1, until: rec.until }
        : { n: 1, until: now + 10 * 60 * 1000 },
    );
    if (fails.size > 1000) fails.clear();
    return NextResponse.json({ error: "Wrong username or password." }, { status: 401 });
  }
  fails.delete(ip);
  await setSessionCookie(session);
  return NextResponse.json({ ok: true, ...session });
}
