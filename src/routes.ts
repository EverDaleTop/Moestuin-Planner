import { legalPageFromPath, type LegalPageKind } from "./legalRoutes";
import { isUpdatesPath } from "./changelog";

/** Alle adressen van de app. De URL bepaalt welk scherm je ziet. */

export const EDITOR_TABS = [
  "canvas",
  "gewassen",
  "kalender",
  "oogst",
  "boodschappen",
  "taken",
  "uitgaven",
  "instellingen",
] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];

export type Route =
  | { kind: "home" }
  | { kind: "profile" }
  | { kind: "updates" }
  | { kind: "legal"; page: LegalPageKind }
  | { kind: "garden"; gardenId: string; tab: EditorTab }
  | { kind: "unknown" };

export const PROFILE_PATH = "/profiel";

export function isEditorTab(value: unknown): value is EditorTab {
  return (EDITOR_TABS as readonly unknown[]).includes(value);
}

/** Het canvas is de tuin zelf en heeft daarom geen eigen achtervoegsel. */
export function gardenPath(gardenId: string, tab: EditorTab = "canvas"): string {
  return tab === "canvas" ? `/tuin/${gardenId}` : `/tuin/${gardenId}/${tab}`;
}

export function parseRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "");
  if (path === "") return { kind: "home" };
  if (path.toLowerCase() === PROFILE_PATH) return { kind: "profile" };
  if (isUpdatesPath(path)) return { kind: "updates" };
  const page = legalPageFromPath(path);
  if (page) return { kind: "legal", page };
  const m = /^\/tuin\/([^/]+)(?:\/([^/]+))?$/.exec(path);
  if (m) return { kind: "garden", gardenId: m[1], tab: isEditorTab(m[2]) ? m[2] : "canvas" };
  return { kind: "unknown" };
}
