import { useEffect, useState } from "react";
import type { Crop } from "./types";
import { SheetModal } from "./SheetModal";
import { CropGlyph, IconPicker } from "./CropIconPicker";
import { DEFAULT_CROP_ICON_IMAGE, imageKeyForName } from "./cropIconImages";
import { MONTHS_SHORT, sowWindowText } from "./sowing";
import { api } from "./api";
import { trackEvent } from "./analytics";

const BLANK: Omit<Crop, "id"> = {
  name: "",
  variety: "",
  color: "#7c9a6d",
  rowSpacing: 0.3,
  plantSpacing: 0.2,
  daysToHarvest: 70,
  sowWindow: "",
  sowStart: undefined,
  sowEnd: undefined,
  harvestStart: undefined,
  harvestEnd: undefined,
  icon: "",
};

function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const round = (v: number) => Math.round(v * 100) / 100;
  return (
    <div className="shop-form-field">
      <label>{label}</label>
      <div className="step-wrap">
        <button
          type="button"
          className="step-btn"
          onClick={() => onChange(round(value - 0.05))}
          aria-label={`${label} verlagen`}
        >
          <i className="fa-solid fa-minus" aria-hidden="true" />
        </button>
        <input
          className="pd-bare step-input"
          type="number"
          value={Math.round(value * 100) / 100}
          min={0}
          step={0.05}
          onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
          aria-label={label}
        />
        <button
          type="button"
          className="step-btn"
          onClick={() => onChange(round(value + 0.05))}
          aria-label={`${label} verhogen`}
        >
          <i className="fa-solid fa-plus" aria-hidden="true" />
        </button>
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
    <div className="shop-form-field crop-modal-full">
      <label>Kleur</label>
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

function MonthRangeField({
  prefix,
  start,
  end,
  onChange,
}: {
  prefix: string;
  start?: number;
  end?: number;
  onChange: (start: number | undefined, end: number | undefined) => void;
}) {
  const num = (v: string) => {
    if (v === "") return undefined;
    const n = Math.round(Number(v));
    return n >= 1 && n <= 12 ? n : undefined;
  };
  return (
    <div className="shop-form-field">
      <label>{prefix}</label>
      <div className="month-range">
        <input
          className="pd-bare"
          type="number"
          min={1}
          max={12}
          inputMode="numeric"
          value={start ?? ""}
          placeholder="1"
          onChange={(e) => onChange(num(e.target.value), end)}
          aria-label={`${prefix} vanaf maandnummer`}
        />
        <span className="month-range-sep" aria-hidden="true">
          t/m
        </span>
        <input
          className="pd-bare"
          type="number"
          min={1}
          max={12}
          inputMode="numeric"
          value={end ?? ""}
          placeholder="12"
          onChange={(e) => onChange(start, num(e.target.value))}
          aria-label={`${prefix} tot maandnummer`}
        />
      </div>
    </div>
  );
}

function SeedUrlImport({
  onImport,
}: {
  onImport: (patch: Partial<Omit<Crop, "id">>) => void;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string[] | null>(null);

  const run = async () => {
    if (!url.trim()) return;
    setBusy(true);
    setErr(null);
    setDone(null);
    try {
      const found = await api.lookupSeed(url.trim());
      trackEvent("Gewassen", "Zaadlink opgehaald");
      const months =
        found.sowStart && found.sowEnd
          ? `${MONTHS_SHORT[found.sowStart - 1]}–${MONTHS_SHORT[found.sowEnd - 1]}`
          : undefined;
      const harvestMonths =
        found.harvestStart && found.harvestEnd
          ? `${MONTHS_SHORT[found.harvestStart - 1]}–${MONTHS_SHORT[found.harvestEnd - 1]}`
          : undefined;
      onImport({
        name: found.cropName,
        variety: found.variety ?? "",
        icon: imageKeyForName(found.cropName) ?? BLANK.icon,
        sowStart: found.sowStart,
        sowEnd: found.sowEnd,
        sowWindow: sowWindowText(found.sowStart, found.sowEnd) ?? "",
        harvestStart: found.harvestStart,
        harvestEnd: found.harvestEnd,
        rowSpacing: found.rowSpacingM ?? BLANK.rowSpacing,
        plantSpacing: found.plantSpacingM ?? BLANK.plantSpacing,
      });

      const got: string[] = [];
      if (found.variety) got.push(`ras ${found.variety}`);
      if (months) got.push(`zaai ${months}`);
      if (harvestMonths) got.push(`oogst ${harvestMonths}`);
      if (found.plantSpacingM) got.push(`plant ${found.plantSpacingM} m`);
      if (found.rowSpacingM) {
        got.push(
          found.rowSpacingDerived
            ? `rij ${found.rowSpacingM} m (afgeleid)`
            : `rij ${found.rowSpacingM} m`
        );
      }
      setDone(got.length > 0 ? got : ["alleen de naam — vul de rest zelf aan"]);
      setUrl("");
    } catch (e: any) {
      setErr(e?.message ?? "Ophalen mislukt. Vul de velden zelf aan.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pd-seedurl">
      <div className="shop-link-row">
        <input
          id="crop-seed"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void run()}
          placeholder="https://zaadwinkel.nl/pompoen"
        />
        <button
          type="button"
          className="shop-fetch"
          disabled={busy || !url.trim()}
          onClick={() => void run()}
        >
          {busy ? "Ophalen…" : "Ophalen"}
        </button>
      </div>
      {err && <p className="pd-seedurl-msg is-err">{err}</p>}
      {done && (
        <div className="pd-seedurl-msg is-ok">
          {done.map((d) => (
            <span key={d} className="pd-seedurl-tag">
              {d}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function CropFormModal({
  mounted,
  open,
  crop,
  onClose,
  onDelete,
  onSave,
}: {
  mounted: boolean;
  open: boolean;
  crop: Crop | null;
  onClose: () => void;
  onDelete: () => void;
  onSave: (data: Omit<Crop, "id">) => void;
}) {
  const [form, setForm] = useState<Omit<Crop, "id">>(BLANK);
  const [lookOpen, setLookOpen] = useState(false);

  useEffect(() => {
    if (!mounted || !open) return;
    setForm(crop ? { ...BLANK, ...crop } : BLANK);
    setLookOpen(false);
  }, [mounted, open, crop]);

  if (!mounted) return null;

  const canSave = form.name.trim().length > 0;
  const save = () => {
    if (!canSave) return;
    // Geen icoon gekozen? Leid het af uit de naam, zodat een gewas altijd een
    // echte afbeelding krijgt (de picker toont alleen afbeeldingen).
    const icon = form.icon || imageKeyForName(form.name) || DEFAULT_CROP_ICON_IMAGE;
    onSave({ ...form, icon, name: form.name.trim(), variety: form.variety?.trim() || undefined });
  };

  const seedField = (
    <div className="shop-form-field">
      <label htmlFor="crop-seed">Automatisch invullen (optioneel)</label>
      <SeedUrlImport onImport={(patch) => setForm({ ...form, ...patch })} />
    </div>
  );

  return (
    <SheetModal
      mounted={mounted}
      open={open}
      onClose={onClose}
      className="crop-modal"
      ariaLabel={crop ? "Gewas bewerken" : "Nieuw gewas"}
      resetKey={crop}
    >
        <div className="sow-modal-head">
          <h3>{crop ? "Gewas bewerken" : "Nieuw gewas"}</h3>
          <button
            type="button"
            className="sow-modal-close"
            onClick={onClose}
            aria-label="Sluiten"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="sow-modal-body shop-edit">
          {!crop && seedField}

          <div className="shop-edit-top">
            <button
              type="button"
              className="crop-look-btn"
              onClick={() => setLookOpen((o) => !o)}
              aria-expanded={lookOpen}
              aria-label="Icoon en kleur kiezen"
              title="Icoon en kleur kiezen"
              style={{ "--crop-color": form.color } as React.CSSProperties}
            >
              <CropGlyph
                iconKey={form.icon || imageKeyForName(form.name) || DEFAULT_CROP_ICON_IMAGE}
                cropName={form.name}
              />
              <i className="fa-solid fa-pen" aria-hidden="true" />
            </button>
            <div className="shop-form-field">
              <label htmlFor="crop-name">Naam</label>
              <input
                id="crop-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Bijv. pompoen"
              />
            </div>
          </div>

          <div className={`shop-more crop-look${lookOpen ? " is-open" : ""}`}>
            <div className="shop-more-fold" inert={!lookOpen}>
              <div className="shop-more-inner">
                <ColorField value={form.color} onChange={(color) => setForm({ ...form, color })} />
                <IconPicker
                  value={form.icon ?? ""}
                  color={form.color}
                  cropName={form.name}
                  onChange={(icon) => setForm({ ...form, icon })}
                />
              </div>
            </div>
          </div>

          <div className="shop-form-field">
            <label htmlFor="crop-variety">Ras (optioneel)</label>
            <input
              id="crop-variety"
              value={form.variety ?? ""}
              onChange={(e) => setForm({ ...form, variety: e.target.value })}
              placeholder="Bijv. Sparta"
            />
          </div>

          <div className="shop-edit-pair">
            <NumField
              label="Rijafstand (m)"
              value={form.rowSpacing}
              onChange={(v) => setForm({ ...form, rowSpacing: v })}
            />
            <NumField
              label="Plantafstand (m)"
              value={form.plantSpacing}
              onChange={(v) => setForm({ ...form, plantSpacing: v })}
            />
            <MonthRangeField
              prefix="Zaaien (maand)"
              start={form.sowStart}
              end={form.sowEnd}
              onChange={(sowStart, sowEnd) =>
                setForm({
                  ...form,
                  sowStart,
                  sowEnd,
                  sowWindow: sowWindowText(sowStart, sowEnd) ?? "",
                })
              }
            />
            <MonthRangeField
              prefix="Oogsten (maand)"
              start={form.harvestStart}
              end={form.harvestEnd}
              onChange={(harvestStart, harvestEnd) =>
                setForm({ ...form, harvestStart, harvestEnd })
              }
            />
          </div>

          {crop && seedField}
        </div>

        <div className="crop-modal-actions">
          {crop && (
            <button type="button" className="btn-ghost shop-form-delete" onClick={onDelete}>
              Verwijderen
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={onClose}>
            Annuleren
          </button>
          <button type="button" className="btn-primary" disabled={!canSave} onClick={save}>
            {crop ? "Opslaan" : "Toevoegen"}
          </button>
        </div>
    </SheetModal>
  );
}
