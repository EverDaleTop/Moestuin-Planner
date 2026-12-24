import { ProductPhoto } from "./ProductPhoto";
import { fmtEuro } from "./money";
import { useMemo, useState } from "react";
import type { ShoppingItem } from "./types";
import { useCollapseForm } from "./useCollapseForm";
import { useFlip } from "./useFlip";
import { lineTotal, parseQty } from "./shopping";
import { EXPENSE_CATEGORIES, categoryByKey } from "./expenseCategories";
import { CategoryDropdown } from "./CategoryDropdown";
import { ShoppingFormModal, type ShopMember } from "./ShoppingFormModal";
import { ConfirmModal } from "./ConfirmModal";

interface Props {
  items: ShoppingItem[];
  /** deelnemers van de tuin (eigenaar + gedeeld met) */
  members: ShopMember[];
  currentUserId?: string;
  onAdd: (entry: Omit<ShoppingItem, "id" | "createdAt" | "done">) => void;
  onUpdate: (id: string, patch: Partial<ShoppingItem>) => void;
  onRemove: (id: string) => void;
  /** Afvinken zet het product ook als uitgave op de Uitgaven-pagina. */
  onToggleDone?: (item: ShoppingItem, done: boolean) => void;
}

function normalizeUrl(url: string): string {
  const t = url.trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

/** Leesbare winkelnaam: de herkende winkel, anders het domein van de link. */
function storeName(item: ShoppingItem): string {
  let name = item.source?.trim() ?? "";
  if (!name && item.url) {
    try {
      name = new URL(normalizeUrl(item.url)).hostname.replace(/^www\./, "");
    } catch {
      name = "Winkel";
    }
  }
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function ShoppingListView({ items, members, currentUserId, onAdd, onUpdate, onRemove, onToggleDone }: Props) {
  const sheet = useCollapseForm();
  const [editEntry, setEditEntry] = useState<ShoppingItem | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [catFilter, setCatFilter] = useState("");
  const [memberFilter, setMemberFilter] = useState("");
  const [pendingDelete, setPendingDelete] = useState<ShoppingItem | null>(null);

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m.name])), [members]);
  const assigneeName = (item: ShoppingItem) =>
    item.assigneeId ? (memberById.get(item.assigneeId) ?? null) : null;

  const toggleDone = (item: ShoppingItem) => {
    const next = !item.done;
    onUpdate(item.id, { done: next });
    onToggleDone?.(item, next);
  };

  const openCount = items.filter((i) => !i.done).length;
  const doneCount = items.filter((i) => i.done).length;
  // meegerekend met aantal: 3 zakken van €4,50 = €13,50
  const totalOpen = items.filter((i) => !i.done).reduce((s, i) => s + lineTotal(i), 0);

  const usedCats = useMemo(() => {
    const keys = new Set(items.map((i) => (i.category ? categoryByKey(i.category).key : "")));
    keys.delete("");
    return EXPENSE_CATEGORIES.filter((c) => keys.has(c.key));
  }, [items]);
  const filterCats = useMemo(
    () => [{ key: "", label: "Alle categorieën", icon: "fa-layer-group", tone: "grey" }, ...usedCats],
    [usedCats]
  );
  const statusOptions = useMemo(
    () => [
      { key: "all", label: "Alles", icon: "fa-layer-group", tone: "grey" },
      { key: "open", label: "Open", icon: "fa-circle-dot", tone: "green" },
      { key: "done", label: "Afgevinkt", icon: "fa-check", tone: "cyan" },
    ],
    []
  );
  const memberOptions = useMemo(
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

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    let list = [...items];
    if (filter === "open") list = list.filter((i) => !i.done);
    if (filter === "done") list = list.filter((i) => i.done);
    if (catFilter) list = list.filter((i) => i.category && categoryByKey(i.category).key === catFilter);
    if (memberFilter) list = list.filter((i) => i.assigneeId === memberFilter);
    if (s) {
      list = list.filter(
        (i) =>
          i.title.toLowerCase().includes(s) ||
          (i.note ?? "").toLowerCase().includes(s) ||
          (i.url ?? "").toLowerCase().includes(s) ||
          (memberById.get(i.assigneeId ?? "") ?? "").toLowerCase().includes(s)
      );
    }
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }, [items, q, filter, catFilter, memberFilter, memberById]);

  const openNew = () => {
    setEditEntry(null);
    sheet.openForm();
  };
  const startEdit = (item: ShoppingItem) => {
    setEditEntry(item);
    sheet.openForm();
  };
  // editEntry blijft staan: anders verspringt het venster tijdens het sluiten.
  const closeForm = () => {
    sheet.closeForm();
  };
  const saveForm = (data: Omit<ShoppingItem, "id" | "createdAt" | "done">) => {
    if (editEntry) onUpdate(editEntry.id, data);
    else onAdd(data);
    closeForm();
  };

  const openItems = filtered.filter((i) => !i.done);
  const doneItems = filtered.filter((i) => i.done);

  const gridRef = useFlip<HTMLDivElement>(
    `${openItems.map((i) => i.id).join()}|${doneItems.map((i) => i.id).join()}`
  );

  const renderCard = (item: ShoppingItem) => {
    const name = assigneeName(item);
    const total = lineTotal(item);
    const qty = parseQty(item.quantity);
    const store = storeName(item);
    const meta = [
      qty > 1 ? (item.price ? `${item.quantity} × ${fmtEuro(item.price)}` : `Aantal: ${item.quantity}`) : null,
      item.note || null,
    ].filter(Boolean);
    return (
      <article key={item.id} data-flip={item.id} className={`bood-card${item.done ? " is-done" : ""}`}>
        <div className="bood-photo">
          {item.imageUrl ? (
            <ProductPhoto src={item.imageUrl} />
          ) : (
            <i
              className={`fa-solid ${item.category ? categoryByKey(item.category).icon : "fa-cart-shopping"}`}
              aria-hidden="true"
            />
          )}
        </div>
        {item.url && (
          <a
            className="bood-store"
            href={normalizeUrl(item.url)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${item.title} openen bij ${store}`}
          >
            <span>{store}</span>
            <i className="fa-solid fa-arrow-right" aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          className="bood-main"
          onClick={() => startEdit(item)}
          tabIndex={-1}
        >
          <span className="bood-title">{item.title}</span>
          {meta.length > 0 && <span className="bood-meta">{meta.join(" · ")}</span>}
        </button>
        <div className="bood-tools">
          <button type="button" onClick={() => startEdit(item)} title="Bewerken" aria-label={`${item.title} bewerken`}>
            <i className="fa-solid fa-pen" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="is-delete"
            onClick={() => setPendingDelete(item)}
            title="Verwijderen"
            aria-label={`${item.title} verwijderen`}
          >
            <i className="fa-solid fa-trash" aria-hidden="true" />
          </button>
        </div>
        <div className="bood-foot">
          <div className="bood-sum">
            {total > 0 && <span className="bood-price">{fmtEuro(total)}</span>}
            {name && (
              <span className="bood-who" title={item.assigneeId === currentUserId ? undefined : name}>
                Voor {item.assigneeId === currentUserId ? "jou" : name}
              </span>
            )}
          </div>
          <button
            type="button"
            className="bood-check"
            onClick={() => toggleDone(item)}
            title={item.done ? "Terugzetten naar open (uitgave wordt verwijderd)" : "Afvinken (komt bij Uitgaven)"}
            aria-pressed={item.done}
            aria-label={`${item.title} ${item.done ? "terugzetten naar open" : "afvinken"}`}
          >
            <i className="fa-solid fa-check" aria-hidden="true" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="oogst-wrap bood-page">
      <div className="oogst-head">
        <div>
          <h1 className="oogst-title">Boodschappen</h1>
          <p className="oogst-sub">Plak een productlink en haal titel, prijs en afbeelding automatisch op.</p>
        </div>
        <button className="oogst-add" onClick={openNew}>
          + Product toevoegen
        </button>
      </div>

      <div className="oogst-stats">
        <div className="oogst-stat oogst-stat-hero">
          <div className="oogst-stat-label">Open</div>
          <div className="oogst-stat-value">{openCount}</div>
        </div>
        <div className="oogst-stat">
          <div className="oogst-stat-label">Afgevinkt</div>
          <div className="oogst-stat-value">{doneCount}</div>
        </div>
        <div className="oogst-stat">
          <div className="oogst-stat-label">Verwacht totaal</div>
          <div className="oogst-stat-value">{fmtEuro(totalOpen)}</div>
        </div>
      </div>

      <ShoppingFormModal
        mounted={sheet.mounted}
        open={sheet.open}
        edit={editEntry}
        members={members}
        currentUserId={currentUserId}
        onClose={closeForm}
        onSave={saveForm}
      />

      <div className="bood-toolbar">
        <label className="oogst-search-label bood-search">
          <i className="fa-solid fa-magnifying-glass" />
          <input
            className="oogst-search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Zoek product…"
            aria-label="Zoek product"
          />
        </label>
        <div className="bood-filters">
        {usedCats.length > 0 && (
          <div className="bood-catfilter">
            <CategoryDropdown
              id="bood-catfilter"
              noIcons
              categories={filterCats}
              value={catFilter}
              onChange={setCatFilter}
            />
          </div>
        )}
        <div className="bood-statusfilter">
          <CategoryDropdown
            id="bood-statusfilter"
            noIcons
            categories={statusOptions}
            value={filter}
            onChange={(key) => setFilter(key as "all" | "open" | "done")}
          />
        </div>
        {members.length > 1 && (
        <div className="bood-statusfilter">
          <CategoryDropdown
            id="bood-memberfilter"
            noIcons
            categories={memberOptions}
            value={memberFilter}
            onChange={setMemberFilter}
          />
        </div>
        )}
        </div>
      </div>

      {filtered.length === 0 && (
        <div className="oogst-card oogst-empty">
          <i className="fa-solid fa-cart-shopping" />
          <p>
            Nog niets op de lijst. Voeg hierboven een product toe, plak er een linkje bij en vink af wat je al
            hebt.
          </p>
        </div>
      )}

      {/* Eén grid en één array voor beide groepen: zo blijft een kaart bestaan bij het
          afvinken en kan hij vloeiend naar zijn nieuwe plek schuiven. */}
      <div className="bood-list" ref={gridRef}>
        {[
          ...openItems.map(renderCard),
          doneItems.length > 0 && (
            <h2 key="done-head" data-flip="done-head" className="bood-group">
              Afgevinkt
            </h2>
          ),
          ...doneItems.map(renderCard),
        ]}
      </div>

      <ConfirmModal
        open={pendingDelete !== null}
        title="Product verwijderen?"
        message={
          pendingDelete ? (
            <>
              Weet je zeker dat je <strong>{pendingDelete.title}</strong> van de boodschappenlijst wilt
              verwijderen? Dit kan niet ongedaan worden gemaakt.
            </>
          ) : (
            ""
          )
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) onRemove(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
