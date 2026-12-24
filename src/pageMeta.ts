import { useEffect } from "react";
import { LEGAL_INFO } from "./legal";
import type { EditorTab, Route } from "./routes";

/**
 * Titel, omschrijving en vast adres per pagina, voor zoekmachines, bladwijzers
 * en de browsergeschiedenis. Pagina's achter de login horen niet in Google.
 * Nieuwe openbare pagina? Zet hem ook in public/sitemap.xml.
 */
interface PageMeta {
  title: string;
  description?: string;
  /** Alleen voor openbare pagina's; zonder adres volgt `noindex`. */
  path?: string;
}

const HOME_DESCRIPTION =
  "Teken je moestuin, plan je gewassen en houd oogst, taken en uitgaven bij. Alleen of samen met anderen.";

const TAB_TITLES: Record<Exclude<EditorTab, "canvas">, string> = {
  gewassen: "Gewassenlijst",
  kalender: "Zaaikalender",
  oogst: "Oogst",
  boodschappen: "Boodschappen",
  taken: "Taken",
  uitgaven: "Uitgaven",
  instellingen: "Instellingen",
};

function metaFor(route: Route, gardenName?: string): PageMeta {
  switch (route.kind) {
    case "home":
      return { title: "", description: HOME_DESCRIPTION, path: "/" };
    case "updates":
      return {
        title: "Wat is er nieuw",
        description: "Bekijk wat er nieuw en verbeterd is in Oogstplan.",
        path: "/updates",
      };
    case "legal":
      return {
        privacy: {
          title: "Privacybeleid",
          description: "Lees welke gegevens Oogstplan bewaart, waarom, en wat je rechten zijn.",
          path: "/privacy",
        },
        voorwaarden: {
          title: "Gebruiksvoorwaarden",
          description: "De voorwaarden voor het gebruik van Oogstplan.",
          path: "/voorwaarden",
        },
        cookies: {
          title: "Cookiebeleid",
          description: "Lees welke cookies Oogstplan gebruikt, waarvoor, en wijzig je keuze.",
          path: "/cookies",
        },
      }[route.page];
    case "profile":
      return { title: "Profiel" };
    case "garden": {
      const name = gardenName ?? "Tuin";
      return { title: route.tab === "canvas" ? name : `${TAB_TITLES[route.tab]} · ${name}` };
    }
    default:
      return { title: "" };
  }
}

function setMeta(name: string, content: string | undefined): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (content === undefined) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("meta");
    el.name = name;
    document.head.append(el);
  }
  el.content = content;
}

function setCanonical(href: string | undefined): void {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (href === undefined) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.append(el);
  }
  el.href = href;
}

export function usePageMeta(route: Route, gardenName?: string): void {
  const { title, description, path } = metaFor(route, gardenName);
  useEffect(() => {
    document.title = title ? `${title} · ${LEGAL_INFO.productName}` : LEGAL_INFO.productName;
    setMeta("description", description);
    setMeta("robots", path === undefined ? "noindex" : undefined);
    setCanonical(path === undefined ? undefined : `${LEGAL_INFO.website}${path}`);
  }, [title, description, path]);
}
