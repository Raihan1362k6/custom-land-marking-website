"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, MapLayerMouseEvent, MapLayerTouchEvent } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type GeoResult } from "@/lib/api";
import {
  areaBreakdown,
  bounds as geomBounds,
  formatLength,
  lineLength,
  measureGeometry,
  ringArea,
  shortArea,
  type Geometry,
  type Pos,
} from "@/lib/geo";
import {
  FOCUS_BOUNDS,
  DISTRICT_BOUNDS,
  DISTRICT_MAX_BOUNDS,
  FOCUS_PLACES,
} from "@/lib/focus";
import { buildStyle, EMPTY, setBase, type Base } from "@/lib/map-style";
import type { FeatureDTO, LayerDTO, Role } from "@/lib/types";
import Panel from "./Panel";
import Palette, { type Command, type Town } from "./Palette";
import LayersDock from "./LayersDock";

type Mode = "idle" | "point" | "line" | "polygon";
type Saving = "idle" | "saving" | "saved" | "error";

// Places shown in the search palette and on the map.
const TOWNS: Town[] = FOCUS_PLACES.map((p) => ({ name: p.name, lon: p.lon, lat: p.lat }));

const isDesktop = () => typeof window !== "undefined" && window.innerWidth > 760;

const setSrc = (map: maplibregl.Map, id: string, data: GeoJSON.FeatureCollection) =>
  (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);

// CSS filter for the aerial photo. Close up it gets heavier sharpening so the
// stretched photo pixels keep clear edges. Set on the canvas directly.
const satFilter = (base: Base, zoom: number): string => {
  if (base !== "sat") return "";
  return zoom > 17.2
    ? 'brightness(1.16) contrast(1.24) saturate(1.35) url("#sat-sharpen-hi")'
    : 'brightness(1.2) contrast(1.18) saturate(1.4) url("#sat-sharpen")';
};
const SAT_HI_ZOOM = 17.2;

