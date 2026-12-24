import { useMemo, useState } from "react";
import type { Crop, SowingEntry } from "./types";
import { cropLabel } from "./cropIcons";
import { CropGlyph } from "./CropIconPicker";
import {
  MONTHS_SHORT,
  MONTHS_LONG,
  sowWindowOf,
  harvestWindowOf,
  monthInWindow,
  sowableInMonth,
  windowText,
} from "./sowing";
import { useCollapseForm } from "./useCollapseForm";
import { SowLogModal } from "./SowLogModal";
import { ConfirmModal } from "./ConfirmModal";
import { CategoryDropdown } from "./CategoryDropdown";

/** Gewassen op alfabet (nl), met het ras als tiebreaker. */
const byCropName = (a: Crop, b: Crop) =>
  a.name.localeCompare(b.name, "nl", { sensitivity: "base" }) ||
  (a.variety ?? "").localeCompare(b.variety ?? "", "nl", { sensitivity: "base" });

/**
 * Splits een venster in één of twee balken: een venster dat het jaar rond
 * gaat (bv. okt–feb) past niet in één grid-balk en wordt in tweeën geknipt.
 */
const barSpans = (w: { start: number; end: number } | null): { start: number; end: number }[] => {
  if (!w) return [];
  if (w.start <= w.end) return [w];
  return [
    { start: w.start, end: 12 },
    { start: 1, end: w.end },
  ];
};

interface Props {
  catalog: Crop[];
  sowings: SowingEntry[];
  
  plantedCropIds: Set<string>;
  
  veldScopes?: { id: string; name: string; cropIds: string[] }[];
  onAddSowing: (entry: Omit<SowingEntry, "id">) => void;
  onUpdateSowing: (sId: string, patch: Partial<SowingEntry>) => void;
  onRemoveSowing: (sId: string) => void;
  
  onLocateCrop: (cropId: string) => void;
  
  unresolvedPlantings?: number;
}


const VELD_PREFIX = "veld:";


function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}


function fmtDayShort(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  const thisYear = new Date().getFullYear();
  return new Date(y, m - 1, d).toLocaleDateString("nl-NL", {
    day: "numeric",
    month: "short",
    ...(y === thisYear ? {} : { year: "numeric" }),
  });
}

