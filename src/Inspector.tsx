import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Crop, CropAssignment, GardenElement } from "./types";
import { PX_PER_M } from "./storage";
import { cropLabel, fitCropCounts, cropAreaForCounts } from "./cropIcons";
import { CropGlyph } from "./CropIconPicker";
import { objectDef } from "./gardenObjects";
import { ConfirmModal } from "./ConfirmModal";
import { distinctNames } from "./elementNames";
import "./Inspector.css";

interface Props {
  locked?: boolean;
  overviewOpen?: boolean;
  selectedIds?: string[];
  onGoToCropList?: () => void;
  element: GardenElement | null;
  
  elements: GardenElement[];
  catalog: Crop[];
  
  crop: CropAssignment | null;
  
  cropInfo: Crop | null;
  onUpdate: (patch: Partial<GardenElement>) => void;
  onRemove: () => void;
  onSelectElement: (id: string) => void;
  onSelectCrop: (instanceId: string) => void;
  onBack?: () => void;
  onToggleSelectElement?: (id: string) => void;
  onAddCrop?: (cropId: string) => void;
  onUpdateCrop: (
    iId: string,
    patch: Partial<CropAssignment>
  ) => void;
  onRemoveCrop: (iId: string) => void;
  onDuplicateCrop: (iId: string) => void;
  onDeselectCrop: () => void;
  
  activeCropId: string | null;
  onSelectActiveCrop: (cropId: string) => void;
}

function elementBox(e: GardenElement): { x: number; y: number; w: number; h: number } {
  if (e.object === "gaas" && e.gaas) {
    const t = (e.widthM || 0.1) * PX_PER_M;
    const x1 = Math.min(e.gaas.a.x, e.gaas.b.x) - t;
    const y1 = Math.min(e.gaas.a.y, e.gaas.b.y) - t;
    return {
      x: x1,
      y: y1,
      w: Math.abs(e.gaas.b.x - e.gaas.a.x) + t * 2,
      h: Math.abs(e.gaas.b.y - e.gaas.a.y) + t * 2,
    };
  }
  return { x: e.x, y: e.y, w: e.widthM * PX_PER_M, h: e.heightM * PX_PER_M };
}

function elementInVeld(e: GardenElement, v: GardenElement): boolean {
  if (e.id === v.id) return false;
  const m = 4;
  const a = elementBox(e);
  const b = elementBox(v);
  return (
    a.x < b.x + b.w + m &&
    a.x + a.w > b.x - m &&
    a.y < b.y + b.h + m &&
    a.y + a.h > b.y - m
  );
}

export function inspectorElementInVeld(e: GardenElement, v: GardenElement): boolean {
  return elementInVeld(e, v)
}

function elementKindName(el: GardenElement): string {
  if (el.type === "bed") return "Bed";
  if (el.type === "path") return "Pad";
  if (el.type === "veld") return "Veld";
  if (el.object === "gaas") return "Gaas";
  return objectDef(el.object)?.name ?? "Voorwerp";
}

function elementIconClass(el: GardenElement): string {
  if (el.type === "bed") return "fa-solid fa-table-cells-large";
  if (el.type === "path") return "fa-solid fa-road";
  if (el.type === "veld") return "fa-solid fa-border-all";
  if (el.object === "gaas") return "fa-solid fa-table-cells";
  return objectDef(el.object)?.icon ?? "fa-solid fa-cube";
}

/** Afmeting zoals op het canvas, bv. "1.2 × 2.4 m". */
function elementSize(el: GardenElement): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  if (el.object === "gaas" && el.gaas) {
    const { a, b } = el.gaas;
    return `${r(Math.hypot(b.x - a.x, b.y - a.y) / PX_PER_M)} m lang`;
  }
  if (el.shape === "circle") return `Ø ${r(el.widthM)} m`;
  return `${r(el.widthM)} × ${r(el.heightM)} m`;
}

const GROUPS: { title: string; has: (el: GardenElement) => boolean }[] = [
  { title: "Velden", has: (el) => el.type === "veld" },
  { title: "Bedden", has: (el) => el.type === "bed" },
  { title: "Paden", has: (el) => el.type === "path" },
  { title: "Voorwerpen", has: (el) => el.type === "object" },
];

