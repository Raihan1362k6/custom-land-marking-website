"use client";

import dynamic from "next/dynamic";

const MapApp = dynamic(() => import("./MapApp"), {
  ssr: false,
  loading: () => <div id="boot">loading district…</div>,
});

export default function MapLoader() {
  return <MapApp />;
}
