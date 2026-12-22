"use client";

import { useRef, useState } from "react";
import { shortArea } from "@/lib/geo";
import { PALETTE, type FeatureDTO, type LayerDTO } from "@/lib/types";
import type { Base } from "@/lib/map-style";

type Props = {
  layers: LayerDTO[];
  features: FeatureDTO[];
  hidden: Set<number>;
  base: Base;
  /** View-only account: hide layer editing, adding and import. */
  canEdit: boolean;
  onBase: (b: Base) => void;
  onToggle: (id: number) => void;
  onAll: () => void;
  onNone: () => void;
  onClose: () => void;
  onCreate: (name: string, color: string) => void;
  onUpdate: (id: number, patch: Partial<{ name: string; color: string }>) => void;
  onDelete: (id: number) => void;
  onExport: () => void;
  onImport: (file: File) => void;
};

export default function LayersDock(p: Props) {
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(PALETTE[4]);
  const [confirmDel, setConfirmDel] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const stats = (id: number) => {
    const fs = p.features.filter((f) => (f.layerId ?? 0) === id);
    const area = fs.filter((f) => f.kind === "polygon").reduce((a, f) => a + f.measure, 0);
    return { n: fs.length, area };
  };
  const unsorted = stats(0);

  const submit = () => {
    if (!newName.trim()) return;
    p.onCreate(newName.trim(), newColor);
    setNewName("");
    setAdding(false);
  };

  return (
    <div id="dock">
      <nav id="layers" aria-label="Map layers">
        <div className="layers-head">
          <span className="t">Layers</span>
          <button type="button" onClick={p.onAll}>
            All
          </button>
          <button type="button" onClick={p.onNone}>
            None
          </button>
          <button type="button" className="layers-close" aria-label="Close layers" onClick={p.onClose}>
            &times;
          </button>
        </div>

        <div className="base-switch" role="group" aria-label="Base map">
          {(
            [
              ["dark", "Dark"],
              ["street", "Street"],
              ["sat", "Satellite"],
            ] as const
          ).map(([b, label]) => (
            <button
              key={b}
              className={p.base === b ? "on" : ""}
              aria-pressed={p.base === b}
              onClick={() => p.onBase(b)}
            >
              {label}
            </button>
          ))}
        </div>

        <div id="layer-chips">
          {p.layers.map((l) => {
            const s = stats(l.id);
            const off = p.hidden.has(l.id);
            return (
              <div key={l.id} className="layer-row">
                <div className="layer-line">
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={!off}
                    style={{ color: off ? undefined : l.color }}
                    onClick={() => p.onToggle(l.id)}
                  >
                    <span className="dot" style={{ background: l.color }} />
                    <span className="nm">{l.name}</span>
                  </button>
                  <span className="cnt">
                    {s.n}
                    {s.area > 0 ? ` · ${shortArea(s.area)}` : ""}
                  </span>
                  {p.canEdit && (
                    <button
                      className="icon-btn sm"
                      aria-label={`Edit layer ${l.name}`}
                      onClick={() => {
                        setEditing(editing === l.id ? null : l.id);
                        setConfirmDel(false);
                      }}
                    >
                      ⋯
                    </button>
                  )}
                </div>
                {p.canEdit && editing === l.id && (
                  <div className="layer-edit">
                    <input
                      defaultValue={l.name}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== l.name) p.onUpdate(l.id, { name: v });
                      }}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                    />
                    <div className="swatches">
                      {PALETTE.map((c) => (
                        <button
                          key={c}
                          className={`sw ${l.color.toLowerCase() === c ? "on" : ""}`}
                          style={{ background: c }}
                          aria-label={c}
                          onClick={() => p.onUpdate(l.id, { color: c })}
                        />
                      ))}
                    </div>
                    {confirmDel ? (
                      <button
                        className="btn danger solid sm"
                        onClick={() => {
                          p.onDelete(l.id);
                          setEditing(null);
                        }}
                      >
                        Delete layer (items are kept unsorted)
                      </button>
                    ) : (
                      <button className="btn danger sm" onClick={() => setConfirmDel(true)}>
                        Delete layer
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {unsorted.n > 0 && (
            <div className="layer-row">
              <div className="layer-line">
                <button
                  type="button"
                  className="chip"
                  aria-pressed={!p.hidden.has(0)}
                  style={{ color: p.hidden.has(0) ? undefined : "#98a1ae" }}
                  onClick={() => p.onToggle(0)}
                >
                  <span className="dot" style={{ background: "#98a1ae" }} />
                  <span className="nm">Unsorted</span>
                </button>
                <span className="cnt">{unsorted.n}</span>
              </div>
            </div>
          )}
        </div>

        {p.canEdit && (adding ? (
          <div className="layer-new">
            <input
              autoFocus
              value={newName}
              placeholder="Layer name (e.g. Leased plots)"
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
                if (e.key === "Escape") setAdding(false);
              }}
            />
            <div className="swatches">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  className={`sw ${newColor === c ? "on" : ""}`}
                  style={{ background: c }}
                  aria-label={c}
                  onClick={() => setNewColor(c)}
                />
              ))}
            </div>
            <div className="row-btns">
              <button className="btn primary sm" onClick={submit}>
                Add layer
              </button>
              <button className="btn sm" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button className="add-layer" onClick={() => setAdding(true)}>
            + New layer
          </button>
        ))}

        <div className="layers-foot">
          <button className="btn sm" onClick={p.onExport}>
            Export GeoJSON
          </button>
          {p.canEdit && (
            <>
              <button className="btn sm" onClick={() => fileRef.current?.click()}>
                Import
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".geojson,.json,application/geo+json,application/json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) p.onImport(file);
                  e.target.value = "";
                }}
              />
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
