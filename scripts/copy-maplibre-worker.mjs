import fs from "node:fs";

// MapLibre v6 loads its worker from a separate file. Copy it into public/
// so the browser can load it from the same site.
const src = "node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs";
const destDir = "public/maplibre";
const dest = `${destDir}/maplibre-gl-worker.mjs`;

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log(`Copied ${src} -> ${dest}`);