function ElementList({
  elements,
  catalog,
  onSelect,
}: {
  elements: GardenElement[];
  catalog: Crop[];
  onSelect: (id: string) => void;
}) {
  const names = useMemo(() => distinctNames(elements, catalog), [elements, catalog]);
  if (elements.length === 0) {
    return <p className="insp-hint">Nog geen elementen. Teken een bed of pad met de knoppen onderaan.</p>;
  }
  return (
    <>
      {GROUPS.map(({ title, has }) => {
        const items = elements.filter(has);
        if (items.length === 0) return null;
        return (
          <section key={title} className="insp-group">
            <h4>
              <span>{title}</span>
              <span className="insp-list-count">{items.length}</span>
            </h4>
            <div className="insp-rows">
              {items.map((el) => {
                const crop = catalog.find((c) => c.id === el.crops[0]?.cropId);
                return (
                  <button
                    key={el.id}
                    type="button"
                    className="insp-row"
                    onClick={() => onSelect(el.id)}
                  >
                    <span
                      className="insp-avatar"
                      style={{ "--insp-color": el.color } as React.CSSProperties}
                      aria-hidden="true"
                    >
                      {crop ? (
                        <CropGlyph iconKey={crop.icon} cropName={crop.name} />
                      ) : (
                        <i className={elementIconClass(el)} />
                      )}
                    </span>
                    <span className="insp-row-main">
                      <span className="insp-row-title">
                        {names.get(el.id) || elementKindName(el)}
                      </span>
                      <span className="insp-row-meta">{elementSize(el)}</span>
                    </span>
                    <i className="fa-solid fa-chevron-right insp-row-chevron" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

function NumField({
  label,
  value,
  onChange,
  min = 0,
  step = 0.1,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  step?: number;
  suffix?: string;
}) {
  const round = (v: number) => Math.round(v * 100) / 100;
  return (
    <div className="inp-field">
      <span>{label}</span>
      <div className="step-wrap">
        <button
          type="button"
          className="step-btn"
          onClick={() => onChange(round(Math.max(min, value - step)))}
          aria-label="Verlagen"
        >
          <i className="fa-solid fa-minus" />
        </button>
        <input
          className="pd-bare step-input"
          type="number"
          aria-label={label}
          value={Number.isFinite(value) ? round(value) : 0}
          min={min}
          step="any"
          onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        />
        <button
          type="button"
          className="step-btn"
          onClick={() => onChange(round(value + step))}
          aria-label="Verhogen"
        >
          <i className="fa-solid fa-plus" />
        </button>
        {suffix && <span className="step-suffix">{suffix}</span>}
      </div>
    </div>
  );
}

const COLOR_PRESETS = [
  "#1F4D3A",
  "#5FA55A",
  "#9DC08B",
  "#E9C46A",
  "#E76F51",
  "#C65D5D",
  "#7B8FD4",
  "#B088D0",
];

function ColorField({
  value,
  onChange,
}: {
  value: string;
  onChange: (c: string) => void;
}) {
  const current = value.toLowerCase();
  return (
    <div className="inp-field">
      <span>Kleur</span>
      <div className="color-row">
        {COLOR_PRESETS.map((c) => (
          <button
            key={c}
            type="button"
            className={`color-dot${current === c.toLowerCase() ? " is-active" : ""}`}
            style={{ background: c }}
            onClick={() => onChange(c)}
            aria-label={`Kleur ${c}`}
            aria-pressed={current === c.toLowerCase()}
          />
        ))}
        <label
          className="color-custom"
          style={{ background: value }}
          title="Eigen kleur kiezen"
        >
          <input
            className="pd-bare"
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Eigen kleur kiezen"
          />
          <i className="fa-solid fa-plus" aria-hidden="true" />
        </label>
      </div>
    </div>
  );
}

export function CropSelect({
  value,
  catalog,
  onChange,
}: {
  value: string;
  catalog: Crop[];
  onChange: (newId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });
  const [above, setAbove] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeTimer = useRef<number | null>(null);
  const current = catalog.find((c) => c.id === value);

  const requestClose = () => {
    if (closing) return;
    setClosing(true);
    window.clearTimeout(closeTimer.current ?? undefined);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      closeTimer.current = null;
      const t = triggerRef.current;
      if (t && document.activeElement === t) t.blur();
    }, 200);
  };

  const measure = () => {
    const el = triggerRef.current;
    if (!el) return;
    const GAP = 6;
    const r = el.getBoundingClientRect();
    const width = Math.max(r.width, 220);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const estH = Math.min(76 + catalog.length * 41, 360, window.innerHeight * 0.6);
    const flip = r.bottom + GAP + estH > window.innerHeight && r.top - GAP - estH >= 0;
    setAbove(flip);
    setPos({ top: flip ? Math.max(8, r.top - GAP - estH) : r.bottom + GAP, left, width });
  };

  useLayoutEffect(() => {
    if (open) measure();
  }, [open ]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      const t = e.target as Node;
      const pop = document.getElementById("cropselect-portal");
      if (
        triggerRef.current && !triggerRef.current.contains(t) &&
        (!pop || !pop.contains(t))
      ) {
        requestClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    const onScroll = () => measure();
    document.addEventListener("pointerdown", onDocDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("pointerdown", onDocDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
    
  }, [open ]);

  const q = query.trim().toLowerCase();
  const options = (q.length === 0
    ? catalog
    : catalog.filter((c) => c.name.toLowerCase().includes(q))
  )
    .slice()
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "nl", { sensitivity: "base" }) ||
        (a.variety ?? "").localeCompare(b.variety ?? "", "nl", { sensitivity: "base" })
    );

  const openNow = () => {
    window.clearTimeout(closeTimer.current ?? undefined);
    closeTimer.current = null;
    measure();
    setClosing(false);
    setQuery("");
    setOpen(true);
  };
  const closeIfOutside = (e: React.MouseEvent) => {
    const next = e.relatedTarget as Node | null;
    const pop = document.getElementById("cropselect-portal");
    if (next instanceof Node && (triggerRef.current?.contains(next) || pop?.contains(next))) return;
    window.clearTimeout(closeTimer.current ?? undefined);
    closeTimer.current = window.setTimeout(() => requestClose(), 150);
  };

  return (
    <div
      className="catdd cal-scope-dropdown crop-select"
      ref={rootRef}
      onMouseEnter={openNow}
      onMouseLeave={closeIfOutside}
    >
      <button
        type="button"
        ref={triggerRef}
        className="catdd-trigger cal-scope-trigger"
        onClick={() => {
          if (open && !closing) {
            requestClose();
            return;
          }
          measure();
          setClosing(false);
          setQuery("");
          setOpen(true);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Ander gewas kiezen"
      >
        <CropGlyph iconKey={current?.icon} cropName={current?.name} />
        <span className="catdd-current">
                  {current ? cropLabel(current) : value}
                </span>
        <i className={`fa-solid fa-chevron-down catdd-caret${open && !closing ? " open" : ""}`} aria-hidden="true" />
      </button>
      {(open || closing) &&
        createPortal(
          <div
            id="cropselect-portal"
            className={`catdd-pop catdd-pop-portal scopedd-pop${closing ? " closing" : ""}${above ? " catdd-pop-above" : ""}`}
            role="listbox"
            aria-label="Gewas kiezen"
            style={{ top: pos.top, left: pos.left, width: pos.width }}
            onMouseEnter={() => {
              window.clearTimeout(closeTimer.current ?? undefined);
              closeTimer.current = null;
              setClosing(false);
              setOpen(true);
            }}
            onMouseLeave={closeIfOutside}
          >
            {catalog.length > 6 && (
              <input
                className="crop-select-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Zoek gewas…"
                aria-label="Zoek gewas"
              />
            )}
            <div className="scopedd-list">
            {options.map((c) => (
              <button
                key={c.id}
                type="button"
                role="option"
                aria-selected={c.id === value}
                className={c.id === value ? "catdd-item is-active" : "catdd-item"}
                onClick={() => {
                  onChange(c.id);
                  requestClose();
                }}
              >
                  <CropGlyph iconKey={c.icon} cropName={c.name} />
                <span className="catdd-name">{cropLabel(c)}</span>
                {c.id === value && <i className="fa-solid fa-check catdd-check" />}
              </button>
            ))}
            {options.length === 0 && (
              <div className="cp-empty">Geen resultaten.</div>
            )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

function CropRow({
  a,
  crop,
  bed,
  catalog,
  onUpdateCrop,
  onDuplicateCrop,
}: {
  a: CropAssignment;
  crop: Crop | undefined;
  bed: GardenElement;
  catalog: Crop[];
  onUpdateCrop: (iId: string, patch: Partial<CropAssignment>) => void;
  onDuplicateCrop?: (iId: string) => void;
}) {
  const area = a.area ?? { x: 0, y: 0, w: bed.widthM, h: bed.heightM };
  const areaW = area.w;
  const areaH = area.h;
  const rowSpacing = a.rowSpacing ?? crop?.rowSpacing ?? 0.3;
  const plantSpacing = a.plantSpacing ?? crop?.plantSpacing ?? 0.2;
  const padding = a.padding ?? 0.1;
  
  
  const fit = fitCropCounts(areaW, areaH, rowSpacing, plantSpacing, padding);
  const dispRows = fit.rows;
  const dispCols = fit.cols;
  const total = dispRows * dispCols;
  const r2 = (v: number) => Math.round(v * 100) / 100;

  
  const applyArea = (
    nx: number,
    ny: number,
    nw: number,
    nh: number,
    rs = rowSpacing,
    ps = plantSpacing,
    pad = padding
  ) => {
    const f = fitCropCounts(nw, nh, rs, ps, pad);
    onUpdateCrop(a.instanceId, {
      area: { x: r2(nx), y: r2(ny), w: r2(nw), h: r2(nh) },
      rows: f.rows,
      cols: f.cols,
    });
  };

  const setSize = (w: number | undefined, h: number | undefined) => {
    const nw = Math.max(0.1, Math.min(w ?? areaW, bed.widthM));
    const nh = Math.max(0.1, Math.min(h ?? areaH, bed.heightM));
    const nx = Math.max(0, Math.min(area.x, bed.widthM - nw));
    const ny = Math.max(0, Math.min(area.y, bed.heightM - nh));
    applyArea(nx, ny, nw, nh);
  };

  
  const setRows = (req: number) => {
    const r = Math.max(1, Math.round(req));
    const need = cropAreaForCounts(r, dispCols, rowSpacing, plantSpacing, padding);
    const nh = Math.max(0.1, Math.min(need.h, bed.heightM));
    const ny = Math.max(0, Math.min(area.y, bed.heightM - nh));
    const nx = Math.max(0, Math.min(area.x, bed.widthM - areaW));
    applyArea(nx, ny, areaW, nh);
  };

  
  const setCols = (req: number) => {
    const c = Math.max(1, Math.round(req));
    const need = cropAreaForCounts(dispRows, c, rowSpacing, plantSpacing, padding);
    const nw = Math.max(0.1, Math.min(need.w, bed.widthM));
    const nx = Math.max(0, Math.min(area.x, bed.widthM - nw));
    const ny = Math.max(0, Math.min(area.y, bed.heightM - areaH));
    applyArea(nx, ny, nw, areaH);
  };

  const setSpacings = (rs?: number, ps?: number, pad?: number) => {
    const nrs = rs ?? rowSpacing;
    const nps = ps ?? plantSpacing;
    const npad = pad ?? padding;
    const f = fitCropCounts(areaW, areaH, nrs, nps, npad);
    onUpdateCrop(a.instanceId, {
      rowSpacing: nrs,
      plantSpacing: nps,
      padding: npad,
      rows: f.rows,
      cols: f.cols,
    });
  };

  const switchCrop = (newId: string) => {
    if (!newId || newId === a.cropId) return;
    const next = catalog.find((c) => c.id === newId);
    const nrs = next?.rowSpacing ?? rowSpacing;
    const nps = next?.plantSpacing ?? plantSpacing;
    const f = fitCropCounts(areaW, areaH, nrs, nps, padding);
    onUpdateCrop(a.instanceId, {
      cropId: newId,
      
      rowSpacing: nrs,
      plantSpacing: nps,
      rows: f.rows,
      cols: f.cols,
    });
  };

  return (
    <div className="crop-card-view">
      <div className="crop-card-head">
        <CropSelect value={a.cropId} catalog={catalog} onChange={switchCrop} />
      </div>

      <div className="crop-sec">
        <h5>Afmeting</h5>
        <div className="crop-grid">
          <Nudge
            label="Breedte"
            value={Math.round(areaW * 100) / 100}
            min={0.1}
            step={0.1}
            suffix=" m"
            onChange={(v) => setSize(v, undefined)}
          />
          <Nudge
            label="Lengte"
            value={Math.round(areaH * 100) / 100}
            min={0.1}
            step={0.1}
            suffix=" m"
            onChange={(v) => setSize(undefined, v)}
          />
        </div>
      </div>

      <div className="crop-sec">
        <h5>
          Indeling
          <span className="insp-list-count">±{total} planten</span>
        </h5>
        <div className="crop-grid">
          <Nudge
            label="Rijen"
            value={dispRows}
            onChange={(v) => setRows(v)}
          />
          <Nudge
            label="Kolommen"
            value={dispCols}
            onChange={(v) => setCols(v)}
          />
        </div>
      </div>

      <div className="crop-sec">
        <h5>Afstanden</h5>
        <div className="crop-grid crop-grid-3">
          <Nudge
            label="Rijafstand"
            value={Math.round(rowSpacing * 100) / 100}
            min={0.05}
            step={0.05}
            suffix=" m"
            onChange={(v) => setSpacings(Math.max(0.01, v), undefined, undefined)}
          />
          <Nudge
            label="Plantafstand"
            value={Math.round(plantSpacing * 100) / 100}
            min={0.01}
            step={0.05}
            suffix=" m"
            onChange={(v) => setSpacings(undefined, Math.max(0.01, v), undefined)}
          />
          <Nudge
            label="Marge"
            value={Math.round(padding * 100) / 100}
            min={0}
            step={0.05}
            suffix=" m"
            onChange={(v) => setSpacings(undefined, undefined, Math.max(0, v))}
          />
        </div>
      </div>

      {onDuplicateCrop && (
        <div className="crop-card-foot">
          <button
            type="button"
            className="btn-ghost btn-block"
            onClick={() => onDuplicateCrop(a.instanceId)}
          >
            <i className="fa-solid fa-copy" /> Dupliceren
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Laat bij een wissel de oude inhoud wegschuiven terwijl de nieuwe binnenkomt.
 * React heeft de oude weergave dan al losgekoppeld; we tonen er kort een kopie
 * van, op dezelfde scrollpositie.
 */
function useViewSwap(
  inspRef: React.RefObject<HTMLElement | null>,
  viewId: string,
  dir: string,
) {
  const last = useRef<{ id: string; view: HTMLElement | null }>({ id: viewId, view: null });
  const seen = useRef({ scroll: 0, height: 0 });

  useEffect(() => {
    const insp = inspRef.current;
    if (!insp) return;
    const onScroll = () => {
      seen.current.scroll = insp.scrollTop;
    };
    const observer = new ResizeObserver(() => {
      seen.current.height = insp.offsetHeight;
    });
    insp.addEventListener("scroll", onScroll, { passive: true });
    // Een scroll-event komt pas bij het volgende beeld; meet daarom ook bij de klik.
    insp.addEventListener("click", onScroll, true);
    observer.observe(insp);
    return () => {
      insp.removeEventListener("scroll", onScroll);
      insp.removeEventListener("click", onScroll, true);
      observer.disconnect();
    };
  }, [inspRef]);

  useLayoutEffect(() => {
    const insp = inspRef.current;
    const view = insp?.querySelector<HTMLElement>(".insp-view") ?? null;
    const old = last.current;
    last.current = { id: viewId, view };
    if (!insp || !view) return;
    const { scroll, height } = seen.current;
    if (!old.view || old.id === viewId) return;

    insp.querySelectorAll(".insp-ghost").forEach((g) => g.remove());
    insp.scrollTop = 0;
    seen.current.scroll = 0;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const easing = "cubic-bezier(0.22, 1, 0.36, 1)";
    // Alleen de bottom-sheet op mobiel verandert van hoogte.
    const newHeight = insp.offsetHeight;
    if (height > 0 && Math.abs(height - newHeight) > 1) {
      insp.animate([{ height: `${height}px` }, { height: `${newHeight}px` }], {
        duration: 280,
        easing,
      });
    }

    const ghost = document.createElement("div");
    ghost.className = "insp-ghost";
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.paddingTop = `${view.offsetTop}px`;
    ghost.append(old.view.cloneNode(true));
    insp.append(ghost);
    ghost.scrollTop = scroll;
    const x = dir === " is-forward" ? -16 : dir === " is-back" ? 16 : 0;
    const out = ghost.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `translateX(${x}px)` },
      ],
      { duration: 120, easing: "ease-in", fill: "forwards" },
    );
    out.onfinish = () => ghost.remove();
    out.oncancel = () => ghost.remove();
    // Vangnet: in een verborgen tabblad staan animaties stil.
    window.setTimeout(() => ghost.remove(), 400);
  }, [inspRef, viewId, dir]);
}

export function Inspector({
  element,
  elements,
  catalog,
  crop,
  cropInfo,
  onUpdate,
  onRemove,
  onSelectElement,
  onSelectCrop,
  onBack,
  onUpdateCrop,
  onRemoveCrop,
  onDuplicateCrop,
  onDeselectCrop,
  activeCropId,
}: Props) {
  const [sheetShut, setSheetShut] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 768px)").matches
      : false,
  );
  const [confirmDelete, setConfirmDelete] = useState<null | "element" | "crop">(null);
  const dragStartY = useRef(0);
  const dragOffsetRef = useRef(0);
  const railStartX = useRef(0);
  const railOffsetRef = useRef(0);
  const railDidDrag = useRef(false);
  const inspRef = useRef<HTMLElement | null>(null);
  const railTravel = useRef(300);
  const [railDragging, setRailDragging] = useState(false);
  const [dragOffset, setDragOffsetState] = useState(0);
  const [dragging, setDragging] = useState(false);
  const prevSelection = useRef({
    elementId: element?.id,
    cropId: activeCropId,
  });

  // Dieper (lijst > veld > element in dat veld > gewas) schuift van rechts in,
  // terug van links. Op hetzelfde niveau is er geen richting.
  const inVeld =
    !!element &&
    element.type !== "veld" &&
    elements.some((v) => v.type === "veld" && elementInVeld(element, v));
  const depth = !element ? 0 : crop ? 3 : inVeld ? 2 : 1;
  const viewId = crop?.instanceId ?? element?.id ?? "lijst";
  const [nav, setNav] = useState({ depth, viewId, dir: "" });
  if (nav.depth !== depth || nav.viewId !== viewId) {
    const dir = depth > nav.depth ? " is-forward" : depth < nav.depth ? " is-back" : "";
    setNav({ depth, viewId, dir: nav.viewId === viewId ? nav.dir : dir });
  }
  useViewSwap(inspRef, viewId, nav.dir);
  const viewClass = `insp-view${nav.dir}`;

  useEffect(() => {
    // Alleen heropenen als de selectie echt verandert; bij de eerste render
    // (en in StrictMode) blijft de sheet standaard dicht.
    const prev = prevSelection.current;
    const next = { elementId: element?.id, cropId: activeCropId };
    prevSelection.current = next;
    if (prev.elementId === next.elementId && prev.cropId === next.cropId) return;
    setSheetShut(false);
    dragOffsetRef.current = 0;
    setDragOffsetState(0);
    setDragging(false);
    setRailDragging(false);
    railOffsetRef.current = 0;
  }, [element?.id, activeCropId]);

  const setDragOffset = (v: number) => {
    dragOffsetRef.current = v;
    setDragOffsetState(v);
  };

  const onGripDown = (e: React.PointerEvent) => {
    dragStartY.current = e.clientY;
    dragOffsetRef.current = 0;
    setDragging(true);
    setDragOffsetState(0);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onGripMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const delta = e.clientY - dragStartY.current;
    // Nooit verder slepen dan de sheet hoog is: anders kun je hem eindeloos
    // omhoog (openen) of omlaag (sluiten) blijven trekken.
    const travel = Math.max(0, (inspRef.current?.offsetHeight ?? 0) - 34);
    const next = sheetShut
      ? Math.max(-travel, Math.min(0, delta))
      : Math.min(travel, Math.max(0, delta));
    dragOffsetRef.current = next;
    setDragOffsetState(next);
  };
  const endGripDrag = () => {
    if (!dragging) return;
    setDragging(false);
    const off = dragOffsetRef.current;
    if (Math.abs(off) < 10) {
      // Tik op de greep: open of sluit de sheet.
      setSheetShut((shut) => !shut);
      setDragOffset(0);
      return;
    }
    if (!sheetShut && off > 90) {
      setSheetShut(true);
      setDragOffset(0);
      return;
    }
    if (sheetShut && off < -60) {
      setSheetShut(false);
      setDragOffset(0);
      return;
    }
    setDragOffset(0);
  };
  const sheetStyle =
    dragging || dragOffset !== 0
      ? {
          transform: sheetShut
            ? `translateY(calc(100% - 34px + ${dragOffset}px))`
            : `translateY(${dragOffset}px)`,
          transition: dragging ? "none" : undefined,
        }
      : undefined;

  // Horizontaal draggen aan de rail (desktop): naar rechts sluiten, naar links openen.
  const setDragVisuals = (offset: number) => {
    const el = inspRef.current;
    if (!el) return;
    const open = !sheetShut;
    el.style.transition = "none";
    el.style.willChange = "transform";
    el.style.transform = sheetShut
      ? `translateX(calc(100% - 18px + ${offset}px))`
      : `translateX(${offset}px)`;
    const view = el.querySelector<HTMLElement>(".insp-view");
    if (view) {
      const progress = open
        ? 1 - Math.min(1, Math.max(0, offset / railTravel.current))
        : Math.min(1, Math.max(0, -offset / railTravel.current));
      view.style.transition = "none";
      view.style.opacity = String(progress);
    }
  };

  const clearDragVisuals = () => {
    const el = inspRef.current;
    if (!el) return;
    el.style.transform = "";
    el.style.transition = "";
    el.style.willChange = "";
    const view = el.querySelector<HTMLElement>(".insp-view");
    if (view) {
      view.style.transition = "";
      view.style.opacity = "";
    }
  };

  const onRailDown = (e: React.PointerEvent) => {
    railStartX.current = e.clientX;
    railOffsetRef.current = 0;
    railDidDrag.current = false;
    railTravel.current = Math.max(80, (inspRef.current?.offsetWidth ?? 320) - 18);
    setRailDragging(true);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onRailMove = (e: React.PointerEvent) => {
    if (!railDragging) return;
    const delta = e.clientX - railStartX.current;
    if (Math.abs(delta) > 4) railDidDrag.current = true;
    const next = sheetShut
      ? Math.max(-railTravel.current, Math.min(0, delta))
      : Math.min(railTravel.current, Math.max(0, delta));
    railOffsetRef.current = next;
    setDragVisuals(next);
  };
  const onRailUp = () => {
    if (!railDragging) return;
    setRailDragging(false);
    const off = railOffsetRef.current;
    clearDragVisuals();
    if (!railDidDrag.current) return;
    if (!sheetShut && off > railTravel.current * 0.28) setSheetShut(true);
    else if (sheetShut && off < -railTravel.current * 0.2) setSheetShut(false);
  };

  const cropById = useMemo(() => {
    const m = new Map<string, Crop>();
    catalog.forEach((c) => m.set(c.id, c));
    return m;
  }, [catalog]);

  if (!element) {
    const parents = elements.filter((e) => {
      const velden = elements.filter((v) => v.type === "veld" && v.id !== e.id);
      return !velden.some((v) => elementInVeld(e, v));
    });
    return (
      <aside
        ref={inspRef}
        className={`insp insp-list-mode${sheetShut ? " sheet-shut" : ""}`}
        style={sheetStyle}
      >
        <div
          className="insp-grip"
          aria-hidden="true"
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={endGripDrag}
          onPointerCancel={endGripDrag}
        >
        </div>
        <div
          className={`sow-modal-grip insp-rail${sheetShut ? " is-shut" : ""}`}
          role="button"
          tabIndex={0}
          aria-label={sheetShut ? "Elementenpaneel openen" : "Elementenpaneel inklappen"}
          aria-expanded={!sheetShut}
          title={sheetShut ? "Openen" : "Inklappen"}
          onPointerDown={onRailDown}
          onPointerMove={onRailMove}
          onPointerUp={onRailUp}
          onPointerCancel={onRailUp}
          onClick={() => {
            if (railDidDrag.current) {
              railDidDrag.current = false;
              return;
            }
            setSheetShut((v) => !v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setSheetShut((v) => !v);
            }
          }}
        />
        <div className={viewClass} key="lijst">
        <h4 className="insp-list-title">
          <span>Elementen</span>
        </h4>
        <ElementList catalog={catalog} elements={parents} onSelect={onSelectElement} />
        </div>
      </aside>
    );
  }

  const elementKind =
    element.type === "bed"
      ? "Bed"
      : element.type === "veld"
        ? "Veld"
        : element.type === "object"
          ? element.object === "gaas"
            ? "Gaas"
            : (objectDef(element.object)?.name ?? "Voorwerp")
          : "Pad";

  
  if (crop) {
    return (
      <aside
        ref={inspRef}
        className={`insp${sheetShut ? " sheet-shut" : ""}`}
        style={sheetStyle}
      >
        <div
          className="insp-grip"
          aria-hidden="true"
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={endGripDrag}
          onPointerCancel={endGripDrag}
        >
        </div>
        <div
          className={`sow-modal-grip insp-rail${sheetShut ? " is-shut" : ""}`}
          role="button"
          tabIndex={0}
          aria-label={sheetShut ? "Elementenpaneel openen" : "Elementenpaneel inklappen"}
          aria-expanded={!sheetShut}
          title={sheetShut ? "Openen" : "Inklappen"}
          onPointerDown={onRailDown}
          onPointerMove={onRailMove}
          onPointerUp={onRailUp}
          onPointerCancel={onRailUp}
          onClick={() => {
            if (railDidDrag.current) {
              railDidDrag.current = false;
              return;
            }
            setSheetShut((v) => !v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setSheetShut((v) => !v);
            }
          }}
        />
        <div className={viewClass} key={crop.instanceId}>
        <header className="insp-head">
          <button
            type="button"
            className="btn-ghost insp-back"
            onClick={onDeselectCrop}
            aria-label="Terug naar element"
            title="Terug"
          >
            <i className="fa-solid fa-arrow-left" />
          </button>
          <div className="insp-title">
            <span className="insp-kind">{cropInfo ? cropLabel(cropInfo) : "Gewas"}</span>
            <span className="insp-size">In {element.label || elementKind}</span>
          </div>
          <button
            type="button"
            className="btn-ghost insp-back insp-remove"
            onClick={() => setConfirmDelete("crop")}
            aria-label="Gewas verwijderen"
            title="Verwijderen"
          >
            <i className="fa-solid fa-trash" />
          </button>
        </header>

        <div className="insp-crop-body">
          <CropRow
            a={crop}
            crop={cropInfo ?? undefined}
            bed={element}
            catalog={catalog}
            onUpdateCrop={onUpdateCrop}
            onDuplicateCrop={onDuplicateCrop}
          />
        </div>
        </div>
        <ConfirmModal
          open={confirmDelete === "crop"}
          title="Gewas verwijderen?"
          message={
            <>
              Weet je zeker dat je <strong>{cropInfo ? cropLabel(cropInfo) : "dit gewas"}</strong> uit{" "}
              {element.label || elementKind} wilt verwijderen? Dit kan niet ongedaan worden gemaakt.
            </>
          }
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            onRemoveCrop(crop.instanceId);
            setConfirmDelete(null);
            onDeselectCrop();
          }}
        />
      </aside>
    );
  }

  return (
    <aside
      ref={inspRef}
      className={`insp${sheetShut ? " sheet-shut" : ""}`}
      style={sheetStyle}
    >
      <div
        className="insp-grip"
        aria-hidden="true"
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={endGripDrag}
        onPointerCancel={endGripDrag}
      >
      </div>
      <div
        className={`sow-modal-grip insp-rail${sheetShut ? " is-shut" : ""}`}
        role="button"
        tabIndex={0}
        aria-label={sheetShut ? "Elementenpaneel openen" : "Elementenpaneel inklappen"}
        aria-expanded={!sheetShut}
        title={sheetShut ? "Openen" : "Inklappen"}
        onPointerDown={onRailDown}
        onPointerMove={onRailMove}
        onPointerUp={onRailUp}
        onPointerCancel={onRailUp}
        onClick={() => {
          if (railDidDrag.current) {
            railDidDrag.current = false;
            return;
          }
          setSheetShut((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSheetShut((v) => !v);
          }
        }}
      />
      <div className={viewClass} key={element.id}>
      <header className="insp-head">
        {onBack && (
          <button
            type="button"
            className="btn-ghost insp-back"
            onClick={onBack}
            aria-label="Terug naar elementen"
            title="Terug"
          >
            <i className="fa-solid fa-arrow-left" />
          </button>
        )}
        <div className="insp-title">
          <span className="insp-kind">{element.label || elementKind}</span>
          <span className="insp-size">{elementKind}, {elementSize(element)}</span>
        </div>
        <button
          type="button"
          className="btn-ghost insp-back insp-remove"
          onClick={() => setConfirmDelete("element")}
          aria-label="Verwijderen"
          title="Verwijderen"
        >
          <i className="fa-solid fa-trash" />
        </button>
      </header>

      <label className="inp-field">
        <span>Naam</span>
        <input
          value={element.label}
          onChange={(e) => onUpdate({ label: e.target.value })}
        />
      </label>

      {element.object === "gaas" ? (
        <>
          <div className="inp-row">
            <NumField
              label="Netbreedte (m)"
              value={element.widthM}
              min={0.05}
              step={0.05}
              onChange={(v) => onUpdate({ widthM: Math.max(0.05, v) })}
            />
          </div>
          <p className="insp-hint">
            Loopt tussen twee palen (of vrije punten). Verplaats de palen om de
            lijn mee te verplaatsen.
          </p>
        </>
      ) : element.shape === "circle" ? (
        <div className="inp-row">
          <NumField
            label="Straal (m)"
            value={element.widthM / 2}
            min={0.1}
            step={0.05}
            onChange={(v) => {
              const r = Math.max(0.1, v);
              onUpdate({ widthM: r * 2, heightM: r * 2 });
            }}
          />
        </div>
      ) : (
        <div className="inp-row">
          <NumField
            label="Breedte (m)"
            value={element.widthM}
            step={0.1}
            onChange={(v) => onUpdate({ widthM: v })}
          />
          <NumField
            label="Lengte (m)"
            value={element.heightM}
            step={0.1}
            onChange={(v) => onUpdate({ heightM: v })}
          />
        </div>
      )}

      <ColorField
        value={element.color}
        onChange={(c) => onUpdate({ color: c })}
      />

      {element.type === "bed" && (
        <section className="insp-group">
          <h4>
            <span>Gewassen</span>
            {element.crops.length > 0 && (
              <span className="insp-list-count">{element.crops.length}</span>
            )}
          </h4>
          {element.crops.length === 0 ? (
            <p className="insp-hint">Nog geen gewassen in dit bed.</p>
          ) : (
            <div className="insp-rows">
              {[...element.crops]
                .sort((a, b) =>
                  (cropById.get(a.cropId)?.name ?? "").localeCompare(
                    cropById.get(b.cropId)?.name ?? "",
                    "nl",
                    { sensitivity: "base" }
                  )
                )
                .map((c) => {
                const crop = cropById.get(c.cropId);
                return (
                  <button
                    key={c.instanceId}
                    type="button"
                    title={crop ? cropLabel(crop) : "Gewas"}
                    aria-label={crop ? cropLabel(crop) : "Gewas"}
                    className="insp-row"
                    onClick={() => onSelectCrop(c.instanceId)}
                  >
                    <span className="insp-avatar" style={{ "--insp-color": element.color } as React.CSSProperties}>
                      <CropGlyph iconKey={crop?.icon} cropName={crop?.name} />
                    </span>
                    <span className="insp-row-title">{crop ? cropLabel(crop) : "Gewas"}</span>
                    <i className="fa-solid fa-chevron-right insp-row-chevron" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {element.type === "veld" && (
          <ElementList
            catalog={catalog}
            elements={elements.filter((e) => elementInVeld(e, element))}
            onSelect={onSelectElement}
          />
      )}
      </div>
      <ConfirmModal
        open={confirmDelete === "element"}
        title={`${elementKind} verwijderen?`}
        message={
          <>
            Weet je zeker dat je <strong>{element.label || elementKind}</strong> wilt verwijderen? Dit kan
            niet ongedaan worden gemaakt.
          </>
        }
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          setConfirmDelete(null);
          onRemove();
        }}
      />
    </aside>
  );
}

function Nudge({
  label,
  value,
  min = 1,
  step = 1,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
}) {
  const round = (v: number) => Math.round(v * 100) / 100;
  return (
    <div className="nudge" role="group" aria-label={label}>
      <span className="nudge-label">{label}</span>
      <div className="nudge-controls">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, round(value - step)))}
          aria-label="Verlagen"
        >
          <i className="fa-solid fa-minus" />
        </button>
        <span className="nudge-value">
          {value}
          {suffix}
        </span>
        <button type="button" onClick={() => onChange(round(value + step))} aria-label="Verhogen">
          <i className="fa-solid fa-plus" />
        </button>
      </div>
    </div>
  );
}

