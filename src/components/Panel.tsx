"use client";

import { useEffect, useRef, useState } from "react";
import { areaBreakdown, centroid, formatLength, perimeter } from "@/lib/geo";
import { PALETTE, type FeatureDTO, type LayerDTO } from "@/lib/types";

type Props = {
  feature: FeatureDTO;
  layers: LayerDTO[];
  saving: "idle" | "saving" | "saved" | "error";
  editing: boolean;
  autoFocus: boolean;
  /** View-only account: show the data, but no edit controls. */
  readOnly: boolean;
  onChange: (patch: Partial<FeatureDTO>) => void;
  onToggleEdit: () => void;
  onZoom: () => void;
  onDelete: () => void;
  onClose: () => void;
};

const KIND_LABEL = { point: "Marker", line: "Line / path", polygon: "Land plot" } as const;

export default function Panel({
  feature: f,
  layers,
  saving,
  editing,
  autoFocus,
  readOnly,
  onChange,
  onToggleEdit,
  onZoom,
  onDelete,
  onClose,
}: Props) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setConfirmDel(false);
    if (autoFocus) {
      nameRef.current?.focus();
      nameRef.current?.select();
    }
  }, [f.id, autoFocus]);

  const [lon, lat] = centroid(f.geometry);
  const coordText = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  const ring = f.geometry.type === "Polygon" ? f.geometry.coordinates[0] : null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(coordText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore */
    }
  };

  return (
    <section id="panel" aria-live="polite">
      <header className="panel-head">
        <span className="kind" style={{ ["--c" as string]: f.color }}>
          <i className="swatch" />
          {KIND_LABEL[f.kind]}
        </span>
        {!readOnly && (
          <span className={`save-state ${saving}`}>
            {saving === "saving" && "Saving…"}
            {saving === "saved" && "Saved ✓"}
            {saving === "error" && "Save failed"}
          </span>
        )}
        <button className="icon-btn" onClick={onClose} aria-label="Close panel">
          &times;
        </button>
      </header>

      <div className="panel-body">
        <label className="field">
          <span>Name</span>
          <input
            ref={nameRef}
            value={f.name}
            placeholder={f.kind === "polygon" ? "e.g. North paddy field" : "Give it a name"}
            readOnly={readOnly}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </label>

        <div className="row2">
          <label className="field">
            <span>Layer</span>
            <select
              value={f.layerId ?? ""}
              disabled={readOnly}
              onChange={(e) => {
                const id = e.target.value === "" ? null : Number(e.target.value);
                onChange({ layerId: id });
              }}
            >
              <option value="">— none —</option>
              {layers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          {!readOnly && (
          <div className="field">
            <span>Highlight colour</span>
            <div className="swatches">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  className={`sw ${f.color.toLowerCase() === c ? "on" : ""}`}
                  style={{ background: c }}
                  aria-label={`Colour ${c}`}
                  onClick={() => onChange({ color: c })}
                />
              ))}
              <label className="sw custom" title="Custom colour">
                <input
                  type="color"
                  value={f.color}
                  onChange={(e) => onChange({ color: e.target.value })}
                />
              </label>
            </div>
          </div>
          )}
        </div>

        {f.kind === "polygon" && (
          <>
            <div className="measure">
              <div className="big">
                {areaBreakdown(f.measure)[0].value} <small>bigha</small>
              </div>
              <div className="grid">
                {areaBreakdown(f.measure)
                  .slice(1)
                  .map((r) => (
                    <div key={r.label}>
                      <b>{r.value}</b>
                      <span>{r.label}</span>
                    </div>
                  ))}
                <div>
                  <b>{ring ? formatLength(perimeter(ring.slice(0, -1))) : "—"}</b>
                  <span>Perimeter</span>
                </div>
              </div>
            </div>

            <div className="sect">Land record</div>
            <div className="row2">
              <label className="field">
                <span>Plot / Dag no.</span>
                <input
                  value={f.plotNo}
                  readOnly={readOnly}
                  onChange={(e) => onChange({ plotNo: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Khatian no.</span>
                <input
                  value={f.khatianNo}
                  readOnly={readOnly}
                  onChange={(e) => onChange({ khatianNo: e.target.value })}
                />
              </label>
            </div>
            <div className="row2">
              <label className="field">
                <span>Mouza</span>
                <input
                  value={f.mouza}
                  readOnly={readOnly}
                  onChange={(e) => onChange({ mouza: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Owner</span>
                <input
                  value={f.owner}
                  readOnly={readOnly}
                  onChange={(e) => onChange({ owner: e.target.value })}
                />
              </label>
            </div>
          </>
        )}

        {f.kind === "line" && (
          <div className="measure">
            <div className="big">{formatLength(f.measure)}</div>
            <div className="sub">Total length</div>
          </div>
        )}

        <label className="field">
          <span>Notes</span>
          <textarea
            rows={4}
            value={f.notes}
            placeholder="Crop, boundaries, disputes, who to call…"
            readOnly={readOnly}
            onChange={(e) => onChange({ notes: e.target.value })}
          />
        </label>

        <div className="coords">
          <button onClick={copy} title="Copy coordinates">
            <code>{coordText}</code>
            <span>{copied ? "copied" : "copy"}</span>
          </button>
          <a
            href={`https://www.google.com/maps?q=${lat},${lon}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in Google Maps ↗
          </a>
        </div>
      </div>

      <footer className="panel-foot">
        <button className="btn" onClick={onZoom}>
          Zoom to
        </button>
        {!readOnly && (
          <button className={`btn ${editing ? "primary" : ""}`} onClick={onToggleEdit}>
            {editing ? "Done editing" : f.kind === "point" ? "Move pin" : "Edit shape"}
          </button>
        )}
        {!readOnly &&
          (confirmDel ? (
            <button className="btn danger solid" onClick={onDelete}>
              Confirm delete
            </button>
          ) : (
            <button className="btn danger" onClick={() => setConfirmDel(true)}>
              Delete
            </button>
          ))}
      </footer>
      {!readOnly && editing && (
        <p className="hint-line">
          Drag white dots to reshape. Drag the faint dots between them to add a corner.
          Double-click a corner to remove it.
        </p>
      )}
    </section>
  );
}
