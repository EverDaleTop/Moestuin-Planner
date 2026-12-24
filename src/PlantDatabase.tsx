import { useMemo, useState } from "react";
import type { Crop } from "./types";
import { CropGlyph } from "./CropIconPicker";
import { cropLabel } from "./cropIcons";
import { harvestWindowOf, seasonLabel, sowWindowOf, windowText } from "./sowing";
import { useCollapseForm } from "./useCollapseForm";
import { CropFormModal } from "./CropFormModal";
import { ConfirmModal } from "./ConfirmModal";

const metres = (v: number) => v.toLocaleString("nl-NL", { maximumFractionDigits: 2 });

export function PlantCatalog({
  catalog,
  onAdd,
  onUpdate,
  onDelete,
}: {
  catalog: Crop[];
  onAdd: (crop: Omit<Crop, "id">) => void;
  onUpdate: (cropId: string, patch: Partial<Crop>) => void;
  onDelete: (cropId: string) => void;
}) {
  const [q, setQ] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Crop | null>(null);
  const [editCrop, setEditCrop] = useState<Crop | null>(null);
  const sheet = useCollapseForm();

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = !s
      ? catalog
      : catalog.filter(
          (c) =>
            cropLabel(c).toLowerCase().includes(s) ||
            (c.sowWindow ?? "").toLowerCase().includes(s)
        );
    return [...list].sort(
      (a, b) =>
        a.name.localeCompare(b.name, "nl", { sensitivity: "base" }) ||
        (a.variety ?? "").localeCompare(b.variety ?? "", "nl", { sensitivity: "base" })
    );
  }, [catalog, q]);

  const openNew = () => {
    setEditCrop(null);
    sheet.openForm();
  };
  const openEdit = (crop: Crop) => {
    setEditCrop(crop);
    sheet.openForm();
  };
  const askDelete = () => {
    setPendingDelete(editCrop);
    sheet.closeForm();
  };
  const save = (data: Omit<Crop, "id">) => {
    if (editCrop) onUpdate(editCrop.id, data);
    else onAdd(data);
    sheet.closeForm();
  };

  return (
    <div className="oogst-wrap">
      <div className="oogst-head">
        <div>
          <h1 className="oogst-title">Gewassen</h1>
          <p className="oogst-sub">Alles wat je in deze tuin kunt planten. Klik op een gewas om het aan te passen.</p>
        </div>
        <button className="oogst-add" onClick={openNew}>
          + Gewas toevoegen
        </button>
      </div>

      <label className="oogst-search-label">
        <i className="fa-solid fa-magnifying-glass" />
        <input
          className="oogst-search-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Zoek in ${catalog.length} gewassen…`}
          aria-label="Zoek gewas"
        />
      </label>

      <CropFormModal
        mounted={sheet.mounted}
        open={sheet.open}
        crop={editCrop}
        onClose={sheet.closeForm}
        onDelete={askDelete}
        onSave={save}
      />

      {filtered.length === 0 ? (
        <div className="oogst-card oogst-empty">
          <i className="fa-solid fa-seedling" />
          <p>
            {catalog.length > 0
              ? "Geen gewassen gevonden met deze zoekterm."
              : "Nog geen gewassen. Voeg hierboven je eerste gewas toe."}
          </p>
        </div>
      ) : (
        <div className="hv-panel hv-table-panel">
          <table className="hv-table crop-table">
            <thead>
              <tr>
                <th scope="col">Gewas</th>
                <th scope="col" className="hv-col-date">Zaaien</th>
                <th scope="col" className="hv-col-date">Oogsten</th>
                <th scope="col" className="hv-num hv-col-date">Rijafstand</th>
                <th scope="col" className="hv-num hv-col-date">Plantafstand</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const sow = sowWindowOf(c);
                const harvest = harvestWindowOf(c);
                return (
                  <tr
                    key={c.id}
                    className="hv-row"
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest("button")) openEdit(c);
                    }}
                  >
                    <td>
                      <div className="hv-name">
                        <CropGlyph iconKey={c.icon} cropName={c.name} color={c.color} />
                        <div className="hv-name-text">
                          <button
                            type="button"
                            className="hv-name-btn"
                            onClick={() => openEdit(c)}
                            aria-label={`${cropLabel(c)} bewerken`}
                          >
                            {cropLabel(c)}
                          </button>
                          <span className="hv-name-date">{seasonLabel(c) ?? "Geen zaaiperiode"}</span>
                        </div>
                      </div>
                    </td>
                    <td className="hv-col-date">{sow ? windowText(sow) : "–"}</td>
                    <td className="hv-col-date">{harvest ? windowText(harvest) : "–"}</td>
                    <td className="hv-num hv-col-date">{metres(c.rowSpacing)} m</td>
                    <td className="hv-num hv-col-date">{metres(c.plantSpacing)} m</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmModal
        open={pendingDelete !== null}
        title="Gewas verwijderen?"
        message={
          pendingDelete ? (
            <>
              Weet je zeker dat je <strong>{cropLabel(pendingDelete)}</strong> uit de gewassenlijst
              wilt verwijderen? Dit kan niet ongedaan worden gemaakt.
            </>
          ) : (
            ""
          )
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) onDelete(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
