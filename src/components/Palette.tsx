"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, type GeoResult } from "@/lib/api";
import { shortArea, formatLength } from "@/lib/geo";
import type { FeatureDTO, LayerDTO } from "@/lib/types";

export type Town = { name: string; lon: number; lat: number };
export type Command = { id: string; title: string; hint: string; run: () => void };

type Item = {
  key: string;
  group: string;
  title: string;
  sub?: string;
  color?: string;
  glyph?: string;
  run: () => void;
};

type Props = {
  open: boolean;
  onClose: () => void;
  features: FeatureDTO[];
  layers: LayerDTO[];
  towns: Town[];
  commands: Command[];
  onPickFeature: (id: number) => void;
  onPickTown: (t: Town) => void;
  onPickGeo: (g: GeoResult) => void;
};

const GLYPH = { point: "●", line: "〰", polygon: "▱" } as const;

export default function Palette({
  open,
  onClose,
  features,
  layers,
  towns,
  commands,
  onPickFeature,
  onPickTown,
  onPickGeo,
}: Props) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [geo, setGeo] = useState<GeoResult[]>([]);
  const [geoBusy, setGeoBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
      setGeo([]);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  // Debounced online place search (OpenStreetMap), bounded to the district.
  useEffect(() => {
    const term = q.trim();
    if (!open || term.length < 3) {
      setGeo([]);
      setGeoBusy(false);
      return;
    }
    setGeoBusy(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api
        .geocode(term, ctrl.signal)
        .then((r) => {
          setGeo(r);
          setGeoBusy(false);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setGeoBusy(false);
        });
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  const layerName = useMemo(() => new Map(layers.map((l) => [l.id, l.name])), [layers]);

  const items = useMemo<Item[]>(() => {
    const term = q.trim().toLowerCase();
    const tokens = term.split(/\s+/).filter(Boolean);
    const match = (s: string) => tokens.every((t) => s.toLowerCase().includes(t));

    const out: Item[] = [];

    const featItems = features
      .filter((f) => {
        if (!tokens.length) return true;
        const hay = [
          f.name,
          f.notes,
          f.plotNo,
          f.khatianNo,
          f.mouza,
          f.owner,
          f.layerId ? layerName.get(f.layerId) ?? "" : "",
        ].join(" ");
        return match(hay);
      })
      .slice(0, tokens.length ? 30 : 60)
      .map<Item>((f) => ({
        key: `f${f.id}`,
        group: tokens.length ? "Your places" : "Saved",
        title: f.name || (f.kind === "polygon" ? "Untitled plot" : "Untitled"),
        sub: [
          f.kind === "polygon" ? shortArea(f.measure) : f.kind === "line" ? formatLength(f.measure) : "",
          f.plotNo && `Dag ${f.plotNo}`,
          f.mouza,
          f.layerId ? layerName.get(f.layerId) : "",
        ]
          .filter(Boolean)
          .join(" · "),
        color: f.color,
        glyph: GLYPH[f.kind],
        run: () => onPickFeature(f.id),
      }));
    out.push(...featItems);

    const cmds = commands
      .filter((c) => !tokens.length || match(`${c.title} ${c.hint}`))
      .map<Item>((c) => ({
        key: `c${c.id}`,
        group: "Actions",
        title: c.title,
        sub: c.hint,
        glyph: "›",
        run: c.run,
      }));

    const townItems = towns
      .filter((t) => !tokens.length || match(t.name))
      .map<Item>((t) => ({
        key: `t${t.name}:${t.lon}:${t.lat}`,
        group: "Towns",
        title: t.name,
        sub: "Dakshin Dinajpur",
        glyph: "◎",
        run: () => onPickTown(t),
      }));

    if (tokens.length) {
      out.push(...townItems, ...cmds);
      out.push(
        ...geo.map<Item>((g, i) => ({
          key: `g${i}`,
          group: "Map places (OpenStreetMap)",
          title: g.name,
          sub: g.detail.split(",").slice(1, 4).join(",").trim(),
          glyph: "⌖",
          run: () => onPickGeo(g),
        })),
      );
    } else {
      out.push(...cmds, ...townItems);
    }
    return out;
  }, [q, features, commands, towns, geo, layerName, onPickFeature, onPickTown, onPickGeo]);

  useEffect(() => setSel(0), [q]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({
      block: "nearest",
    });
  }, [sel]);

  if (!open) return null;

  const choose = (it?: Item) => {
    if (!it) return;
    onClose();
    it.run();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(items[sel]);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  let lastGroup = "";
  return (
    <div id="palette" role="dialog" aria-modal="true" aria-label="Search" onMouseDown={onClose}>
      <div id="palette-box" onMouseDown={(e) => e.stopPropagation()}>
        <div id="palette-input-row">
          <span id="palette-glyph" aria-hidden="true">
            ›
          </span>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="plot · owner · mouza · Chechra · satellite …"
            aria-label="Search"
          />
          {geoBusy && <span id="palette-timing">searching…</span>}
          <button id="palette-close" onClick={onClose} aria-label="Close search">
            &times;
          </button>
        </div>
        <div id="palette-results" role="listbox" ref={listRef}>
          {items.length === 0 && (
            <div className="palette-empty">
              {geoBusy ? "Looking up places…" : "Nothing found. Try a village, plot number or owner."}
            </div>
          )}
          {items.map((it, i) => {
            const head = it.group !== lastGroup;
            lastGroup = it.group;
            return (
              <div key={it.key}>
                {head && <div className="palette-group">{it.group}</div>}
                <button
                  role="option"
                  aria-selected={i === sel}
                  data-i={i}
                  className={`palette-item ${i === sel ? "sel" : ""}`}
                  onMouseMove={() => setSel(i)}
                  onClick={() => choose(it)}
                >
                  <span className="g" style={it.color ? { color: it.color } : undefined}>
                    {it.glyph}
                  </span>
                  <span className="t">{it.title}</span>
                  {it.sub && <span className="s">{it.sub}</span>}
                </button>
              </div>
            );
          })}
        </div>
        <footer id="palette-foot">
          <span className="hint">
            <kbd>↑↓</kbd> move
          </span>
          <span className="hint">
            <kbd>↵</kbd> open
          </span>
          <span className="hint">
            <kbd>esc</kbd> close
          </span>
          <span id="palette-count">{features.length} saved</span>
        </footer>
      </div>
    </div>
  );
}
