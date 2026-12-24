import { useEffect, useMemo, useState } from "react";
import type { Crop, GardenElement, TodoItem } from "./types";
import { useCollapseForm } from "./useCollapseForm";
import { useFlip } from "./useFlip";
import { distinctNames } from "./elementNames";
import { ConfirmModal } from "./ConfirmModal";
import { SheetModal } from "./SheetModal";
import { CategoryDropdown } from "./CategoryDropdown";
import { inspectorElementInVeld } from "./Inspector";

interface Props {
  items: TodoItem[];
  elements: GardenElement[];
  catalog: Crop[];
  userNames: Record<string, string>;
  currentUserId?: string;
  onAdd: (entry: Omit<TodoItem, "id" | "createdAt" | "done" | "createdBy">) => void;
  onUpdate: (id: string, patch: Partial<TodoItem>) => void;
  onRemove: (id: string) => void;
  onLocateElement: (elementId: string) => void;
}

const PRIORITIES = [
  { key: "low", label: "Laag" },
  { key: "normal", label: "Normaal" },
  { key: "high", label: "Hoog" },
] as const;

type Priority = (typeof PRIORITIES)[number]["key"];

const PRIO_WEIGHT: Record<Priority, number> = { high: 0, normal: 1, low: 2 };

const STATUS_OPTIONS = [
  { key: "all", label: "Alles", icon: "fa-layer-group", tone: "grey" as const },
  { key: "open", label: "Open", icon: "fa-circle-dot", tone: "green" as const },
  { key: "done", label: "Afgevinkt", icon: "fa-check", tone: "cyan" as const },
];

