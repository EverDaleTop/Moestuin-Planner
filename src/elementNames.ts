import type { Crop, GardenElement } from "./types";

/**
 * Namen voor in een lijst. Hebben meerdere bedden dezelfde naam, dan komen hun
 * gewassen erachter ("Bed 14 (Ui, Prei)"); is dat ook gelijk, dan een nummer
 * van boven naar beneden in de tuin.
 */
export function distinctNames(elements: GardenElement[], catalog: Crop[]): Map<string, string> {
  const cropName = new Map(catalog.map((c) => [c.id, c.name]));
  const names = new Map(elements.map((e) => [e.id, e.label]));

  const sameName = () => {
    const groups = new Map<string, GardenElement[]>();
    for (const e of elements) {
      const name = names.get(e.id) ?? "";
      if (e.type !== "bed" || !name) continue;
      const key = name.trim().toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), e]);
    }
    return [...groups.values()].filter((g) => g.length > 1);
  };

  for (const group of sameName()) {
    for (const e of group) {
      const crops = [...new Set(e.crops.map((c) => cropName.get(c.cropId)).filter((n) => !!n))];
      const shown = crops.slice(0, 2).join(", ");
      const rest = crops.length > 2 ? ` +${crops.length - 2}` : "";
      names.set(e.id, `${e.label.trim()} (${shown ? shown + rest : "leeg"})`);
    }
  }
  for (const group of sameName()) {
    group
      .slice()
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .forEach((e, i) => names.set(e.id, `${names.get(e.id)} ${i + 1}`));
  }
  return names;
}

/** Eerste vrije "Bed 7" vanaf een gewenst nummer. */
export function freeLabel(prefix: string, from: number, taken: Iterable<string>): string {
  const used = new Set([...taken].map((l) => l.trim().toLowerCase()));
  let n = Math.max(1, from);
  while (used.has(`${prefix} ${n}`.toLowerCase())) n++;
  return `${prefix} ${n}`;
}
