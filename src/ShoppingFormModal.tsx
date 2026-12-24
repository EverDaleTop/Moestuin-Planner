import { useEffect, useMemo, useState } from "react";
import type { ShoppingItem } from "./types";
import { SheetModal } from "./SheetModal";
import { api } from "./api";
import { trackEvent } from "./analytics";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "./expenseCategories";
import { CategoryDropdown } from "./CategoryDropdown";

/** Deelnemer van de tuin die als "voor wie" gekozen kan worden. */
export interface ShopMember {
  id: string;
  name: string;
}

function normalizeUrl(url: string): string {
  const t = url.trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

function NumField({
  value,
  onChange,
  min,
  step = 1,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  min?: string;
  step?: number;
  placeholder?: string;
}) {
  const bump = (dir: number) => {
    const base = parseFloat(value);
    const current = Number.isFinite(base) ? base : 0;
    const decimals = (String(step).split(".")[1] ?? "").length;
    const factor = 10 ** decimals;
    const next = Math.round((current + dir * (step || 1)) * factor) / factor;
    onChange(String(next));
  };
  return (
    <div className="step-wrap">
      <button type="button" className="step-btn" onClick={() => bump(-1)} aria-label="Verlagen">
        <i className="fa-solid fa-minus" aria-hidden="true" />
      </button>
      <input
        className="pd-bare step-input"
        type="number"
        inputMode="decimal"
        value={value}
        min={min}
        step="any"
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <button type="button" className="step-btn" onClick={() => bump(1)} aria-label="Verhogen">
        <i className="fa-solid fa-plus" aria-hidden="true" />
      </button>
    </div>
  );
}

interface Props {
  mounted: boolean;
  open: boolean;
  edit: ShoppingItem | null;
  /** deelnemers van de tuin (eigenaar + gedeeld met) */
  members: ShopMember[];
  currentUserId?: string;
  onClose: () => void;
  onSave: (data: Omit<ShoppingItem, "id" | "createdAt" | "done">) => void;
}

export function ShoppingFormModal({ mounted, open, edit, members, currentUserId, onClose, onSave }: Props) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [source, setSource] = useState("");
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0].key);
  const [assigneeId, setAssigneeId] = useState("");
  const [fetching, setFetching] = useState(false);
  const [fetchMsg, setFetchMsg] = useState("");
  /** link en afbeelding heb je zelden nodig: standaard dichtgeklapt */
  const [moreOpen, setMoreOpen] = useState(false);
  /** link die niet laadde: foto verbergen, maar het veld niet leegmaken tijdens het typen */
  const [brokenImage, setBrokenImage] = useState("");

  const memberOptions = useMemo<ExpenseCategory[]>(
    () => [
      { key: "", label: "Iedereen", icon: "fa-user-group", tone: "grey" },
      ...members.map((m) => ({
        key: m.id,
        label: m.id === currentUserId ? `${m.name} (jij)` : m.name,
        icon: "fa-user",
        tone: "green",
      })),
    ],
    [members, currentUserId]
  );

  const reset = () => {
    setTitle("");
    setUrl("");
    setQuantity("");
    setPrice("");
    setNote("");
    setImageUrl("");
    setSource("");
    setCategory(EXPENSE_CATEGORIES[0].key);
    setAssigneeId("");
    setFetching(false);
    setFetchMsg("");
  };

  useEffect(() => {
    if (!mounted || !open) return;
    setMoreOpen(false);
    if (edit) {
      setTitle(edit.title);
      setUrl(edit.url ?? "");
      setQuantity(edit.quantity ?? "");
      setPrice(edit.price !== undefined ? String(edit.price) : "");
      setNote(edit.note ?? "");
      setImageUrl(edit.imageUrl ?? "");
      setSource(edit.source ?? "");
      setCategory(edit.category ?? EXPENSE_CATEGORIES[0].key);
      setAssigneeId(
        edit.assigneeId && members.some((m) => m.id === edit.assigneeId) ? edit.assigneeId : ""
      );
      setFetchMsg("");
    } else {
      reset();
    }
  }, [mounted, open, edit, members]);

  const fetchFromUrl = async () => {
    const u = normalizeUrl(url);
    if (!u) {
      setFetchMsg("Plak eerst een productlink.");
      return;
    }
    setFetching(true);
    setFetchMsg("");
    try {
      const info = await api.previewLink(u);
      trackEvent("Boodschappen", "Productlink opgehaald");
      let filled = 0;
      if (info.title && !title.trim()) { setTitle(info.title); filled++; }
      if (info.price !== undefined && !price) { setPrice(String(info.price)); filled++; }
      if (info.description && !note.trim()) { setNote(info.description); filled++; }
      if (info.image) { setImageUrl(info.image); filled++; }
      if (info.source) { setSource(info.source); filled++; }
      setFetchMsg(
        filled > 0
          ? "Opgehaald. Controleer het even."
          : "Geen productinfo gevonden. Vul het zelf in."
      );
    } catch (e: any) {
      setFetchMsg(e?.message ?? "Ophalen mislukt. Vul handmatig aan.");
    } finally {
      setFetching(false);
    }
  };

  const canSave = title.trim().length > 0 || normalizeUrl(url).length > 0;

  const submit = () => {
    if (!canSave) return;
    const urlNorm = normalizeUrl(url);
    const priceNum = parseFloat(price);
    onSave({
      title: title.trim() || urlNorm.replace(/^https?:\/\//, "").slice(0, 60) || "Product",
      url: urlNorm || undefined,
      quantity: quantity.trim() || undefined,
      price: isNaN(priceNum) ? undefined : priceNum,
      note: note.trim() || undefined,
      imageUrl: imageUrl.trim() || undefined,
      source: source.trim() || undefined,
      category: category.trim() || undefined,
      assigneeId: assigneeId || undefined,
    });
  };

  if (!mounted) return null;

  const linkField = (
    <div className="shop-form-field">
      <label htmlFor="shop-url">Productlink</label>
      <div className="shop-link-row">
        <input
          id="shop-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://winkel.nl/product"
          inputMode="url"
        />
        <button type="button" className="shop-fetch" onClick={fetchFromUrl} disabled={fetching || !url.trim()}>
          {fetching ? "Ophalen…" : "Ophalen"}
        </button>
      </div>
      {fetchMsg && (
        <span className="shop-fetch-msg" role="status">
          {fetchMsg}
        </span>
      )}
    </div>
  );
  // Bij een nieuw product staat de link al bovenaan.
  const hasMore = !!edit || !!imageUrl;

  return (
    <SheetModal
      mounted={mounted}
      open={open}
      onClose={onClose}
      className="crop-modal shop-edit-modal"
      ariaLabel={edit ? "Product bewerken" : "Nieuw product"}
      resetKey={edit}
    >
        <div className="sow-modal-head">
          <h3>{edit ? "Product bewerken" : "Nieuw product"}</h3>
          <button type="button" className="sow-modal-close" onClick={onClose} aria-label="Sluiten">
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="sow-modal-body shop-edit">
          {!edit && linkField}

          <div className="shop-edit-top">
            {imageUrl && imageUrl !== brokenImage && (
              <img src={imageUrl} alt="" className="shop-edit-photo" onError={() => setBrokenImage(imageUrl)} />
            )}
            <div className="shop-form-field">
              <label htmlFor="shop-title">Naam</label>
              <input
                id="shop-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Bijv. plantenlabels"
              />
            </div>
          </div>

          <div className="shop-edit-pair">
            <div className="shop-form-field">
              <label>Aantal</label>
              <NumField value={quantity} onChange={setQuantity} min="0" step={1} placeholder="1" />
            </div>
            <div className="shop-form-field">
              <label htmlFor="shop-price">Prijs per stuk</label>
              <div className="shop-price">
                <span aria-hidden="true">€</span>
                <input
                  id="shop-price"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>
            <div className="shop-form-field">
              <CategoryDropdown
                id="shop-cat"
                label="Categorie"
                noIcons
                categories={EXPENSE_CATEGORIES}
                value={category}
                onChange={setCategory}
              />
            </div>
            <div className="shop-form-field">
              <CategoryDropdown
                id="shop-assignee"
                label="Voor wie"
                noIcons
                categories={memberOptions}
                value={assigneeId}
                onChange={setAssigneeId}
              />
            </div>
          </div>

          <div className="shop-form-field">
            <label htmlFor="shop-note">Notitie</label>
            <input
              id="shop-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Bijv. maat of kleur"
            />
          </div>

          {hasMore && (
            <div className={`shop-more${moreOpen ? " is-open" : ""}`}>
              <button
                type="button"
                className="shop-more-toggle"
                onClick={() => setMoreOpen((o) => !o)}
                aria-expanded={moreOpen}
              >
                {edit ? "Link en afbeelding" : "Afbeelding aanpassen"}
                <i className="fa-solid fa-chevron-down" aria-hidden="true" />
              </button>
              <div className="shop-more-fold" inert={!moreOpen}>
                <div className="shop-more-inner">
                  {edit && linkField}
                  <div className="shop-form-field">
                    <label htmlFor="shop-image">Link naar afbeelding</label>
                    <input
                      id="shop-image"
                      type="url"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="crop-modal-actions">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Annuleren
          </button>
          <button type="button" className="btn-primary" disabled={!canSave} onClick={submit}>
            {edit ? "Opslaan" : "Toevoegen"}
          </button>
        </div>
    </SheetModal>
  );
}