export function CalendarView({
  catalog,
  sowings,
  plantedCropIds,
  veldScopes,
  onAddSowing,
  onUpdateSowing,
  onRemoveSowing,
  onLocateCrop,
  unresolvedPlantings = 0,
}: Props) {
  const [q, setQ] = useState("");
  const [scopeKey, setScopeKey] = useState<string>("planted");
  

  const [pendingDelete, setPendingDelete] = useState<SowingEntry | null>(null);
  /** null = nieuw loggen, anders de log die open staat */
  const [editing, setEditing] = useState<SowingEntry | null>(null);
  const form = useCollapseForm();
  const [pickCrop, setPickCrop] = useState("");
  const [pickDate, setPickDate] = useState(todayLocal);
  const [pickNote, setPickNote] = useState("");

  const now = useMemo(() => new Date(), []);
  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  const sowNow = useMemo(() => sowableInMonth(catalog, month), [catalog, month]);
  
  
  
  
  const sownKeys = useMemo(() => {
    const set = new Set<string>();
    for (const s of sowings) {
      if (s.cropId) set.add(s.cropId);
      const n = s.cropName.trim().toLowerCase();
      if (n) set.add(`naam:${n}`);
    }
    return set;
  }, [sowings]);
  
  const plantedKeys = useMemo(() => {
    const set = new Set<string>(plantedCropIds);
    for (const c of catalog) {
      if (plantedCropIds.has(c.id)) {
        const n = c.name.trim().toLowerCase();
        if (n) set.add(`naam:${n}`);
      }
    }
    return set;
  }, [plantedCropIds, catalog]);
  const isPlanted = (c: Crop) =>
    plantedKeys.has(c.id) ||
    plantedKeys.has(`naam:${c.name.trim().toLowerCase()}`);
  const harvestOnly = useMemo(
    () =>
      catalog.filter((c) => {
        const h = harvestWindowOf(c);
        if (h === null || !monthInWindow(month, h.start, h.end)) return false;
        if (sowWindowOf(c) && monthInWindow(month, sowWindowOf(c)!.start, sowWindowOf(c)!.end)) return false;
        return (
          isPlanted(c) ||
          sownKeys.has(c.id) ||
          sownKeys.has(`naam:${c.name.trim().toLowerCase()}`)
        );
      }).sort(byCropName),
    
    [catalog, month, sownKeys, plantedKeys]
  );

  const withWindow = useMemo(
    () => catalog.filter((c) => sowWindowOf(c) !== null),
    [catalog]
  );

  
  const plantedAll = useMemo(() => {
    const withW: Crop[] = [];
    const withoutW: Crop[] = [];
    for (const c of catalog) {
      if (!isPlanted(c)) continue;
      (sowWindowOf(c) ? withW : withoutW).push(c);
    }
    return [...withW, ...withoutW];
    
  }, [catalog, plantedKeys]);

  
  const veldScope = useMemo(
    () =>
      scopeKey.startsWith(VELD_PREFIX)
        ? ((veldScopes ?? []).find((v) => `${VELD_PREFIX}${v.id}` === scopeKey) ?? null)
        : null,
    [veldScopes, scopeKey]
  );
  const veldKeys = useMemo(() => {
    if (!veldScope) return null;
    const set = new Set<string>(veldScope.cropIds);
    for (const c of catalog) {
      if (veldScope.cropIds.includes(c.id)) {
        const n = c.name.trim().toLowerCase();
        if (n) set.add(`naam:${n}`);
      }
    }
    return set;
  }, [veldScope, catalog]);
  const scoped = useMemo(() => {
    if (scopeKey === "catalog") return withWindow;
    if (!veldScope || !veldKeys) return plantedAll;
    return plantedAll.filter(
      (c) => veldKeys.has(c.id) || veldKeys.has(`naam:${c.name.trim().toLowerCase()}`)
    );
  }, [plantedAll, withWindow, scopeKey, veldScope, veldKeys]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = !s ? scoped : scoped.filter((c) => c.name.toLowerCase().includes(s));
    return [...list].sort(byCropName);
  }, [scoped, q]);

  const sortedSowings = useMemo(
    () => sowings.slice().sort((a, b) => b.date.localeCompare(a.date)),
    [sowings]
  );

  const sownThisYear = sowings.filter((s) => s.date.startsWith(`${year}-`)).length;
  const scopeOptions = [
    { key: "planted", label: `In tuin (${plantedAll.length})` },
    ...(veldScopes ?? []).map((v) => ({
      key: `${VELD_PREFIX}${v.id}`,
      label: `${v.name} (${v.cropIds.length})`,
    })),
    { key: "catalog", label: `Alle gewassen (${withWindow.length})` },
  ].map((o) => ({ ...o, icon: "", tone: "" }));

  const cropOf = (s: SowingEntry) =>
    catalog.find((c) => c.id === s.cropId) ??
    catalog.find((c) => c.name.trim().toLowerCase() === s.cropName.trim().toLowerCase());

  const startAdd = (cropId: string) => {
    setEditing(null);
    setPickCrop(cropId);
    setPickDate(todayLocal());
    setPickNote("");
    form.openForm();
  };

  const startEdit = (s: SowingEntry) => {
    setEditing(s);
    // staat het gewas niet meer in de lijst, dan blijft de oude naam staan
    setPickCrop(cropOf(s)?.id ?? s.cropName);
    setPickDate(s.date);
    setPickNote(s.note ?? "");
    form.openForm();
  };

  const submit = () => {
    if (!pickDate) return;
    const note = pickNote.trim() || undefined;
    const picked = catalog.find((c) => c.id === pickCrop);
    if (editing) {
      const changed = picked && picked.id !== cropOf(editing)?.id;
      onUpdateSowing(editing.id, {
        date: pickDate,
        note,
        ...(changed ? { cropId: picked.id, cropName: cropLabel(picked) } : {}),
      });
    } else {
      const crop = picked ?? catalog[0];
      if (!crop) return;
      onAddSowing({ cropId: crop.id, cropName: cropLabel(crop), date: pickDate, note });
    }
    form.closeForm();
  };

  const askDelete = () => {
    setPendingDelete(editing);
    form.closeForm();
  };

  return (
    <div className="oogst-wrap">
      <div className="oogst-head">
        <div>
          <h1 className="oogst-title">Zaaikalender</h1>
          <p className="oogst-sub">Wanneer je zaait en oogst, en wat je al gezaaid hebt.</p>
        </div>
        <button className="oogst-add" onClick={() => startAdd("")}>
          + Zaaien loggen
        </button>
      </div>

      <div className="oogst-stats">
        <div className="oogst-stat oogst-stat-hero">
          <div className="oogst-stat-label">Oogsten in {MONTHS_LONG[month - 1]}</div>
          <div className="oogst-stat-value">{harvestOnly.length}</div>
        </div>
        <div className="oogst-stat">
          <div className="oogst-stat-label">Zaaien in {MONTHS_LONG[month - 1]}</div>
          <div className="oogst-stat-value">{sowNow.length}</div>
        </div>
        <div className="oogst-stat">
          <div className="oogst-stat-label">Gezaaid in {year}</div>
          <div className="oogst-stat-value">{sownThisYear}</div>
        </div>
      </div>

      <SowLogModal
        mounted={form.mounted}
        open={form.open}
        editing={editing !== null}
        catalog={catalog}
        pickCrop={pickCrop}
        pickDate={pickDate}
        pickNote={pickNote}
        onPickCrop={setPickCrop}
        onPickDate={setPickDate}
        onPickNote={setPickNote}
        onSubmit={submit}
        onDelete={askDelete}
        onClose={form.closeForm}
      />

      {harvestOnly.length > 0 && (
        <section className="hv-panel cal-block">
          <h2 className="hv-title">Nu te oogsten</h2>
          <ul className="cal-now">
            {harvestOnly.map((c) => (
              <li key={c.id}>
                <CropGlyph iconKey={c.icon} cropName={c.name} />
                <span>
                  <strong>{cropLabel(c)}</strong>
                  {windowText(harvestWindowOf(c)!)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="hv-panel cal-block">
        <div className="exp-panel-head">
          <h2 className="hv-title">Jaaroverzicht {year}</h2>
          <div className="exp-key">
            <span>
              <i className="cal-key-sow" /> Zaaien
            </span>
            <span>
              <i className="cal-key-harvest" /> Oogsten
            </span>
          </div>
        </div>

        <div className="bood-toolbar">
          <label className="oogst-search-label bood-search">
            <i className="fa-solid fa-magnifying-glass" />
            <input
              className="oogst-search-input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Zoek gewas…"
              aria-label="Zoek gewas"
            />
          </label>
          <div className="bood-filters">
            <div className="cal-scope">
              <CategoryDropdown
                id="cal-scope"
                noIcons
                categories={scopeOptions}
                value={scopeKey}
                onChange={setScopeKey}
              />
            </div>
          </div>
        </div>

        {scopeKey === "planted" && unresolvedPlantings > 0 && (
          <p className="exp-none">
            Er {unresolvedPlantings === 1 ? "staat 1 stuk" : `staan ${unresolvedPlantings} stukken`} op
            de canvas waarvan het gewas niet meer in de database staat. Plant{" "}
            {unresolvedPlantings === 1 ? "het" : "ze"} opnieuw vanuit de gewassenlijst.
          </p>
        )}

        {filtered.length === 0 ? (
          <div className="cal-empty">
            <p>
              {withWindow.length === 0
                ? "Nog geen zaaiperiodes ingesteld. Dat doe je per gewas in de gewassenlijst."
                : scopeKey === "planted" && scoped.length === 0
                  ? "Er staat nog niets in de tuin."
                  : "Geen gewassen gevonden."}
            </p>
            {withWindow.length > 0 && scopeKey === "planted" && scoped.length === 0 && (
              <button type="button" className="btn-ghost" onClick={() => setScopeKey("catalog")}>
                Alle gewassen tonen
              </button>
            )}
          </div>
        ) : (
          <div className="cal-year">
            <div className="cal-month-head">
              <div />
              {MONTHS_SHORT.map((m, i) => (
                <div key={m} className={`mh${i + 1 === month ? " is-now" : ""}`}>
                  <span className="mh-full">{m}</span>
                  <span className="mh-abbr">{m[0]}</span>
                </div>
              ))}
            </div>
            {filtered.map((c) => {
              const sw = sowWindowOf(c);
              const hw = harvestWindowOf(c);
              return (
                <div key={c.id} className="row">
                  <span className="nm">
                    <button
                      type="button"
                      onClick={() => startAdd(c.id)}
                      title={`Zaaien loggen: ${cropLabel(c)}`}
                      className="nm-name"
                    >
                      <CropGlyph iconKey={c.icon} cropName={c.name} label={c.name} />
                      <span>{c.name}</span>
                    </button>
                    {isPlanted(c) && (
                      <button
                        type="button"
                        className="nm-goto"
                        title={`Toon ${cropLabel(c)} in tuin`}
                        aria-label={`Toon ${cropLabel(c)} in tuin`}
                        onClick={() => onLocateCrop(c.id)}
                      >
                        <i className="fa-solid fa-location-crosshairs" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                  <div className="cal-bars">
                    <div className="cal-now-col" style={{ gridColumn: month }} />
                    {barSpans(sw).map((s) => (
                      <div key={`s${s.start}-${s.end}`} className="z" title={`Zaaien: ${windowText(sw!)}`} style={{ gridColumn: `${s.start} / ${s.end + 1}` }} />
                    ))}
                    {barSpans(hw).map((s) => (
                      <div key={`o${s.start}-${s.end}`} className="o" title={`Oogsten: ${windowText(hw!)}`} style={{ gridColumn: `${s.start} / ${s.end + 1}` }} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="hv-panel cal-block">
        <h2 className="hv-title">Gezaaid</h2>
        {sortedSowings.length === 0 ? (
          <p className="exp-none">Nog niets gelogd. Klik op een gewas in het jaaroverzicht om te beginnen.</p>
        ) : (
          <table className="hv-table cal-log-table">
            <thead>
              <tr>
                <th scope="col">Gewas</th>
                <th scope="col" className="hv-col-date">Notitie</th>
                <th scope="col" className="hv-num">Datum</th>
              </tr>
            </thead>
            <tbody>
              {sortedSowings.map((s) => {
                const crop = cropOf(s);
                return (
                  <tr
                    key={s.id}
                    className="hv-row"
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest("button")) startEdit(s);
                    }}
                  >
                    <td>
                      <div className="hv-name">
                        <CropGlyph iconKey={crop?.icon} cropName={s.cropName} />
                        <div className="hv-name-text">
                          <button
                            type="button"
                            className="hv-name-btn"
                            onClick={() => startEdit(s)}
                            aria-label={`Zaailog van ${s.cropName} bewerken`}
                          >
                            {s.cropName}
                          </button>
                          {s.note && <span className="hv-name-date">{s.note}</span>}
                        </div>
                      </div>
                    </td>
                    <td className="hv-col-date">{s.note || "–"}</td>
                    <td className="hv-num hv-strong">{fmtDayShort(s.date)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <ConfirmModal
        open={pendingDelete !== null}
        title="Zaailog verwijderen?"
        message={
          pendingDelete ? (
            <>
              Weet je zeker dat je de zaailog van <strong>{pendingDelete.cropName}</strong> (
              {fmtDayShort(pendingDelete.date)}) wilt verwijderen? Dit kan niet ongedaan worden gemaakt.
            </>
          ) : (
            ""
          )
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) onRemoveSowing(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}

