/**
 * Updates voor gebruikers, te lezen op /updates.
 *
 * Nieuwe update? Zet hem bovenaan, met een eigen `id`. Iedereen die hem nog
 * niet heeft gezien, krijgt dan een stipje bij het gebruikersmenu.
 * Schrijf in gewone taal wat de gebruiker ervan merkt.
 */
export interface ChangelogEntry {
  /** Uniek en daarna niet meer wijzigen: hiermee onthouden we wat gezien is. */
  id: string;
  /** Datum als JJJJ-MM-DD. */
  date: string;
  title: string;
  /** Hooguit drie korte punten, elk een paar woorden. */
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    id: "2026-12-24-rustiger-ontwerp",
    date: "2026-12-24",
    title: "Rustiger ontwerp",
    changes: ["Nieuwe vormgeving op alle pagina's", "Tuin tekenen werkt beter"],
  },
  {
    id: "2026-11-20-google-en-taken",
    date: "2026-11-20",
    title: "Inloggen met Google",
    changes: ["Compactere taakkaarten", "Van taak direct naar het bed"],
  },
  {
    id: "2026-11-19-herinneringen",
    date: "2026-11-19",
    title: "Herinneringen",
    changes: ["Oogstplan als app installeren", "Tuin delen met één knop"],
  },
];

const SEEN_KEY = "mp_updates_seen";
/** Laat het gebruikersmenu weten dat het stipje weg mag. */
export const UPDATES_SEEN_EVENT = "oogstplan:updates-seen";

export function hasUnseenUpdates(): boolean {
  const latest = CHANGELOG[0];
  if (!latest) return false;
  try {
    return localStorage.getItem(SEEN_KEY) !== latest.id;
  } catch {
    // Zonder opslag kunnen we niets onthouden; dan liever geen blijvend stipje.
    return false;
  }
}

export function markUpdatesSeen(): void {
  const latest = CHANGELOG[0];
  if (!latest) return;
  try {
    localStorage.setItem(SEEN_KEY, latest.id);
  } catch {
    // opslag geblokkeerd of vol
  }
  window.dispatchEvent(new Event(UPDATES_SEEN_EVENT));
}

export function isUpdatesPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, "").toLowerCase() === "/updates";
}
