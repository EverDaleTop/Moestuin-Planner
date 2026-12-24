import type { Crop } from "./types";
import { CropSelect } from "./Inspector";
import { SheetModal } from "./SheetModal";
import { DateField } from "./DateField";

interface Props {
  mounted: boolean;
  open: boolean;
  editing: boolean;
  catalog: Crop[];
  pickCrop: string;
  pickDate: string;
  pickNote: string;
  onPickCrop: (id: string) => void;
  onPickDate: (date: string) => void;
  onPickNote: (note: string) => void;
  onSubmit: () => void;
  onDelete: () => void;
  onClose: () => void;
}

/**
 * Zaaien loggen: gecentreerde modaal op desktop, bottom-sheet-popup op mobiel.
 * Alleen presentatie — state en opslaan blijven in CalendarView.
 */
export function SowLogModal({
  mounted,
  open,
  editing,
  catalog,
  pickCrop,
  pickDate,
  pickNote,
  onPickCrop,
  onPickDate,
  onPickNote,
  onSubmit,
  onDelete,
  onClose,
}: Props) {
  if (!mounted) return null;

  return (
    <SheetModal
      mounted={mounted}
      open={open}
      onClose={onClose}
      className="crop-modal"
      ariaLabel={editing ? "Zaailog bewerken" : "Zaaien loggen"}
    >
        <div className="sow-modal-head">
          <h3>
            {editing ? "Zaailog bewerken" : "Zaaien loggen"}
          </h3>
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
          <div className="shop-edit-pair">
            <div className="shop-form-field">
              <label>Gewas</label>
              <CropSelect
                value={pickCrop || catalog[0]?.id || ""}
                catalog={catalog}
                onChange={onPickCrop}
              />
            </div>
            <div className="shop-form-field">
              <label>Datum</label>
              <DateField value={pickDate} onChange={onPickDate} />
            </div>
          </div>
          <div className="shop-form-field">
            <label>Notitie (optioneel)</label>
            <input
              value={pickNote}
              onChange={(e) => onPickNote(e.target.value)}
              placeholder="Bijv. binnenshuis voorzaaien"
            />
          </div>
        </div>
        <div className="crop-modal-actions">
          {editing && (
            <button type="button" className="btn-ghost shop-form-delete" onClick={onDelete}>
              Verwijderen
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={onClose}>
            Annuleren
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={!pickDate || catalog.length === 0}
          >
            {editing ? "Opslaan" : "Toevoegen"}
          </button>
        </div>
    </SheetModal>
  );
}
