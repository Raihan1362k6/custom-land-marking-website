"use client";

import dynamic from "next/dynamic";
import type { Role } from "@/lib/types";

const MapApp = dynamic(() => import("./MapApp"), {
  ssr: false,
  loading: () => <div id="boot">loading district…</div>,
});

export default function MapLoader({ role, username }: { role: Role; username: string }) {
  return <MapApp role={role} username={username} />;
}
