import { NextResponse } from "next/server";
import { getSession, unauthorized } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Proxy to OpenStreetMap Nominatim, biased to Dakshin Dinajpur.
export async function GET(req: Request) {
  if (!(await getSession())) return unauthorized();
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q || q.length < 2) return NextResponse.json([]);
  // Search inside Dakshin Dinajpur district.
  const url =
    "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8" +
    "&viewbox=88.16,25.61,89.01,25.16&bounded=1&countrycodes=in&q=" +
    encodeURIComponent(q);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "dakshin-dinajpur-land-map/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return NextResponse.json([]);
    const data = (await res.json()) as {
      display_name: string;
      lat: string;
      lon: string;
      type: string;
      name?: string;
    }[];
    return NextResponse.json(
      data.map((d) => ({
        name: d.name || d.display_name.split(",")[0],
        detail: d.display_name,
        type: d.type,
        lat: Number(d.lat),
        lon: Number(d.lon),
      })),
    );
  } catch {
    return NextResponse.json([]);
  }
}
