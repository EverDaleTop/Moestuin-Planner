export type ElementType = "bed" | "path" | "veld" | "object";

/** Keys of the special garden objects (benches, fences, …). See src/gardenObjects.ts. */
export type GardenObjectKey =
  | "bench"
  | "pole"
  | "storage"
  | "gaas"
  | "compost-heap"
  | "compost-bin"
  | "water-barrel";

/** One endpoint of a gaas ("net") line. It spans between two anchors which are
 *  either pinned to a pole (by element id) or free-floating world points. */
export interface GaasPin {
  poleId?: string;
  x: number;
  y: number;
}

export interface GaasData {
  a: GaasPin;
  b: GaasPin;
}

/** Some objects (poles) are round and sized by their radius. */
export type GardenObjectShape = "rect" | "circle";

/** Active editor tool.
 *  - "select": select, move & resize elements; click empty canvas to deselect.
 *  - "move": pan the canvas; drag anywhere to move around without touching the selection.
 *  - "frame": drag out a rectangle on the canvas to create a new bed/path.
 *  - "gaas": draw a mesh line on the canvas between two points (or poles).
 *  Holding Space temporarily acts as the "move" tool from any tool. */
export type EditorTool = "select" | "move" | "frame" | "gaas" | "crop";

export interface Crop {
  id: string;
  /** crop name, e.g. "Sla" */
  name: string;
  /** variety/cultivar, e.g. "Sparta" — shown as "Sla · Sparta" */
  variety?: string;
  color: string;
  /** centres between rows in metres */
  rowSpacing: number;
  /** spacing between plants in a row in metres */
  plantSpacing: number;
  /** recommended sowing window, e.g. "apr–jun" */
  sowWindow?: string;
  /** structured sowing window as months 1–12; may wrap the year (e.g. 9 → 2) */
  sowStart?: number;
  sowEnd?: number;
  /** days between sowing and harvest; used to plan the harvest window when no
   *  explicit harvest window is known */
  daysToHarvest?: number;
  /** explicit harvest window (months 1–12), e.g. taken from the seed packet */
  harvestStart?: number;
  harvestEnd?: number;
  notes?: string;
  /** flat icon key for this crop, see src/cropIcons.ts */
  icon?: string;
  /** laatste wijziging (ms sinds epoch): bepaalt wie wint bij gelijktijdig bewerken */
  updatedAt?: number;
}

/** Verwijderde items per tuin, met het moment van verwijderen. Zo weet een
 *  samenvoeging (merge) of een ontbrekend item echt verwijderd is, of dat de
 *  andere kant het gewoon nog niet gezien had (dan mag het nooit terugkomen
 *  als "verwijderd" en nooit zomaar herrijzen als "nieuw"). */
export interface GardenTombstones {
  elements: Record<string, number>;
  /** verwijderde gewas-stukjes (instanceId) binnen bedden */
  crops: Record<string, number>;
  /** verwijderde gewassen uit de gewassenlijst van deze tuin */
  catalog: Record<string, number>;
  harvests: Record<string, number>;
  sowings: Record<string, number>;
  expenses: Record<string, number>;
  incomes: Record<string, number>;
  shopping: Record<string, number>;
  todos: Record<string, number>;
}