export function TodoListView({
  items,
  elements,
  catalog,
  userNames,
  currentUserId,
  onAdd,
  onUpdate,
  onRemove,
  onLocateElement,
}: Props) {
  const sheet = useCollapseForm();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TodoItem | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [priority, setPriority] = useState<Priority>("normal");

  const fields = useMemo(
    () =>
      elements
        .filter((e) => e.type === "bed" || e.type === "veld")
        .slice()
        .sort((a, b) => a.label.localeCompare(b.label, "nl")),
    [elements]
  );
  /** Bedden per veld, zodat je in het formulier ziet welk bed waar ligt. */
  const fieldGroups = useMemo(() => {
    const velden = fields.filter((f) => f.type === "veld");
    const groups = velden.map((veld) => ({ key: veld.id, veld, beds: [] as GardenElement[] }));
    const loose: GardenElement[] = [];
    for (const bed of fields) {
      if (bed.type !== "bed") continue;
      const group = groups.find((g) => inspectorElementInVeld(bed, g.veld));
      (group?.beds ?? loose).push(bed);
    }
    return { groups, loose };
  }, [fields]);
  /** Weergavenaam per bed of veld; gelijknamige bedden in een veld zijn herkenbaar. */
  const fieldName = useMemo(
    () =>
      new Map([
        ...fields.map((f) => [f.id, f.label] as const),
        ...fieldGroups.groups.flatMap((g) => [...distinctNames(g.beds, catalog)]),
        ...distinctNames(fieldGroups.loose, catalog),
      ]),
    [fields, fieldGroups, catalog]
  );
  const elementById = useMemo(() => new Map(elements.map((e) => [e.id, e])), [elements]);
  const cropNameById = useMemo(() => new Map(catalog.map((c) => [c.id, c.name])), [catalog]);

  const openCount = items.filter((i) => !i.done).length;
  const doneCount = items.filter((i) => i.done).length;
  const highCount = items.filter((i) => !i.done && (i.priority ?? "normal") === "high").length;

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    let list = [...items];
    if (filter === "open") list = list.filter((i) => !i.done);
    if (filter === "done") list = list.filter((i) => i.done);
    if (s) {
      list = list.filter(
        (i) =>
          i.title.toLowerCase().includes(s) ||
          (i.note ?? "").toLowerCase().includes(s) ||
          (i.elementIds ?? []).some((id) => (fieldName.get(id) ?? "").toLowerCase().includes(s))
      );
    }
    return list.sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      const pa = PRIO_WEIGHT[a.priority ?? "normal"];
      const pb = PRIO_WEIGHT[b.priority ?? "normal"];
      if (pa !== pb) return pa - pb;
      return b.createdAt - a.createdAt;
    });
  }, [items, q, filter, fieldName]);

  const resetForm = () => {
    setTitle("");
    setNote("");
    setPicked([]);
    setPriority("normal");
    setEditingId(null);
  };

  // Velden pas leegmaken als de sheet echt dicht is, zodat de sluit-animatie
  // niet met een leeg formulier te zien is.
  useEffect(() => {
    if (!sheet.mounted) resetForm();
  }, [sheet.mounted]);

  const openNew = () => {
    resetForm();
    sheet.openForm();
  };

  const startEdit = (item: TodoItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setNote(item.note ?? "");
    setPicked((item.elementIds ?? []).filter((id) => fieldName.has(id)));
    setPriority(item.priority ?? "normal");
    sheet.openForm();
  };

  const closeForm = () => {
    sheet.closeForm();
  };

  /** Verwijderen zit in het bewerkvenster: eerst dat sluiten, dan bevestigen. */
  const askDelete = () => {
    setPendingDelete(items.find((i) => i.id === editingId) ?? null);
    closeForm();
  };

  const togglePicked = (id: string) => {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const renderPick = (f: GardenElement, isVeld = false) => (
    <button
      key={f.id}
      type="button"
      className={`task-pick${isVeld ? " is-veld" : ""}${picked.includes(f.id) ? " is-active" : ""}`}
      onClick={() => togglePicked(f.id)}
      aria-pressed={picked.includes(f.id)}
    >
      {fieldName.get(f.id) ?? f.label}
    </button>
  );

  const canSave = title.trim().length > 0;

  const submit = () => {
    if (!canSave) return;
    const payload = {
      title: title.trim(),
      note: note.trim() || undefined,
      elementIds: picked.length > 0 ? [...picked] : undefined,
      priority,
    };
    if (editingId) onUpdate(editingId, payload);
    else onAdd(payload);
    closeForm();
  };

  const openItems = filtered.filter((i) => !i.done);
  const doneItems = filtered.filter((i) => i.done);
  const listRef = useFlip<HTMLDivElement>(
    `${openItems.map((i) => i.id).join()}|${doneItems.map((i) => i.id).join()}`
  );

  const renderPlace = (id: string) => {
    const el = elementById.get(id);
    const label = fieldName.get(id) ?? "";
    const veld =
      el?.type === "bed"
        ? elements.find((v) => v.type === "veld" && v.id !== el.id && inspectorElementInVeld(el, v))
        : undefined;
    const crops = [
      ...new Set((el?.crops ?? []).map((c) => cropNameById.get(c.cropId)).filter((n): n is string => !!n)),
    ];
    const where = veld ? `${label}, ${veld.label}` : label;
    return (
      <button
        key={id}
        type="button"
        className="task-place"
        onClick={() => onLocateElement(id)}
        title={`Toon in de tuin${crops.length > 0 ? ` (${crops.join(", ")})` : ""}`}
        aria-label={`Toon ${where} in de tuin`}
      >
        <i className="fa-solid fa-location-dot" aria-hidden="true" />
        <span>{where}</span>
      </button>
    );
  };

  const renderTask = (item: TodoItem) => {
    const linked = (item.elementIds ?? []).filter((id) => fieldName.has(id));
    const prio = item.priority ?? "normal";
    // Alleen melden als iemand anders de taak heeft toegevoegd.
    const author =
      item.createdBy && item.createdBy !== currentUserId ? userNames[item.createdBy] : undefined;
    return (
      <article key={item.id} data-flip={item.id} className={`bood-card task-card${item.done ? " is-done" : ""}`}>
        <button
          type="button"
          className="bood-check"
          onClick={() => onUpdate(item.id, { done: !item.done })}
          title={item.done ? "Terugzetten naar open" : "Afvinken"}
          aria-pressed={item.done}
          aria-label={`${item.title} ${item.done ? "terugzetten naar open" : "afvinken"}`}
        >
          <i className="fa-solid fa-check" aria-hidden="true" />
        </button>
        <div className="task-body">
          <button
            type="button"
            className="bood-main task-main"
            onClick={() => startEdit(item)}
            aria-label={`${item.title} bewerken`}
          >
            <span className="task-title">{item.title}</span>
            {item.note && <span className="task-note">{item.note}</span>}
          </button>
          {(linked.length > 0 || author) && (
            <div className="task-meta">
              {linked.map(renderPlace)}
              {author && <span>Toegevoegd door {author}</span>}
            </div>
          )}
        </div>
        {!item.done && prio !== "normal" && (
          <span className={`task-prio task-prio-${prio}`}>
            <i className={`fa-solid ${prio === "high" ? "fa-arrow-up" : "fa-arrow-down"}`} aria-hidden="true" />
            {prio === "high" ? "Hoog" : "Laag"}
          </span>
        )}
      </article>
    );
  };

  return (
    <div className="oogst-wrap todo-page">
      <div className="oogst-head">
        <div>
          <h1 className="oogst-title">Taken</h1>
          <p className="oogst-sub">
            Wat moet er in deze tuin gebeuren? Koppel een klus optioneel aan een bed of veld.
          </p>
        </div>
        <button className="oogst-add" onClick={openNew}>
          + Taak toevoegen
        </button>
      </div>

      <div className="oogst-stats">
        <div className="oogst-stat oogst-stat-hero">
          <div className="oogst-stat-label">Open</div>
          <div className="oogst-stat-value">{openCount}</div>
        </div>
        <div className="oogst-stat">
          <div className="oogst-stat-label">Hoge prioriteit</div>
          <div className="oogst-stat-value">{highCount}</div>
        </div>
        <div className="oogst-stat">
          <div className="oogst-stat-label">Afgevinkt</div>
          <div className="oogst-stat-value">{doneCount}</div>
        </div>
      </div>

      <SheetModal
        mounted={sheet.mounted}
        open={sheet.open}
        onClose={closeForm}
        className="crop-modal"
        ariaLabel={editingId ? "Taak bewerken" : "Nieuwe taak"}
        resetKey={editingId}
      >
        <div className="sow-modal-head">
          <h3>
            <i className="fa-solid fa-list-check" aria-hidden="true" />{" "}
            {editingId ? "Taak bewerken" : "Nieuwe taak"}
          </h3>
          <button type="button" className="sow-modal-close" onClick={closeForm} aria-label="Sluiten">
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <div className="sow-modal-body">
          <div className="bood-form-grid">
            <div className="shop-form-field shop-form-field-wide">
              <label htmlFor="todo-title">Taak</label>
              <input
                id="todo-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submit()}
                placeholder="Bijv. Bed 1 wieden"
              />
            </div>
            <div className="shop-form-field shop-form-field-wide">
              <label htmlFor="todo-note">Notitie (optioneel)</label>
              <input
                id="todo-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Bijv. eerst compost halen"
              />
            </div>
            <div className="shop-form-field shop-form-field-wide">
              <label>Prioriteit</label>
              <div className="task-segment" role="group" aria-label="Prioriteit">
                {PRIORITIES.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className={`task-pick${priority === p.key ? " is-active" : ""}`}
                    onClick={() => setPriority(p.key)}
                    aria-pressed={priority === p.key}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            {fields.length > 0 && (
              <div className="shop-form-field shop-form-field-wide">
                <label>Bedden en velden (optioneel)</label>
                <div className="task-fields">
                  {fieldGroups.groups.map((g) => (
                    <div key={g.key} className="task-field-group" role="group" aria-label={g.veld.label}>
                      {renderPick(g.veld, true)}
                      {g.beds.map((bed) => renderPick(bed))}
                    </div>
                  ))}
                  {fieldGroups.loose.length > 0 && (
                    <div className="task-field-group" role="group" aria-label="Losse bedden">
                      {fieldGroups.loose.map((bed) => renderPick(bed))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="crop-modal-actions">
          {editingId && (
            <button type="button" className="btn-ghost shop-form-delete" onClick={askDelete}>
              Verwijderen
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={closeForm}>
            Annuleren
          </button>
          <button type="button" className="btn-primary" disabled={!canSave} onClick={submit}>
            <i className="fa-solid fa-check" />{" "}
            {editingId ? "Wijziging opslaan" : "Toevoegen aan lijst"}
          </button>
        </div>
      </SheetModal>

      <div className="bood-toolbar">
        <label className="oogst-search-label bood-search">
          <i className="fa-solid fa-magnifying-glass" />
          <input
            className="oogst-search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Zoek taak of bed…"
            aria-label="Zoek taak"
          />
        </label>
        <div className="bood-filters">
          <div className="bood-statusfilter">
            <CategoryDropdown
              id="todo-status"
              noIcons
              categories={STATUS_OPTIONS}
              value={filter}
              onChange={(key) => setFilter(key as "all" | "open" | "done")}
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 && (
        <div className="oogst-card oogst-empty">
          <i className="fa-solid fa-list-check" />
          <p>
            {items.length > 0
              ? "Geen taken gevonden met deze zoekterm of dit filter."
              : "Nog geen taken. Voeg hierboven toe wat er moet gebeuren in deze tuin."}
          </p>
        </div>
      )}

      {/* Eén array voor beide groepen, zodat een taak bij het afvinken
          vloeiend naar zijn nieuwe plek schuift. */}
      <div className="task-list" ref={listRef}>
        {[
          ...openItems.map(renderTask),
          doneItems.length > 0 && (
            <h2 key="done-head" data-flip="done-head" className="bood-group">
              Afgevinkt
            </h2>
          ),
          ...doneItems.map(renderTask),
        ]}
      </div>

      <ConfirmModal
        open={pendingDelete !== null}
        title="Taak verwijderen?"
        message={
          pendingDelete ? (
            <>
              Weet je zeker dat je <strong>{pendingDelete.title}</strong> wilt verwijderen? Dit kan niet
              ongedaan worden gemaakt.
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
