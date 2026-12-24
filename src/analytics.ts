import { useSyncExternalStore } from "react";
import { parseRoute } from "./routes";
import { DEFAULT_CROP_CATALOG } from "./storage";

/**
 * Statistieken met onze eigen Matomo, alleen na toestemming.
 *
 * Zonder toestemming laden we het script niet en gaat er niets naar Matomo.
 * Stuur nooit iets mee dat een gebruiker zelf heeft ingetypt (namen, notities,
 * links, bedragen). Nieuwe soort event? Controleer of /cookies nog klopt.
 */

const MATOMO_URL = "https://oogstplan.nl/piwik/";
const SITE_ID = "1";
const CONSENT_KEY = "mp_consent";
/** Verhogen als we iets nieuws gaan meten: dan vragen we het opnieuw. */
const CONSENT_VERSION = 1;
/** Na een halfjaar vragen we het opnieuw. */
const CONSENT_MS = 182 * 24 * 60 * 60 * 1000;

/** Lokaal of op een testadres meten we niet; dat zou de cijfers vervuilen. */
const IS_LIVE = /^(www\.)?oogstplan\.nl$/.test(window.location.hostname);

export type Consent = "granted" | "denied" | null;

type MatomoCommand = [string, ...(string | number)[]];

declare global {
  interface Window {
    _paq?: { push(command: MatomoCommand): unknown };
  }
}

function readConsent(): Consent {
  try {
    const saved = JSON.parse(localStorage.getItem(CONSENT_KEY) ?? "null") as {
      v?: number;
      statistics?: boolean;
      at?: number;
    } | null;
    if (!saved || saved.v !== CONSENT_VERSION || typeof saved.at !== "number") return null;
    if (Date.now() - saved.at > CONSENT_MS) return null;
    return saved.statistics === true ? "granted" : "denied";
  } catch {
    return null;
  }
}

let consent = readConsent();
let configured = false;
let scriptAdded = false;
let currentPath = window.location.pathname;
let lastUrl: string | null = null;
const listeners = new Set<() => void>();

function send(...command: MatomoCommand): void {
  if (import.meta.env.DEV) console.debug("[statistieken]", ...command);
  (window._paq ??= [] as MatomoCommand[]).push(command);
}

/** Adres zonder tuinnummer of uitnodigingscode, plus een titel zonder tuinnaam. */
function describePage(pathname: string): { path: string; title: string } {
  if (/^\/invite\//.test(pathname)) return { path: "/uitnodiging", title: "Uitnodiging" };
  const route = parseRoute(pathname);
  switch (route.kind) {
    case "home":
      return { path: "/", title: "Start" };
    case "profile":
      return { path: "/profiel", title: "Profiel" };
    case "updates":
      return { path: "/updates", title: "Updates" };
    case "legal":
      return { path: `/${route.page}`, title: `Juridisch: ${route.page}` };
    case "garden":
      return { path: `/tuin/${route.tab}`, title: `Tuin: ${route.tab}` };
    default:
      return { path: "/onbekend", title: "Onbekende pagina" };
  }
}

function sendPage(): void {
  const { path, title } = describePage(currentPath);
  const url = window.location.origin + path;
  if (url === lastUrl) return;
  if (lastUrl) send("setReferrerUrl", lastUrl);
  send("setCustomUrl", url);
  send("setDocumentTitle", title);
  send("trackPageView");
  lastUrl = url;
}

function start(): void {
  if (!configured) {
    configured = true;
    send("setTrackerUrl", `${MATOMO_URL}matomo.php`);
    send("setSiteId", SITE_ID);
    send("setSecureCookie", 1);
    // Zonder vast pad kan stop() de cookies niet overal terugvinden.
    send("setCookiePath", "/");
  }
  if (IS_LIVE && !scriptAdded) {
    scriptAdded = true;
    const script = document.createElement("script");
    script.async = true;
    script.src = `${MATOMO_URL}matomo.js`;
    document.head.append(script);
  }
  lastUrl = null;
  sendPage();
}

function stop(): void {
  // Is het script nog niet geladen, dan staan de opdrachten nog in de wachtrij.
  if (Array.isArray(window._paq)) {
    window._paq.length = 0;
    configured = false;
  }
  for (const part of document.cookie.split(";")) {
    const name = part.split("=")[0].trim();
    if (!/^(_pk_|mtm_)/.test(name)) continue;
    document.cookie = `${name}=; Max-Age=0; path=/`;
  }
}

/** Eén keer aanroepen bij het starten van de app. */
export function startAnalytics(): void {
  if (consent === "granted") start();
  else stop();
  window.addEventListener("appinstalled", () => trackEvent("App", "Geïnstalleerd"));
  // Keuze gewijzigd in een ander tabblad: hier ook meteen volgen.
  window.addEventListener("storage", (e) => {
    if (e.key === CONSENT_KEY || e.key === null) applyConsent(readConsent());
  });
}

function applyConsent(next: Consent): void {
  if (next === consent) return;
  consent = next;
  if (next === "granted") start();
  else stop();
  for (const listener of [...listeners]) listener();
}

export function setConsent(statistics: boolean): void {
  try {
    localStorage.setItem(
      CONSENT_KEY,
      JSON.stringify({ v: CONSENT_VERSION, statistics, at: Date.now() })
    );
  } catch {
    // privaatmodus o.i.d.: de keuze geldt dan alleen voor dit bezoek
  }
  applyConsent(statistics ? "granted" : "denied");
}

export function useConsent(): Consent {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => consent
  );
}

export function trackPage(pathname: string): void {
  currentPath = pathname;
  if (consent === "granted") sendPage();
}

export function trackEvent(category: string, action: string, name?: string): void {
  if (consent !== "granted") return;
  if (name) send("trackEvent", category, action, name);
  else send("trackEvent", category, action);
}

const KNOWN_CROPS = new Map(DEFAULT_CROP_CATALOG.map((c) => [c.name.toLowerCase(), c.name]));

/** Alleen standaardgewassen bij naam; wat iemand zelf bedacht heeft, blijft privé. */
export function cropLabel(name: string | undefined): string {
  return KNOWN_CROPS.get(name?.trim().toLowerCase() ?? "") ?? "Eigen gewas";
}
