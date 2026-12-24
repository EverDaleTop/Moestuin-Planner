import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { parseRoute } from "./routes";

/**
 * Wisselen van pagina zonder de site te herladen. De app blijft draaien, dus
 * een nog lopende opslag van een tuin gaat gewoon door.
 */

const listeners = new Set<() => void>();
let path = window.location.pathname;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Het huidige pad; het component rendert opnieuw als dat wijzigt. */
export function usePath(): string {
  return useSyncExternalStore(subscribe, () => path);
}

/**
 * Intro-animaties van de nieuwe pagina beginnen onzichtbaar. Samen met de
 * overgang geeft dat een knipper, dus tijdens een wissel slaan we ze over.
 * Alleen de beweging van de wissel zelf (zie "Paginawissel" in App.css) loopt door.
 */
function skipIntroAnimations(): void {
  for (const animation of document.getAnimations()) {
    if (!(animation instanceof CSSAnimation) || PAGE_ANIMATIONS.has(animation.animationName)) continue;
    if (animation.effect?.getComputedTiming().endTime === Infinity) continue;
    animation.finish();
  }
}

const PAGE_ANIMATIONS = new Set(["page-in", "as-grow", "canvas-in"]);
/** Ruim langer dan de animaties: eerst de inhoud, daarna de laatste plant. */
const PAGE_MS = { nav: 900, grow: 2200 };
let pageTimers: number[] = [];

/**
 * Zet `data-nav` (inhoud) en `data-grow` (planten) op <html>. Zolang die er
 * staan, beweegt de nieuwe pagina binnen.
 */
function startPageMotion(): void {
  stopPageMotion();
  const { dataset } = document.documentElement;
  pageTimers = (["nav", "grow"] as const).map((key) => {
    dataset[key] = "";
    return window.setTimeout(() => delete dataset[key], PAGE_MS[key]);
  });
}

function stopPageMotion(): void {
  pageTimers.forEach((timer) => window.clearTimeout(timer));
  delete document.documentElement.dataset.nav;
  delete document.documentElement.dataset.grow;
}

/** Voert een schermwissel uit met een korte overgang, als de browser dat kan. */
function withTransition(update: () => void): void {
  if (
    typeof document.startViewTransition !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    flushSync(update);
    return;
  }
  const transition = document.startViewTransition(() => {
    // Eerst weghalen, zodat snel doorklikken de beweging opnieuw start.
    stopPageMotion();
    flushSync(update);
    startPageMotion();
    skipIntroAnimations();
  });
  // Een overgeslagen overgang (snel doorklikken, verborgen tabblad) is geen fout.
  transition.ready.catch(() => {});
}

function syncPath(): void {
  path = window.location.pathname;
  for (const listener of [...listeners]) listener();
}

interface NavigateOptions {
  /** Vervangt het huidige adres, zodat "terug" er niet meer heen gaat. */
  replace?: boolean;
  /** Statuswijzigingen die in hetzelfde beeld als de nieuwe pagina horen. */
  update?: () => void;
}

export function navigate(to: string, { replace = false, update }: NavigateOptions = {}): void {
  if (to !== window.location.pathname) {
    if (replace) window.history.replaceState(window.history.state, "", to);
    else window.history.pushState({ inApp: true }, "", to);
  } else if (!update) {
    window.scrollTo(0, 0);
    return;
  }
  withTransition(() => {
    update?.();
    syncPath();
    window.scrollTo(0, 0);
  });
}

/** Direct doorsturen zonder overgang; ook veilig binnen een React-effect. */
export function redirect(to: string): void {
  window.history.replaceState(window.history.state, "", to);
  syncPath();
}

/** Terug naar de vorige pagina in de app, of naar `fallback` als die er niet is. */
export function goBack(fallback: string): void {
  if ((window.history.state as { inApp?: boolean } | null)?.inApp) window.history.back();
  else navigate(fallback);
}

function onLinkClick(e: MouseEvent): void {
  // Openen in een nieuw tabblad (ctrl, shift, middelste knop) blijft werken.
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = e.target instanceof Element ? e.target.closest("a") : null;
  if (!link || !link.href || link.hasAttribute("download")) return;
  if (link.target && link.target !== "_self") return;
  const url = new URL(link.href);
  if (url.origin !== window.location.origin || url.search || url.hash) return;
  if (parseRoute(url.pathname).kind === "unknown") return;
  e.preventDefault();
  navigate(url.pathname);
}

/** Eén keer aanroepen bij het starten: gewone links wisselen dan binnen de app. */
export function startNavigation(): void {
  document.addEventListener("click", onLinkClick);
  window.addEventListener("popstate", () => {
    if (window.location.pathname !== path) withTransition(syncPath);
  });
}
