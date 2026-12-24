import { useState } from "react";
import { setConsent, useConsent } from "./analytics";
import { usePath } from "./navigation";
import { parseRoute } from "./routes";
import "./CookieBanner.css";

/** Vraagt één keer om toestemming voor statistieken. De app werkt intussen gewoon. */
export function CookieBanner() {
  const consent = useConsent();
  const route = parseRoute(usePath());
  // Op de cookiepagina staat dezelfde keuze al in de tekst.
  const visible = consent === null && !(route.kind === "legal" && route.page === "cookies");
  // Blijft staan tot de uitanimatie klaar is; daarna pas echt weg.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  if (!visible && !mounted) return null;
  return (
    <section
      className={`cookie-banner${visible ? "" : " is-leaving"}`}
      aria-labelledby="cookie-banner-kop"
      inert={!visible}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && !visible) setMounted(false);
      }}
    >
      <h2 id="cookie-banner-kop">Mogen we meetellen?</h2>
      <p>
        Met statistiekcookies zien we welke onderdelen van Oogstplan je gebruikt, zodat we de app
        beter kunnen maken. We gebruiken ze niet voor advertenties. Je keuze wijzig je altijd bij{" "}
        <a href="/cookies">Cookies</a>.
      </p>
      <ConsentButtons />
    </section>
  );
}

function ConsentButtons() {
  // Bewust twee gelijke knoppen: weigeren is net zo makkelijk als toestaan.
  return (
    <div className="cookie-actions">
      <button type="button" onClick={() => setConsent(false)}>
        Weigeren
      </button>
      <button type="button" onClick={() => setConsent(true)}>
        Toestaan
      </button>
    </div>
  );
}

/** De keuze bekijken en wijzigen, op de cookiepagina. */
export function CookieChoice() {
  const consent = useConsent();
  return (
    <div className="cookie-choice">
      <p role="status">
        {consent === "granted" && "Je staat statistiekcookies nu toe."}
        {consent === "denied" && "Statistiekcookies staan nu uit."}
        {consent === null && "Je hebt nog geen keuze gemaakt. Statistiekcookies staan uit."}
      </p>
      {consent === null ? (
        <ConsentButtons />
      ) : (
        <div className="cookie-actions">
          <button type="button" onClick={() => setConsent(consent !== "granted")}>
            {consent === "granted" ? "Toestemming intrekken" : "Alsnog toestaan"}
          </button>
        </div>
      )}
    </div>
  );
}