/** A logged sowing ("gezaaid"): what was sown and when. */
export interface SowingEntry {
  id: string;
  /** link with the catalog when known */
  cropId?: string;
  /** crop name as free text, like HarvestEntry */
  cropName: string;
  /** sowing date as yyyy-mm-dd */
  date: string;
  note?: string;
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

/** A crop instance planted in a bed. */
export interface CropAssignment {
  instanceId: string;
  cropId: string;
  /** number of parallel rows inside the bed */
  rows: number;
  /** optional override, defaults to the crop's rowSpacing */
  rowSpacing?: number;
  /** optional override, snapshotted from the crop at add time */
  plantSpacing?: number;
  /** optional column count override for the grid */
  cols?: number;
  /** inset from the area edges, in metres */
  padding?: number;
  /**
   * Sub-region the planting occupies, in metres relative to the bed's top-left
   * corner. When absent the planting fills the whole bed.
   */
  area?: { x: number; y: number; w: number; h: number };
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

export interface GardenElement {
  id: string;
  type: ElementType;
  label: string;
  /** object kind, only when `type === "object"` */
  object?: GardenObjectKey;
  /** "circle" renders a round footprint (poles); width/height stay equal (2×radius) */
  shape?: GardenObjectShape;
  /** only for `object === "gaas"`: the two anchors the line spans */
  gaas?: GaasData;
  /** position on the canvas (px) */
  x: number;
  y: number;
  /** dimensions in metres (metric system) */
  widthM: number;
  heightM: number;
  color: string;
  /** only meaningful for beds */
  crops: CropAssignment[];
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

export interface HarvestEntry {
  id: string;
  /** Gewasnaam als vrije tekst, zoals de gebruiker die zelf intikt. */
  cropName: string;
  /** Optionele koppeling met de catalogus; alleen nog aanwezig bij oudere regels. */
  cropId?: string;
  quantity: number;
  date: string;
  pricePerKg: number;
  isOrganic: boolean;
  /** productlink van dezelfde oogst in een supermarkt, voor de besparingvergelijking */
  productUrl?: string;
  /** prijs van die verpakking, zoals opgehaald van de productlink */
  storePrice?: number;
  /** gewicht van die verpakking in kg (supermarkten verkopen per verpakking) */
  storeWeightKg?: number;
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  date: string;
  /** automatisch aangemaakt vanuit een afgevinkt boodschap-item */
  shoppingItemId?: string;
  /** gekozen categorie, zie src/expenseCategories.ts */
  category?: string;
  /** user id van de deelnemer voor wie deze uitgave is (optioneel) */
  assigneeId?: string;
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

/** Geld dat binnenkomt, bv. verkoop van oogst of plantjes. */
export interface Income {
  id: string;
  description: string;
  amount: number;
  date: string;
  /** gekozen categorie, zie src/expenseCategories.ts (INCOME_CATEGORIES) */
  category?: string;
  /** user id van de deelnemer voor wie deze inkomst is (optioneel) */
  assigneeId?: string;
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

export interface ShoppingItem {
  id: string;
  title: string;
  /** optionele productlink (webshop) */
  url?: string;
  /** aantal, bv. "2x" of "3 zakken" */
  quantity?: string;
  /** richtprijs per stuk / totaal */
  price?: number;
  /** automatisch opgehaalde productafbeelding (og:image) */
  imageUrl?: string;
  /** herkende webshop (temu, aliexpress, bol.com, …) */
  source?: string;
  /** gekozen categorie, zie src/expenseCategories.ts */
  category?: string;
  note?: string;
  done: boolean;
  /** user id van de deelnemer voor wie dit product is (optioneel) */
  assigneeId?: string;
  createdAt: number;
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

/** Een tuinklusje: wat moet er gebeuren, optioneel bij welke bedden/velden. */
export interface TodoItem {
  id: string;
  title: string;
  done: boolean;
  /** optioneel gekoppelde bedden/velden (element-ids van de tuin) */
  elementIds?: string[];
  priority?: "low" | "normal" | "high";
  createdBy?: string;
  note?: string;
  createdAt: number;
  /** laatste wijziging (ms sinds epoch) */
  updatedAt?: number;
}

export interface Garden {
  id: string;
  name: string;
  createdAt: number;
  elements: GardenElement[];
  /** gewassenlijst van déze tuin; standaard gevuld met de algemene lijst */
  cropCatalog?: Crop[];
  /** tot welke versie van de standaardlijst deze tuin is aangevuld (zie topUpCatalog) */
  catalogVersion?: number;
  harvests: HarvestEntry[];
  sowings: SowingEntry[];
  expenses: Expense[];
  incomes: Income[];
  shopping: ShoppingItem[];
  todos: TodoItem[];
  /** user id of the garden's owner; only the owner can share/delete */
  ownerId: string;
  /** user ids that may view & edit this garden */
  sharedWith: string[];
  /** secret invite token embedded in the share URL; joining requires it */
  inviteToken: string;
  /** laatste wijziging van de tuinnaam/meta (ms sinds epoch) */
  updatedAt?: number;
  /** verwijderde items: zo herrijzen ze nooit meer en wist een delete nooit andermans werk */
  deleted?: GardenTombstones;
}

export interface User {
  id: string;
  username: string;
  createdAt: number;
  /** false bij OAuth-accounts (Google) zonder wachtwoord */
  hasPassword?: boolean;
}

export interface AppData {
  gardens: Garden[];
}