export default function MapApp({ role, username }: { role: Role; username: string }) {
  const canEdit = role === "admin";
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const baseRef = useRef<Base>("dark");

  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [layers, setLayers] = useState<LayerDTO[]>([]);
  const [features, setFeatures] = useState<FeatureDTO[]>([]);
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  // Satellite imagery is the default view every time the page opens.
  const [base, setBaseState] = useState<Base>("sat");
  const [prevBase, setPrevBase] = useState<Base>("sat");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [justCreated, setJustCreated] = useState(false);
  const [mode, setMode] = useState<Mode>("idle");
  const [draft, setDraft] = useState<Pos[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [saving, setSaving] = useState<Saving>("idle");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [searchPin, setSearchPin] = useState<{ name: string; lon: number; lat: number } | null>(null);
  const [isMac, setIsMac] = useState(false);

  // Latest values for map event handlers (registered once).
  const S = useRef({ features, layers, hidden, selectedId, mode, editing, draft });
  S.current = { features, layers, hidden, selectedId, mode, editing, draft };
  const cursorRef = useRef<Pos | null>(null);
  const dragRef = useRef<{ id: number; idx: number; geom: Geometry } | null>(null);
  const pending = useRef(new Map<number, Partial<FeatureDTO>>());
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinMarker = useRef<maplibregl.Marker | null>(null);
  const userMarker = useRef<maplibregl.Marker | null>(null);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // ---------- data load ----------
  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
    Promise.all([api.layers(), api.features()])
      .then(([l, f]) => {
        setLayers(l);
        setFeatures(f);
        setLoaded(true);
      })
      .catch((e) => {
        setLoaded(true);
        const why = e instanceof Error && e.message ? ` ${e.message.slice(0, 240)}` : "";
        toast(`Could not load your saved places.${why}`);
      });
  }, [toast]);

  // ---------- helpers ----------
  const layerFor = useCallback((kind: Mode): LayerDTO | undefined => {
    const ls = S.current.layers;
    return kind === "polygon" ? ls[0] : (ls[1] ?? ls[0]);
  }, []);

  const fit = useCallback((g: Geometry) => {
    const map = mapRef.current;
    if (!map) return;
    const desktop = isDesktop();
    if (g.type === "Point") {
      map.flyTo({
        center: g.coordinates,
        zoom: Math.max(map.getZoom(), 17),
        padding: desktop ? { right: 360, top: 0, left: 0, bottom: 0 } : { bottom: 300, top: 0, left: 0, right: 0 },
        duration: 900,
      });
      return;
    }
    const [a, b] = geomBounds(g);
    map.fitBounds([a, b], {
      padding: desktop
        ? { top: 90, bottom: 90, left: 90, right: 420 }
        : { top: 90, bottom: 340, left: 40, right: 40 },
      maxZoom: 18,
      duration: 900,
    });
  }, []);

  const select = useCallback((id: number | null) => {
    setSelectedId(id);
    setEditing(false);
    setJustCreated(false);
  }, []);

  // ---------- persistence ----------
  const flush = useCallback(
    async (id: number) => {
      const patch = pending.current.get(id);
      pending.current.delete(id);
      timers.current.delete(id);
      if (!patch) return;
      setSaving("saving");
      try {
        const row = await api.updateFeature(id, patch);
        setFeatures((fs) =>
          fs.map((f) => (f.id === id ? { ...f, measure: row.measure, updatedAt: row.updatedAt } : f)),
        );
        setSaving(pending.current.size ? "saving" : "saved");
      } catch {
        setSaving("error");
      }
    },
    [],
  );

  const updateFeature = useCallback(
    (id: number, patch: Partial<FeatureDTO>, immediate = false) => {
      setFeatures((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
      pending.current.set(id, { ...pending.current.get(id), ...patch });
      setSaving("saving");
      const t = timers.current.get(id);
      if (t) clearTimeout(t);
      if (immediate) void flush(id);
      else timers.current.set(id, setTimeout(() => void flush(id), 500));
    },
    [flush],
  );

  const createFeature = useCallback(
    async (geometry: Geometry) => {
      if (!canEdit) return;
      const kind: Mode =
        geometry.type === "Point" ? "point" : geometry.type === "LineString" ? "line" : "polygon";
      const layer = layerFor(kind);
      const count = S.current.features.filter(
        (f) => f.kind === (kind === "point" ? "point" : kind),
      ).length;
      const label = kind === "polygon" ? "Plot" : kind === "line" ? "Path" : "Pin";
      try {
        const row = await api.createFeature({
          geometry,
          layerId: layer?.id ?? null,
          color: layer?.color ?? "#58a6ff",
          name: `${label} ${count + 1}`,
        });
        setFeatures((fs) => [...fs, row]);
        if (layer && S.current.hidden.has(layer.id)) {
          setHidden((h) => {
            const n = new Set(h);
            n.delete(layer.id);
            return n;
          });
        }
        setSelectedId(row.id);
        setEditing(false);
        setJustCreated(true);
        setSaving("saved");
      } catch (e) {
        toast(e instanceof Error ? e.message : "Could not save.");
      }
    },
    [layerFor, toast, canEdit],
  );

  const deleteFeature = useCallback(
    async (id: number) => {
      try {
        await api.deleteFeature(id);
        setFeatures((fs) => fs.filter((f) => f.id !== id));
        select(null);
        toast("Deleted.");
      } catch {
        toast("Could not delete.");
      }
    },
    [select, toast],
  );

  // ---------- drawing ----------
  const needed = mode === "polygon" ? 3 : 2;

  const finishDraw = useCallback(() => {
    const { mode: m, draft: d } = S.current;
    if (m === "polygon" && d.length >= 3) {
      void createFeature({ type: "Polygon", coordinates: [[...d, d[0]]] });
    } else if (m === "line" && d.length >= 2) {
      void createFeature({ type: "LineString", coordinates: d });
    } else {
      toast(m === "polygon" ? "A plot needs at least 3 corners." : "A line needs at least 2 points.");
      return;
    }
    cursorRef.current = null;
    setDraft([]);
    setMode("idle");
  }, [createFeature, toast]);

  const cancelDraw = useCallback(() => {
    cursorRef.current = null;
    setDraft([]);
    setMode("idle");
  }, []);

  const startMode = useCallback(
    (m: Mode) => {
      if (!canEdit && m !== "idle") return;
      cursorRef.current = null;
      setDraft([]);
      setPaletteOpen(false);
      setLayersOpen(false);
      if (m !== "idle") {
        select(null);
        if (!S.current.layers.length) toast("Loading layers…");
      }
      setMode((cur) => (cur === m ? "idle" : m));
    },
    [select, toast, canEdit],
  );

  const draftColor = useCallback(
    () => layerFor(S.current.mode === "idle" ? "polygon" : S.current.mode)?.color ?? "#58a6ff",
    [layerFor],
  );

  const renderDraft = useCallback(() => {
    const map = mapRef.current;
    if (!map || !map.getSource("draft")) return;
    const { mode: m, draft: d } = S.current;
    if (m === "idle" || m === "point" || d.length === 0) {
      setSrc(map, "draft", EMPTY);
      return;
    }
    const color = draftColor();
    const cur = cursorRef.current;
    const path: Pos[] = cur ? [...d, cur] : [...d];
    const fs: GeoJSON.Feature[] = [];
    if (m === "polygon" && path.length >= 3) {
      fs.push({
        type: "Feature",
        properties: { part: "fill", color },
        geometry: { type: "Polygon", coordinates: [[...path, path[0]]] },
      });
    }
    const linePath = m === "polygon" && path.length >= 3 ? [...path, path[0]] : path;
    if (linePath.length >= 2) {
      fs.push({
        type: "Feature",
        properties: { part: "line", color },
        geometry: { type: "LineString", coordinates: linePath },
      });
    }
    d.forEach((p) =>
      fs.push({
        type: "Feature",
        properties: { part: "vertex", color },
        geometry: { type: "Point", coordinates: p },
      }),
    );
    setSrc(map, "draft", { type: "FeatureCollection", features: fs });
  }, [draftColor]);

  useEffect(() => {
    renderDraft();
  }, [draft, mode, ready, renderDraft]);

  const draftInfo = useMemo(() => {
    if (mode === "polygon" && draft.length >= 3) {
      const a = ringArea(draft);
      return `${areaBreakdown(a)[0].value} bigha · ${areaBreakdown(a)[1].value} katha · ${areaBreakdown(a)[2].value} decimal`;
    }
    if (mode === "line" && draft.length >= 2) return formatLength(lineLength(draft));
    return "";
  }, [mode, draft]);

  // ---------- map init ----------
  useEffect(() => {
    if (!containerRef.current) return;
    // MapLibre v6 loads its worker from a separate file; serve it from /public.
    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyle(),
      bounds: FOCUS_BOUNDS,
      fitBoundsOptions: { padding: 30 },
      maxBounds: DISTRICT_MAX_BOUNDS,
      minZoom: 8,
      maxZoom: 19.5,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    map.touchZoomRotate.disableRotation();
    // Stronger sharpening when the aerial photo is shown close up.
    map.on("zoom", () => {
      const hi = baseRef.current === "sat" && map.getZoom() > SAT_HI_ZOOM;
      document.body.classList.toggle("sat-hi", hi);
      map.getCanvas().style.filter = satFilter(baseRef.current, map.getZoom());
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    mapRef.current = map;

    map.on("load", async () => {
      // Open on the Chechra area, also on tall screens.
      map.fitBounds(FOCUS_BOUNDS, { padding: 30, duration: 0 });
      try {
        const res = await fetch("/data/district.geojson");
        const gj = (await res.json()) as GeoJSON.FeatureCollection;
        setSrc(map, "district", gj);
      } catch {
        /* boundary is decorative */
      }
      // Highlighted place names.
      setSrc(map, "places", {
        type: "FeatureCollection",
        features: FOCUS_PLACES.map((p) => ({
          type: "Feature" as const,
          properties: { name: p.name, main: !!p.main, osmLabel: !!p.osmLabel },
          geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
        })),
      });
      setReady(true);
    });

    // --- selecting features ---
    const pick = (e: maplibregl.MapMouseEvent): number | null => {
      const r = 6;
      const box: [[number, number], [number, number]] = [
        [e.point.x - r, e.point.y - r],
        [e.point.x + r, e.point.y + r],
      ];
      const hit = (ids: string[]) => map.queryRenderedFeatures(box, { layers: ids });
      const pts = hit(["feat-point"]);
      if (pts.length) return Number(pts[0].properties?.id);
      const lines = hit(["feat-line"]);
      if (lines.length) return Number(lines[0].properties?.id);
      const polys = map.queryRenderedFeatures(e.point, { layers: ["feat-fill"] });
      if (polys.length) {
        // smallest plot wins when plots overlap
        const sorted = [...polys].sort((a, b) => {
          const fa = S.current.features.find((f) => f.id === Number(a.properties?.id));
          const fb = S.current.features.find((f) => f.id === Number(b.properties?.id));
          return (fa?.measure ?? 0) - (fb?.measure ?? 0);
        });
        return Number(sorted[0].properties?.id);
      }
      return null;
    };

    map.on("click", (e) => {
      const { mode: m, draft: d } = S.current;
      if (m === "point") {
        if (!canEdit) return;
        void createFeature({ type: "Point", coordinates: [e.lngLat.lng, e.lngLat.lat] });
        setMode("idle");
        return;
      }
      if (m === "line" || m === "polygon") {
        const p: Pos = [e.lngLat.lng, e.lngLat.lat];
        const last = d[d.length - 1];
        if (last) {
          const lp = map.project(last);
          if (Math.hypot(lp.x - e.point.x, lp.y - e.point.y) < 6) return; // dup from dblclick
        }
        setDraft([...d, p]);
        return;
      }
      if (map.queryRenderedFeatures(e.point, { layers: ["edit-vertex", "edit-mid"] }).length) return;
      const id = pick(e);
      setSelectedId(id);
      setEditing(false);
      setJustCreated(false);
    });

    map.on("dblclick", (e) => {
      const { mode: m } = S.current;
      if (m === "line" || m === "polygon") {
        e.preventDefault();
        finishRef.current();
      }
    });

    map.on("mousemove", (e) => {
      const { mode: m, draft: d } = S.current;
      if ((m === "line" || m === "polygon") && d.length) {
        cursorRef.current = [e.lngLat.lng, e.lngLat.lat];
        renderDraftRef.current();
      }
      if (m === "idle" && !dragRef.current) {
        const over =
          map.queryRenderedFeatures(e.point, {
            layers: ["feat-point", "feat-line", "feat-fill", "edit-vertex", "edit-mid"],
          }).length > 0;
        map.getCanvas().style.cursor = over ? "pointer" : "";
      }
    });

    // --- vertex editing ---
    const startDrag = (e: MapLayerMouseEvent | MapLayerTouchEvent) => {
      const f = e.features?.[0];
      const { selectedId: sid, features: fs } = S.current;
      const feat = fs.find((x) => x.id === sid);
      if (!f || !feat) return;
      e.preventDefault();
      const geom = structuredClone(feat.geometry) as Geometry;
      let idx = Number(f.properties?.idx);
      if (f.properties?.part === "mid") {
        const mid = (f.geometry as GeoJSON.Point).coordinates as Pos;
        if (geom.type === "Polygon") geom.coordinates[0].splice(idx + 1, 0, mid);
        else if (geom.type === "LineString") geom.coordinates.splice(idx + 1, 0, mid);
        idx += 1;
      }
      dragRef.current = { id: feat.id, idx, geom };
      map.getCanvas().style.cursor = "grabbing";
    };
    const moveDrag = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const p: Pos = [e.lngLat.lng, e.lngLat.lat];
      const g = d.geom;
      if (g.type === "Point") g.coordinates = p;
      else if (g.type === "LineString") g.coordinates[d.idx] = p;
      else {
        const ring = g.coordinates[0];
        ring[d.idx] = p;
        if (d.idx === 0) ring[ring.length - 1] = p;
      }
      const geometry = structuredClone(g) as Geometry;
      setFeatures((fs) =>
        fs.map((f) =>
          f.id === d.id ? { ...f, geometry, measure: measureGeometry(geometry) } : f,
        ),
      );
    };
    const endDrag = () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      map.getCanvas().style.cursor = "";
      const geometry = structuredClone(d.geom) as Geometry;
      updateFeatureRef.current(d.id, { geometry, measure: measureGeometry(geometry) }, true);
    };
    map.on("mousedown", "edit-vertex", startDrag);
    map.on("mousedown", "edit-mid", startDrag);
    map.on("touchstart", "edit-vertex", startDrag);
    map.on("touchstart", "edit-mid", startDrag);
    map.on("mousemove", moveDrag);
    map.on("touchmove", moveDrag);
    map.on("mouseup", endDrag);
    map.on("touchend", endDrag);

    map.on("dblclick", "edit-vertex", (e) => {
      e.preventDefault();
      const { selectedId: sid, features: fs } = S.current;
      const feat = fs.find((x) => x.id === sid);
      const idx = Number(e.features?.[0]?.properties?.idx);
      if (!feat) return;
      const geom = structuredClone(feat.geometry) as Geometry;
      if (geom.type === "Polygon") {
        const ring = geom.coordinates[0];
        if (ring.length - 1 <= 3) return;
        ring.splice(idx, 1);
        ring[ring.length - 1] = ring[0];
      } else if (geom.type === "LineString") {
        if (geom.coordinates.length <= 2) return;
        geom.coordinates.splice(idx, 1);
      } else return;
      updateFeatureRef.current(feat.id, { geometry: geom, measure: measureGeometry(geom) }, true);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stable indirections for handlers registered once.
  const finishRef = useRef(finishDraw);
  finishRef.current = finishDraw;
  const renderDraftRef = useRef(renderDraft);
  renderDraftRef.current = renderDraft;
  const updateFeatureRef = useRef(updateFeature);
  updateFeatureRef.current = updateFeature;

  // ---------- keep map sources in sync ----------
  const visible = useMemo(
    () => features.filter((f) => !hidden.has(f.layerId ?? 0)),
    [features, hidden],
  );

  const toGJ = useCallback((f: FeatureDTO): GeoJSON.Feature => {
    const area = f.kind === "polygon" ? shortArea(f.measure) : "";
    const label = [f.name, area].filter(Boolean).join("\n");
    return {
      type: "Feature",
      properties: { id: f.id, kind: f.kind, color: f.color, label },
      geometry: f.geometry as GeoJSON.Geometry,
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    setSrc(map, "feats", { type: "FeatureCollection", features: visible.map(toGJ) });
    const sel = visible.find((f) => f.id === selectedId);
    setSrc(map, "selected", {
      type: "FeatureCollection",
      features: sel ? [toGJ(sel)] : [],
    });

    // vertex handles
    if (sel && editing) {
      const fs: GeoJSON.Feature[] = [];
      const g = sel.geometry;
      const pts: Pos[] =
        g.type === "Point"
          ? [g.coordinates]
          : g.type === "LineString"
            ? g.coordinates
            : g.coordinates[0].slice(0, -1);
      pts.forEach((p, i) =>
        fs.push({
          type: "Feature",
          properties: { part: "vertex", idx: i, color: sel.color },
          geometry: { type: "Point", coordinates: p },
        }),
      );
      if (g.type !== "Point") {
        const n = pts.length;
        const segs = g.type === "Polygon" ? n : n - 1;
        for (let i = 0; i < segs; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % n];
          fs.push({
            type: "Feature",
            properties: { part: "mid", idx: i, color: sel.color },
            geometry: { type: "Point", coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] },
          });
        }
      }
      setSrc(map, "handles", { type: "FeatureCollection", features: fs });
    } else {
      setSrc(map, "handles", EMPTY);
    }
  }, [visible, selectedId, editing, ready, toGJ]);

  // base map
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    setBase(map, base);
    // Satellite photos around Chechra are sharp up to zoom 18 only. Stop at 18
    // so the last zoom step shows 1:1 pixels and never stretches the photo.
    const maxZ = base === "sat" ? 18 : 19.5;
    map.setMaxZoom(maxZ);
    if (map.getZoom() > maxZ) map.easeTo({ zoom: maxZ, duration: 300 });
    baseRef.current = base;
    document.body.classList.toggle("imagery", base === "sat");
    document.body.classList.toggle("sat-hi", base === "sat" && map.getZoom() > SAT_HI_ZOOM);
    document.body.classList.toggle("light", base === "street");
    map.getCanvas().style.filter = satFilter(base, map.getZoom());
  }, [base, ready]);

  // interaction mode side-effects
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const drawing = mode !== "idle";
    map.getCanvas().style.cursor = drawing ? "crosshair" : "";
    if (drawing || editing) map.doubleClickZoom.disable();
    else map.doubleClickZoom.enable();
  }, [mode, editing, ready]);

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.key === "Escape") {
        if (paletteOpenRef.current) return; // palette handles it
        const { mode: m, editing: ed, selectedId: sid } = S.current;
        if (m !== "idle") cancelDrawRef.current();
        else if (ed) setEditing(false);
        else if (sid !== null) select(null);
        else setLayersOpen(false);
        return;
      }
      if (typing) return;
      if (e.key === "/") {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === "Enter" && (S.current.mode === "line" || S.current.mode === "polygon")) {
        finishRef.current();
      } else if (
        (e.key === "Backspace" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z")) &&
        S.current.draft.length
      ) {
        e.preventDefault();
        setDraft((d) => d.slice(0, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);
  const paletteOpenRef = useRef(false);
  paletteOpenRef.current = paletteOpen;
  const cancelDrawRef = useRef(cancelDraw);
  cancelDrawRef.current = cancelDraw;

  // ---------- layer actions ----------
  const toggleLayer = (id: number) =>
    setHidden((h) => {
      const n = new Set(h);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const createLayer = async (name: string, color: string) => {
    try {
      const l = await api.createLayer({ name, color });
      setLayers((ls) => [...ls, l]);
    } catch {
      toast("Could not create layer.");
    }
  };

  const updateLayer = async (id: number, patch: Partial<{ name: string; color: string }>) => {
    setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    try {
      await api.updateLayer(id, patch);
      if (patch.color) {
        // recolour features in that layer so highlights stay consistent
        const ids = S.current.features.filter((f) => f.layerId === id).map((f) => f.id);
        ids.forEach((fid) => updateFeature(fid, { color: patch.color }));
      }
    } catch {
      toast("Could not update layer.");
    }
  };

  const deleteLayer = async (id: number) => {
    try {
      await api.deleteLayer(id);
      setLayers((ls) => ls.filter((l) => l.id !== id));
      setFeatures((fs) => fs.map((f) => (f.layerId === id ? { ...f, layerId: null } : f)));
    } catch {
      toast("Could not delete layer.");
    }
  };

  // ---------- export / import ----------
  const exportGeoJSON = () => {
    const names = new Map(layers.map((l) => [l.id, l.name]));
    const gj = {
      type: "FeatureCollection",
      features: features.map((f) => ({
        type: "Feature",
        properties: {
          name: f.name,
          notes: f.notes,
          color: f.color,
          plotNo: f.plotNo,
          khatianNo: f.khatianNo,
          mouza: f.mouza,
          owner: f.owner,
          layer: f.layerId ? names.get(f.layerId) : null,
          measure: f.measure,
        },
        geometry: f.geometry,
      })),
    };
    const blob = new Blob([JSON.stringify(gj, null, 2)], { type: "application/geo+json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `dakshin-dinajpur-lands-${new Date().toISOString().slice(0, 10)}.geojson`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast(`Exported ${features.length} items.`);
  };

  const importFile = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text());
      const fc =
        raw.type === "FeatureCollection"
          ? raw
          : raw.type === "Feature"
            ? { features: [raw] }
            : { features: [{ geometry: raw, properties: {} }] };
      const rows = await api.importGeoJSON(fc);
      setFeatures((fs) => [...fs, ...rows]);
      toast(`Imported ${rows.length} items into “Unsorted”.`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Import failed.");
    }
  };

  // ---------- search actions ----------
  const dropPin = useCallback((name: string, lon: number, lat: number) => {
    const map = mapRef.current;
    if (!map) return;
    pinMarker.current?.remove();
    pinMarker.current = new maplibregl.Marker({ color: "#58a6ff" })
      .setLngLat([lon, lat])
      .addTo(map);
    setSearchPin({ name, lon, lat });
    map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 15), duration: 900 });
  }, []);

  const clearPin = useCallback(() => {
    pinMarker.current?.remove();
    pinMarker.current = null;
    setSearchPin(null);
  }, []);

  const saveSearchPin = async () => {
    if (!searchPin) return;
    const layer = layerFor("point");
    try {
      const row = await api.createFeature({
        geometry: { type: "Point", coordinates: [searchPin.lon, searchPin.lat] },
        name: searchPin.name,
        layerId: layer?.id ?? null,
        color: layer?.color ?? "#58a6ff",
      });
      setFeatures((fs) => [...fs, row]);
      clearPin();
      select(row.id);
    } catch {
      toast("Could not save.");
    }
  };

  const locate = useCallback(() => {
    const map = mapRef.current;
    if (!navigator.geolocation || !map) return toast("Location is not available on this device.");
    toast("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const c: Pos = [pos.coords.longitude, pos.coords.latitude];
        if (!userMarker.current) {
          const el = document.createElement("div");
          el.className = "user-dot";
          userMarker.current = new maplibregl.Marker({ element: el });
        }
        userMarker.current.setLngLat(c).addTo(map);
        map.flyTo({ center: c, zoom: 17, duration: 1000 });
        setToastMsg(null);
      },
      () => toast("Couldn't get your location. Check browser permission."),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }, [toast]);

  const fitDistrict = useCallback(() => {
    mapRef.current?.fitBounds(FOCUS_BOUNDS, { padding: 30, duration: 900 });
  }, []);

  const fitWholeDistrict = useCallback(() => {
    mapRef.current?.fitBounds(DISTRICT_BOUNDS, { padding: 30, duration: 900 });
  }, []);

  const commands = useMemo<Command[]>(
    () => [
      ...(canEdit
        ? ([   
            { id: "plot", title: "Mark a land plot", hint: "draw polygon boundary", run: () => startMode("polygon") },
            { id: "pin", title: "Drop a marker", hint: "pin place point", run: () => startMode("point") },
            { id: "line", title: "Draw a line", hint: "road path canal boundary", run: () => startMode("line") },
          ] as Command[])
        : []),
      { id: "sat", title: "Satellite imagery", hint: "aerial photo", run: () => setBaseState("sat") },
      { id: "dark", title: "Dark map", hint: "night style", run: () => setBaseState("dark") },
      { id: "street", title: "Street map", hint: "light map", run: () => setBaseState("street") },
      { id: "all", title: "Show all layers", hint: "reveal everything", run: () => setHidden(new Set()) },
      { id: "me", title: "My location", hint: "gps where am i", run: locate },
      { id: "district", title: "Dakshin Dinajpur", hint: "show the whole district", run: fitWholeDistrict },
      { id: "chechra-area", title: "Chechra area", hint: "show the Chechra area", run: fitDistrict },
      {
        id: "chechra",
        title: "Chechra village",
        hint: "zoom in to mark land",
        run: () =>
          mapRef.current?.flyTo({ center: [88.600785, 25.325992], zoom: 15, duration: 900 }),
      },
      { id: "export", title: "Export GeoJSON", hint: "download backup", run: exportGeoJSON },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startMode, locate, fitDistrict, fitWholeDistrict, features, layers, canEdit],
  );

  const selected = features.find((f) => f.id === selectedId) ?? null;
  const toggleImagery = () => {
    if (base === "sat") setBaseState(prevBase === "sat" ? "dark" : prevBase);
    else {
      setPrevBase(base);
      setBaseState("sat");
    }
  };
  const chooseBase = (b: Base) => {
    if (b !== "sat") setPrevBase(b);
    setBaseState(b);
  };

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* go to login anyway */
    }
    window.location.href = "/login";
  };

  const visibleCount = layers.filter((l) => !hidden.has(l.id)).length;
  const hasPanel = !!selected;

  return (
    <div id="app" className={hasPanel ? "has-panel" : ""}>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id="sat-sharpen" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="0.8" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="arithmetic" k1="0" k2="1.9" k3="-0.9" k4="0" />
        </filter>
        {/* Close-up: sharpen edges, then add local contrast so field lines stay clear. */}
        <filter id="sat-sharpen-hi" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="0.8" result="b1" />
          <feComposite in="SourceGraphic" in2="b1" operator="arithmetic" k1="0" k2="2.4" k3="-1.4" k4="0" result="s1" />
          <feGaussianBlur in="s1" stdDeviation="2" result="b2" />
          <feComposite in="s1" in2="b2" operator="arithmetic" k1="0" k2="1.55" k3="-0.55" k4="0" />
        </filter>
      </svg>
      <div id="map" ref={containerRef} aria-label="Dakshin Dinajpur land map" />

      <header id="bar">
        <div id="brand">
          <span className="logo" aria-hidden="true" />
          <span>
            Dakshin Dinajpur<span className="dim"> · Land Map</span>
          </span>
        </div>
        <button id="open-search" type="button" onClick={() => setPaletteOpen(true)} aria-label="Search">
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
            <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <path d="M10.5 10.5 L14.2 14.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
          </svg>
          <span className="ph">Search plots, owners, villages…</span>
          <kbd>{isMac ? "⌘ K" : "Ctrl K"}</kbd>
        </button>
        <button
          id="imagery-btn"
          type="button"
          aria-pressed={base === "sat"}
          aria-label="Toggle aerial imagery"
          title={base === "sat" ? "Aerial imagery on" : "Aerial imagery off"}
          onClick={toggleImagery}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <rect x="1.6" y="2.6" width="12.8" height="10.8" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M1.6 10.6 L5.4 7.2 L8.6 10 L11 8.2 L14.4 11.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <circle cx="10.6" cy="5.6" r="1.3" fill="currentColor" />
          </svg>
        </button>
        <button
          id="layers-btn"
          type="button"
          aria-expanded={layersOpen}
          aria-controls="layers"
          onClick={() => setLayersOpen((o) => !o)}
        >
          <span className="dots" aria-hidden="true">
            {layers.slice(0, 3).map((l) => (
              <i key={l.id} style={{ background: l.color, opacity: hidden.has(l.id) ? 0.25 : 1 }} />
            ))}
          </span>
          <span className="n">
            {visibleCount}/{layers.length}
          </span>
          <span className="lbl">Layers</span>
        </button>
        <button id="account-btn" type="button" onClick={logout} title={`Signed in as ${username}`}>
          <span className={`role ${canEdit ? "admin" : "view"}`}>{canEdit ? "Admin" : "View only"}</span>
          <span className="who">{username}</span>
          <span className="out">Log out</span>
        </button>
      </header>

      {layersOpen && (
        <LayersDock
          layers={layers}
          features={features}
          hidden={hidden}
          base={base}
          onBase={chooseBase}
          canEdit={canEdit}
          onToggle={toggleLayer}
          onAll={() => setHidden(new Set())}
          onNone={() => setHidden(new Set([0, ...layers.map((l) => l.id)]))}
          onClose={() => setLayersOpen(false)}
          onCreate={createLayer}
          onUpdate={updateLayer}
          onDelete={deleteLayer}
          onExport={exportGeoJSON}
          onImport={importFile}
        />
      )}

      {/* tools */}
      <div id="tools" role="toolbar" aria-label="Map tools">
        <button className={mode === "idle" ? "on" : ""} onClick={() => startMode("idle")} title="Select & browse">
          <svg viewBox="0 0 16 16" width="16" height="16"><path d="M3 2 L3 12.5 L6 10 L8 14 L9.8 13.2 L7.9 9.2 L11.8 9 Z" fill="currentColor" /></svg>
          <span>Select</span>
        </button>
        {canEdit && (
        <>
        <button className={mode === "polygon" ? "on" : ""} onClick={() => startMode("polygon")} title="Mark a land plot">
          <svg viewBox="0 0 16 16" width="16" height="16"><path d="M2.5 5 L8 2 L13.5 6 L12 13 L4 13.5 Z" fill="currentColor" fillOpacity=".25" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
          <span>Plot</span>
        </button>
        <button className={mode === "point" ? "on" : ""} onClick={() => startMode("point")} title="Drop a marker">
          <svg viewBox="0 0 16 16" width="16" height="16"><path d="M8 14.5 C8 14.5 3 9.5 3 6.3 A5 5 0 0 1 13 6.3 C13 9.5 8 14.5 8 14.5Z" fill="currentColor" fillOpacity=".25" stroke="currentColor" strokeWidth="1.5" /><circle cx="8" cy="6.3" r="1.7" fill="currentColor" /></svg>
          <span>Marker</span>
        </button>
        <button className={mode === "line" ? "on" : ""} onClick={() => startMode("line")} title="Draw a line">
          <svg viewBox="0 0 16 16" width="16" height="16"><path d="M2 12 L6 6 L10 10 L14 3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span>Line</span>
        </button>
        <i className="sep" />
        </>
        )}
        <button onClick={locate} title="My location">
          <svg viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8 1.5 V4 M8 12 V14.5 M1.5 8 H4 M12 8 H14.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          <span>Me</span>
        </button>
      </div>

      {mode !== "idle" && (
        <div id="hud">
          <div className="msg">
            {mode === "point" && "Tap the map to drop a marker"}
            {mode === "line" && (draft.length ? `${draft.length} points` : "Tap to start the line")}
            {mode === "polygon" &&
              (draft.length ? `${draft.length} corners` : "Tap each corner of your plot")}
            {draftInfo && <b>{draftInfo}</b>}
          </div>
          {mode !== "point" && (
            <div className="acts">
              <button className="btn sm" disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))}>
                Undo
              </button>
              <button className="btn primary sm" disabled={draft.length < needed} onClick={finishDraw}>
                Finish
              </button>
              <button className="btn sm" onClick={cancelDraw}>
                Cancel
              </button>
            </div>
          )}
          {mode === "point" && (
            <div className="acts">
              <button className="btn sm" onClick={cancelDraw}>
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {searchPin && (
        <div id="pin-card">
          <div>
            <b>{searchPin.name}</b>
            <span>
              {searchPin.lat.toFixed(5)}, {searchPin.lon.toFixed(5)}
            </span>
          </div>
          {canEdit && (
            <button className="btn primary sm" onClick={saveSearchPin}>
              Save marker
            </button>
          )}
          <button className="icon-btn" aria-label="Dismiss" onClick={clearPin}>
            &times;
          </button>
        </div>
      )}

      {selected && (
        <Panel
          feature={selected}
          layers={layers}
          saving={saving}
          editing={editing}
          autoFocus={justCreated}
          readOnly={!canEdit}
          onChange={(p) => {
            // changing layer also adopts that layer's colour
            if ("layerId" in p && p.layerId) {
              const l = layers.find((x) => x.id === p.layerId);
              if (l) p = { ...p, color: l.color };
            }
            updateFeature(selected.id, p);
          }}
          onToggleEdit={() => setEditing((e) => !e)}
          onZoom={() => fit(selected.geometry)}
          onDelete={() => deleteFeature(selected.id)}
          onClose={() => select(null)}
        />
      )}

      <Palette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        features={features}
        layers={layers}
        towns={TOWNS}
        commands={commands}
        onPickFeature={(id) => {
          const f = S.current.features.find((x) => x.id === id);
          if (!f) return;
          if (S.current.hidden.has(f.layerId ?? 0)) {
            setHidden((h) => {
              const n = new Set(h);
              n.delete(f.layerId ?? 0);
              return n;
            });
          }
          select(id);
          fit(f.geometry);
        }}
        onPickTown={(t) => dropPin(t.name, t.lon, t.lat)}
        onPickGeo={(g: GeoResult) => dropPin(g.name, g.lon, g.lat)}
      />

      <div id="attrib">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          © OpenStreetMap
        </a>
        {base === "dark" && <span> · © CARTO</span>}
        {base === "sat" && <span> · Imagery © Esri, Maxar, Earthstar Geographics</span>}
      </div>

      {toastMsg && <div id="toast">{toastMsg}</div>}
      {(!loaded || !ready) && <div id="boot">loading district…</div>}
    </div>
  );
}
