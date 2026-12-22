import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { Role } from "./types";

export type Session = { username: string; role: Role };

const COOKIE = "landmap_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

type Account = { username: string; password: string; role: Role };

/** Accounts come from environment variables, so no password is stored in the code. */
function accounts(): Account[] {
  const list: Account[] = [];
  const adminPass = process.env.ADMIN_PASSWORD;
  const viewerPass = process.env.VIEWER_PASSWORD;
  if (adminPass) {
    list.push({
      username: process.env.ADMIN_USERNAME || "admin",
      password: adminPass,
      role: "admin",
    });
  }
  if (viewerPass) {
    list.push({
      username: process.env.VIEWER_USERNAME || "viewer",
      password: viewerPass,
      role: "viewer",
    });
  }
  return list;
}

export function accountsConfigured(): boolean {
  return accounts().length > 0;
}

const sha = (s: string) => createHash("sha256").update(s).digest();
/** Compare two strings without leaking how many characters match. */
const same = (a: string, b: string) => timingSafeEqual(sha(a), sha(b));

export function checkLogin(username: string, password: string): Session | null {
  for (const a of accounts()) {
    if (same(username, a.username) && same(password, a.password)) {
      return { username: a.username, role: a.role };
    }
  }
  return null;
}

/** Key for the session signature. Derived from the passwords unless SESSION_SECRET is set. */
function signingKey(): string {
  const explicit = process.env.SESSION_SECRET;
  if (explicit) return explicit;
  const passes = [
    process.env.ADMIN_PASSWORD ?? "",
    process.env.VIEWER_PASSWORD ?? "",
    process.env.ADMIN_USERNAME ?? "",
    process.env.VIEWER_USERNAME ?? "",
  ].join("|");
  return createHash("sha256").update(`landmap-session:${passes}`).digest("hex");
}

function sign(data: string): string {
  return createHmac("sha256", signingKey()).update(data).digest("base64url");
}

function makeToken(s: Session): string {
  const payload = Buffer.from(
    JSON.stringify({ u: s.username, r: s.role, exp: Date.now() + MAX_AGE * 1000 }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readToken(token: string | undefined): Session | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const good = sign(payload);
  if (good.length !== sig.length) return null;
  if (!timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      u?: string;
      r?: string;
      exp?: number;
    };
    if (!data.u || (data.r !== "admin" && data.r !== "viewer")) return null;
    if (!data.exp || data.exp < Date.now()) return null;
    // The account must still exist (so a removed account loses access at once).
    if (!accounts().some((a) => a.username === data.u && a.role === data.r)) return null;
    return { username: data.u, role: data.r };
  } catch {
    return null;
  }
}

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function setSessionCookie(s: Session) {
  const store = await cookies();
  store.set(COOKIE, makeToken(s), { ...cookieOptions, maxAge: MAX_AGE });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.set(COOKIE, "", { ...cookieOptions, maxAge: 0 });
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return readToken(store.get(COOKIE)?.value);
}

/** Reply for a request with no valid login. */
export function unauthorized() {
  return NextResponse.json({ error: "Please log in to continue." }, { status: 401 });
}

/** Reply for a view-only account that tries to change something. */
export function forbidden() {
  return NextResponse.json(
    { error: "View-only account: you cannot change the map." },
    { status: 403 },
  );
}
