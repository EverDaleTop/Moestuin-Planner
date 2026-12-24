import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Navbar } from "./Navbar";
import { LogoMark } from "./Logo";
import { PageLand } from "./PageLand";
import { CookieChoice } from "./CookieBanner";
import { ThemeToggle } from "./ThemeToggle";
import type { Theme } from "./useTheme";
import { LEGAL_INFO, LEGAL_UPDATED } from "./legal";
import type { LegalPageKind } from "./legalRoutes";
import "./App.css";
import "./LegalPage.css";

const PAGE_TITLES: Record<LegalPageKind, string> = {
  privacy: "Privacybeleid",
  voorwaarden: "Gebruiksvoorwaarden",
  cookies: "Cookiebeleid",
};

/** Korte namen voor de tabs, zodat ze ook op een telefoon naast elkaar passen. */
const PAGE_TABS: Record<LegalPageKind, string> = {
  privacy: "Privacy",
  voorwaarden: "Voorwaarden",
  cookies: "Cookies",
};

const PAGE_PATHS: Record<LegalPageKind, string> = {
  privacy: "/privacy",
  voorwaarden: "/voorwaarden",
  cookies: "/cookies",
};

/** Onderdelen per pagina: bron voor zowel de koppen als de inhoudsopgave. */
const SECTIONS: Record<LegalPageKind, { id: string; title: string }[]> = {
  privacy: [
    { id: "verantwoordelijke", title: "Wie is verantwoordelijk?" },
    { id: "gegevens", title: "Welke gegevens verwerken we?" },
    { id: "doelen", title: "Waarvoor gebruiken we je gegevens?" },
    { id: "bewaren", title: "Hoe lang bewaren we gegevens?" },
    { id: "delen", title: "Met wie delen we gegevens?" },
    { id: "opslag", title: "Cookies en lokale opslag" },
    { id: "beveiliging", title: "Hoe beveiligen we je gegevens?" },
    { id: "rechten", title: "Jouw rechten" },
    { id: "kinderen", title: "Kinderen" },
    { id: "wijzigingen", title: "Wijzigingen" },
  ],
  voorwaarden: [
    { id: "dienst", title: "De dienst" },
    { id: "account", title: "Je account" },
    { id: "gebruik", title: "Toegestaan gebruik" },
    { id: "inhoud", title: "Inhoud die je zelf plaatst" },
    { id: "tuinen-delen", title: "Tuinen delen" },
    { id: "beschikbaarheid", title: "Beschikbaarheid en onderhoud" },
    { id: "eigendom", title: "Intellectueel eigendom" },
    { id: "aansprakelijkheid", title: "Aansprakelijkheid" },
    { id: "stoppen", title: "Beëindiging" },
    { id: "wijzigingen", title: "Wijzigingen" },
    { id: "recht", title: "Toepasselijk recht" },
  ],
  cookies: [
    { id: "keuze", title: "Jouw keuze" },
    { id: "statistieken", title: "Statistiekcookies" },
    { id: "lokale-opslag", title: "Wat we lokaal opslaan" },
    { id: "google-en-webshops", title: "Google en webshops" },
    { id: "opruimen", title: "Zelf opruimen" },
    { id: "meer-informatie", title: "Meer informatie" },
  ],
};

/** De hoofdpunten bovenaan elke pagina. */
const SUMMARIES: Record<LegalPageKind, { lead: string; text: string }[]> = {
  privacy: [
    { lead: "Geen advertenties", text: "We verkopen je gegevens niet." },
    { lead: "Alleen wat nodig is", text: "Je account en wat je zelf in je tuinen invoert." },
    { lead: "Statistieken zijn een keuze", text: "We meten je gebruik alleen als je dat toestaat." },
    { lead: "Google is een keuze", text: "Pas als je op de Google-knop klikt, krijgt Google gegevens." },
    { lead: "Zelf verwijderen", text: "Je wist je account en je eigen tuinen via je profiel." },
  ],
  voorwaarden: [
    { lead: "Gratis te gebruiken", text: "Oogstplan kost op dit moment niets." },
    { lead: "Jouw gegevens blijven van jou", text: "Wij slaan ze alleen op en tonen ze aan wie jij kiest." },
    { lead: "Delen is samen bewerken", text: "Deelnemers kunnen alles in een gedeelde tuin wijzigen." },
    { lead: "Stoppen kan altijd", text: "Je verwijdert je account zelf via je profiel." },
  ],
  cookies: [
    { lead: "Statistieken zijn een keuze", text: "Zonder jouw toestemming meten we niets." },
    { lead: "Google na een klik", text: "Pas als je op de Google-knop klikt, plaatst Google een cookie." },
    { lead: "Wel lokale opslag", text: "Zo blijf je ingelogd en opent de app snel." },
    { lead: "Uitloggen ruimt op", text: "Je sessie, tuinen en foto's verdwijnen uit de browser." },
  ],
};

/** De cookies van Matomo, alleen na toestemming. */
const COOKIE_ROWS: typeof STORAGE_ROWS = [
  {
    name: "Bezoeker",
    keys: "_pk_id.*",
    purpose: "Herkennen dat dezelfde browser terugkomt, met een willekeurig nummer.",
    kept: "13 maanden.",
  },
  {
    name: "Bezoek",
    keys: "_pk_ses.*",
    purpose: "Acties binnen één bezoek bij elkaar houden.",
    kept: "30 minuten na je laatste actie.",
  },
  {
    name: "Herkomst",
    keys: "_pk_ref.*",
    purpose: "Onthouden via welke website je binnenkwam.",
    kept: "6 maanden.",
  },
];

/** Alles wat de app in de browser bewaart. */
const STORAGE_ROWS: { name: string; keys: string; purpose: string; kept: string }[] = [
  {
    name: "Inlogsessie",
    keys: "mp_token",
    purpose: "Je ingelogd houden.",
    kept: "Tot je uitlogt. De sessie zelf is maximaal 30 dagen geldig.",
  },
  {
    name: "Kopie van je tuinen",
    keys: "mp_gardens_cache_v1",
    purpose: "Je tuinen sneller tonen, inclusief uitgaven en inkomsten.",
    kept: "Tot je uitlogt.*",
  },
  {
    name: "Productfoto's",
    keys: "oogstplan-photos (IndexedDB)",
    purpose: "Maximaal 200 verkleinde foto's uit je boodschappenlijst.",
    kept: "Tot je uitlogt of de opslag vol is.*",
  },
  {
    name: "App-bestanden",
    keys: "oogstplan-v1 (Cache Storage)",
    purpose: "De app sneller en zonder internet openen. Bevat geen account- of tuingegevens.",
    kept: "Tot een nieuwe versie of tot je je browsergegevens wist.",
  },
  {
    name: "Geopend scherm",
    keys: "mp_last_garden",
    purpose: "Terugkeren naar de tuin die open stond.",
    kept: "Tot je teruggaat naar je tuinen of uitlogt.",
  },
  {
    name: "Cookiekeuze",
    keys: "mp_consent",
    purpose: "Onthouden of je statistiekcookies toestaat.",
    kept: "Na 6 maanden vragen we het opnieuw.",
  },
  {
    name: "Weergave",
    keys: "mp-theme, mp_editor_tab, mp_snap, mp_updates_seen",
    purpose: "Het thema, de laatste editor-tab en je rastervoorkeur onthouden, en welke updates je zag.",
    kept: "Tot je je browsergegevens wist.",
  },
  {
    name: "Meldingen",
    keys: "mp_notify_*, mp_notified_*",
    purpose: "Je meldingsinstellingen en al getoonde meldingen per tuin.",
    kept: "Tot je je browsergegevens wist.",
  },
];

function Section({ page, n, children }: { page: LegalPageKind; n: number; children: ReactNode }) {
  const { id, title } = SECTIONS[page][n - 1];
  return (
    <section className="legal-section" id={id} aria-labelledby={`${id}-kop`}>
      <h2 id={`${id}-kop`}>
        <span className="legal-num">{n}.</span> {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * Het onderdeel dat nu in beeld staat, plus een functie om er een te kiezen.
 * Een gekozen onderdeel blijft gemarkeerd tot de bezoeker zelf scrolt: de laatste
 * onderdelen kunnen niet tot bovenaan het scherm komen.
 */
function useActiveSection(page: LegalPageKind): [string, (id: string) => void] {
  const [active, setActive] = useState(SECTIONS[page][0].id);
  const picked = useRef(false);
  const pick = useCallback((id: string) => {
    picked.current = true;
    setActive(id);
  }, []);
  useEffect(() => {
    picked.current = false;
    const update = () => {
      if (picked.current) return;
      const sections = SECTIONS[page];
      const view = window.innerHeight;
      const left = document.documentElement.scrollHeight - view - window.scrollY;
      // Vlak voor het einde zakt de meetlijn mee, zodat elk onderdeel aan de beurt komt.
      const nearEnd = window.scrollY > 0 ? Math.max(0, 1 - left / view) : 0;
      const line = 140 + nearEnd * (view - 140);
      let current = sections[0].id;
      for (const { id } of sections) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
    };
    const release = () => {
      picked.current = false;
    };
    const takeOver = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    takeOver.forEach((type) => window.addEventListener(type, release, { passive: true }));
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      takeOver.forEach((type) => window.removeEventListener(type, release));
    };
  }, [page]);
  return [active, pick];
}

function TocLinks({ page, active, onPick }: { page: LegalPageKind; active?: string; onPick?: () => void }) {
  return (
    <ol className="legal-toc-list">
      {SECTIONS[page].map(({ id, title }) => (
        <li key={id}>
          <a href={`#${id}`} aria-current={active === id ? "location" : undefined} onClick={onPick}>
            {title}
          </a>
        </li>
      ))}
    </ol>
  );
}

function StorageTable({ rows }: { rows: typeof STORAGE_ROWS }) {
  return (
    <table className="legal-storage" role="table">
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader">Wat</th>
          <th role="columnheader">Waarvoor</th>
          <th role="columnheader">Hoe lang</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row) => (
          <tr key={row.keys} role="row">
            <th scope="row" role="rowheader">
              {row.name}
              <code>{row.keys}</code>
            </th>
            <td role="cell">{row.purpose}</td>
            <td role="cell" className="legal-kept">
              {row.kept}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ContactBlock() {
  return (
    <section className="legal-contact" aria-labelledby="vraag-kop">
      <div>
        <h2 id="vraag-kop">Nog een vraag?</h2>
        <p>Mail ons over dit document of over je gegevens.</p>
      </div>
      <a className="legal-mail" href={`mailto:${LEGAL_INFO.email}`}>
        {LEGAL_INFO.email}
      </a>
    </section>
  );
}

function PrivacyContent() {
  return (
    <>
      <p className="legal-intro">
        Oogstplan helpt je om je moestuin te plannen en bij te houden. Daarvoor
        verwerken we een beperkte set persoonsgegevens. In dit beleid lees je
        welke gegevens dat zijn, waarom we ze gebruiken en welke rechten je hebt.
      </p>

      <Section page="privacy" n={1}>
        <p>
          Oogstplan wordt aangeboden door de beheerder van deze website. Wij zijn
          verwerkingsverantwoordelijke voor de gegevens die via deze site worden
          verwerkt. Vragen of verzoeken kun je sturen naar{" "}
          <a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a>.
        </p>
      </Section>

      <Section page="privacy" n={2}>

        <h3>Accountgegevens</h3>
        <ul className="legal-list">
          <li>
            <strong>Gebruikersnaam en wachtwoord.</strong> Je wachtwoord bewaren
            we nooit leesbaar, alleen als hash (bcrypt).
          </li>
          <li>
            <strong>Gegevens van Google.</strong> Alleen als je met Google
            inlogt, ontvangen en bewaren we je e-mailadres, naam, de link naar
            je profielfoto en je Google-accountnummer. Daarmee herkennen we je
            account. Bij een nieuw account wordt je Google-naam je
            gebruikersnaam; die kun je in je profiel wijzigen.
          </li>
          <li>
            <strong>Account en sessies.</strong> Een uniek accountnummer, de
            datum waarop je account is gemaakt en technische sessietokens.
          </li>
        </ul>

        <h3>Tuingegevens</h3>
        <p>
          Alles wat je zelf invoert: tuinnamen, bedden, gewassen, zaai- en
          oogstmomenten, taken, notities, boodschappen met productlinks, prijzen
          en foto&apos;s, en uitgaven of inkomsten. We bewaren ook aan welke
          deelnemer een boodschap, uitgave of inkomst is toegewezen.
        </p>

        <h3>Gegevens over samenwerking</h3>
        <ul className="legal-list">
          <li>
            <strong>Deelnemers van een gedeelde tuin</strong> zien je
            gebruikersnaam en alles wat in die tuin staat, ook de uitgaven en
            inkomsten. Heb je de tuin open, dan zien ze ook dat je online bent,
            waar je muis staat en wat je hebt geselecteerd.
          </li>
          <li>
            <strong>Iedereen met de uitnodigingslink</strong> kan zonder in te
            loggen de naam van de tuin en de gebruikersnaam van de eigenaar zien.
          </li>
          <li>
            <strong>Andere ingelogde gebruikers</strong> kunnen je account
            opzoeken met (een deel van) je gebruikersnaam of
            e-mailadres. Ze krijgen alleen je gebruikersnaam en accountnummer te
            zien, niet je e-mailadres.
          </li>
        </ul>

        <h3>Technische gegevens</h3>
        <ul className="legal-list">
          <li>
            Sessietokens en tijdstippen van je gebruik. Onze hostingpartij kan
            daarnaast je IP-adres en browsertype in technische logbestanden
            vastleggen, onder meer om misbruik en fouten op te sporen.
          </li>
          <li>
            Een online-status (wel of niet actief in een tuin) via een
            realtime-verbinding, zolang je een tuin open hebt. Je muispositie en
            online-status slaan we niet op.
          </li>
          <li>
            Gegevens die lokaal in je browser worden bewaard, zoals je
            voorkeuren en een kopie van je tuinen. Zie de{" "}
            <a href="/cookies">cookiebeleid</a>.
          </li>
        </ul>

        <h3>Statistieken, alleen met toestemming</h3>
        <p>
          Sta je statistiekcookies toe, dan verwerken we een willekeurig
          bezoekersnummer, een ingekort IP-adres, je browser, apparaat en
          schermgrootte, de website waar je vandaan komt, de schermen die je
          opent en wat je in de app doet, zoals “bed getekend” of “taak
          afgerond”. Wat je zelf intypt, sturen we niet mee.
        </p>
      </Section>

      <Section page="privacy" n={3}>
        <ul className="legal-list">
          <li>
            <strong>Om de dienst te leveren</strong> (account, tuinen, delen,
            synchroniseren en productinformatie ophalen). Grondslag: uitvoering van de overeenkomst.
          </li>
          <li>
            <strong>Om de dienst veilig en betrouwbaar te houden</strong>{" "}
            (foutopsporing, misbruikpreventie, beveiliging). Grondslag:
            gerechtvaardigd belang.
          </li>
          <li>
            <strong>Om je met Google te laten inloggen</strong>, als je daar
            zelf voor kiest. Grondslag: uitvoering van de overeenkomst.
          </li>
          <li>
            <strong>Om te zien hoe Oogstplan wordt gebruikt</strong> en de app
            te verbeteren. Grondslag: jouw toestemming, die je altijd kunt
            intrekken via het <a href="/cookies#keuze">cookiebeleid</a>.
          </li>
          <li>
            <strong>Om aan de wet te voldoen</strong>, bijvoorbeeld bij een
            wettelijke bewaarplicht of een geldig verzoek van een bevoegde
            instantie.
          </li>
        </ul>
        <p>
          We gebruiken je gegevens niet voor advertenties, profilering of
          geautomatiseerde besluitvorming met rechtsgevolgen.
        </p>
      </Section>

      <Section page="privacy" n={4}>
        <ul className="legal-list">
          <li>
            Account- en tuingegevens bewaren we zolang je account bestaat of
            totdat je ze zelf verwijdert.
          </li>
          <li>
            Sessies zijn maximaal 30 dagen geldig en eindigen eerder als je
            uitlogt.
          </li>
          <li>
            Productinformatie die we via een link ophalen, blijft maximaal 24
            uur bruikbaar in het tijdelijke geheugen van de server. Wat je in je
            tuin opslaat, blijft daar staan.
          </li>
          <li>
            Statistieken per bezoek bewaren we maximaal 13 maanden. Daarna
            houden we alleen totalen over, zonder losse bezoeken.
          </li>
          <li>
            Technische logbestanden bewaren we zo kort als nodig is voor
            beveiliging en foutopsporing.
          </li>
        </ul>
        <h3>Je account verwijderen</h3>
        <p>
          Dat doe je zelf in de app, via je profiel. Daarmee verwijderen we je
          account, je sessies en alle tuinen waarvan jij eigenaar bent, ook voor
          de andere deelnemers. Wil je dat een gedeelde tuin blijft bestaan,
          draag die dan eerst over aan een andere deelnemer.
        </p>
        <p>
          Wat je aan tuinen van anderen hebt toegevoegd, blijft daar staan.
          De kopie van je tuinen in de browser waarin je je account verwijdert,
          wissen we meteen. Lukt verwijderen niet, of wil je ook andere gegevens laten verwijderen?
          Mail naar{" "}
          <a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a>. We
          reageren binnen een maand.
        </p>
      </Section>

      <Section page="privacy" n={5}>
        <p>
          We verkopen je gegevens niet. Deze partijen kunnen gegevens ontvangen:
        </p>
        <ul className="legal-list">
          <li>
            <strong>Onze hostingpartij</strong>, waar de website, de server, de
            database en onze eigen statistieken (Matomo) draaien.
          </li>
          <li>
            <strong>Google</strong>, alleen als je op “Doorgaan met Google”
            klikt. Pas dan laden we de inlogknop van Google en ontvangt Google
            je IP-adres en browsergegevens. Log je daarna in, dan controleren we
            je inlogbewijs bij Google.
          </li>
          <li>
            <strong>Webshops en andere websites</strong> waarvan jij of een
            deelnemer een link toevoegt. Onze server haalt de productinformatie
            op; de website ziet daarbij onze server, niet jou. Productfoto&apos;s
            laadt je browser wel rechtstreeks bij de website, ook als een andere
            deelnemer ze heeft toegevoegd. Die website ziet dan je IP-adres.
          </li>
          <li>
            <strong>Deelnemers</strong> aan tuinen die je deelt, zoals
            beschreven bij{" "}
            <a href="#gegevens">welke gegevens we verwerken</a>.
          </li>
        </ul>
        <p>
          Onze hostingpartij verwerkt gegevens in onze opdracht. Google en de
          webshops zijn zelf verantwoordelijk voor wat zij met gegevens doen;
          daarvoor gelden hun eigen privacyverklaringen. Zij kunnen gegevens
          buiten de Europese Economische Ruimte verwerken.
        </p>
      </Section>

      <Section page="privacy" n={6}>
        <p>
          Sta je dat toe, dan plaatsen we statistiekcookies van Matomo, dat op
          onze eigen website draait. Marketingcookies gebruiken we niet. We bewaren ook functionele gegevens in je browser, zoals
          je sessie, je voorkeuren en een kopie van je tuinen. Kies je voor
          inloggen met Google, dan plaatst Google wel een cookie. Meer details staan in de{" "}
          <a href="/cookies">cookiebeleid</a>.
        </p>
      </Section>

      <Section page="privacy" n={7}>
        <p>
          We gebruiken versleutelde verbindingen (TLS), hashen wachtwoorden met
          bcrypt en beveiligen sessies met willekeurige tokens. Toegang tot de
          database is beperkt tot de server. Ondanks deze maatregelen kan geen
          enkele dienst absolute veiligheid garanderen.
        </p>
      </Section>

      <Section page="privacy" n={8}>
        <p>Je hebt het recht om:</p>
        <ul className="legal-list">
          <li>je gegevens in te zien en een kopie te ontvangen;</li>
          <li>onjuiste gegevens te laten corrigeren;</li>
          <li>je gegevens of je account te laten verwijderen;</li>
          <li>de verwerking te beperken of er bezwaar tegen te maken;</li>
          <li>je gegevens in een overdraagbaar formaat te ontvangen;</li>
          <li>een gegeven toestemming weer in te trekken.</li>
        </ul>
        <p>
          Je gebruikersnaam, wachtwoord en tuingegevens pas je zelf aan in de
          app, en daar kun je ook je account verwijderen. Voor een kopie van je
          gegevens en andere verzoeken mail je naar{" "}
          <a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a>. We
          reageren binnen een maand en kunnen je vragen om je identiteit te bevestigen. Ben je het niet eens
          met hoe we met je gegevens omgaan? Dan kun je een klacht indienen bij
          de{" "}
          <a
            href="https://www.autoriteitpersoonsgegevens.nl"
            target="_blank"
            rel="noreferrer"
          >
            Autoriteit Persoonsgegevens
          </a>
          .
        </p>
      </Section>

      <Section page="privacy" n={9}>
        <p>
          Oogstplan is niet gericht op kinderen onder de 16 jaar. Maak alleen
          een account aan als je 16 jaar of ouder bent, of als je ouders of
          verzorgers daarvoor toestemming hebben gegeven.
        </p>
      </Section>

      <Section page="privacy" n={10}>
        <p>
          We kunnen dit beleid aanpassen als de dienst verandert. De actuele
          versie staat altijd op deze pagina, met de datum van de laatste
          wijziging.
        </p>
      </Section>

      <ContactBlock />
    </>
  );
}

function TermsContent() {
  return (
    <>
      <p className="legal-intro">
        Deze voorwaarden gelden als je Oogstplan gebruikt. Door een account aan
        te maken of de app te gebruiken, ga je ermee akkoord. Lees ze rustig
        door; ze zijn bewust kort gehouden.
      </p>

      <Section page="voorwaarden" n={1}>
        <p>
          {LEGAL_INFO.productName} is een online hulpmiddel om een moestuin te
          plannen, bij te houden en met anderen te delen. De dienst is op dit
          moment gratis. We kunnen functies toevoegen, wijzigen of laten
          vervallen.
        </p>
        <p>
          De app geeft informatie over zaaien, oogsten en tuinieren als
          hulpmiddel. Die informatie is indicatief. Controleer belangrijke
          informatie zelf; het resultaat van je tuin hangt af van veel factoren
          die wij niet kunnen beïnvloeden.
        </p>
        <p>
          Plak je een link naar een product of zadenpagina, dan halen we
          gegevens zoals naam, prijs, foto en zaaitijd automatisch op. Die komen
          van de website zelf en kunnen onjuist of verouderd zijn. Controleer ze
          voordat je ze opslaat of iets koopt. We zijn niet verbonden aan deze
          webshops.
        </p>
      </Section>

      <Section page="voorwaarden" n={2}>
        <ul className="legal-list">
          <li>
            Geef bij registratie juiste gegevens op en houd je gegevens actueel.
          </li>
          <li>
            Houd je wachtwoord geheim. Je bent verantwoordelijk voor activiteiten
            die via jouw account gebeuren, tenzij je ons tijdig meldt dat je
            account is misbruikt.
          </li>
          <li>
            Je moet minimaal 16 jaar zijn, of toestemming van je ouders of
            verzorgers hebben.
          </li>
          <li>
            Eén persoon per account. Deel je inloggegevens niet met anderen; gebruik
            daarvoor de deel- en uitnodigingsfunctie.
          </li>
        </ul>
      </Section>

      <Section page="voorwaarden" n={3}>
        <p>Het is niet toegestaan om:</p>
        <ul className="legal-list">
          <li>
            de dienst te gebruiken voor illegale doeleinden of in strijd met deze
            voorwaarden;
          </li>
          <li>
            gegevens van anderen te verzamelen, te misbruiken of zonder
            toestemming te publiceren;
          </li>
          <li>
            de beveiliging te omzeilen, de dienst te overbelasten of
            geautomatiseerd grootschalig uit te lezen;
          </li>
          <li>
            de software te reverse-engineeren of te kopiëren, behalve voor zover
            de wet dat toestaat;
          </li>
          <li>
            virussen, spam of andere schadelijke inhoud te verspreiden.
          </li>
        </ul>
        <p>
          Bij misbruik kunnen we je account tijdelijk of definitief blokkeren.
        </p>
      </Section>

      <Section page="voorwaarden" n={4}>
        <p>
          Je blijft eigenaar van de gegevens die je invoert, zoals tuinen,
          gewassen, notities en uitgaven. Je geeft ons alleen de toestemming die
          nodig is om die gegevens op te slaan, te tonen en met door jou gekozen
          personen te delen, zolang je de dienst gebruikt.
        </p>
        <p>
          Je bent zelf verantwoordelijk voor de inhoud die je deelt en voor het
          verwijderen van gegevens die je niet meer wilt bewaren.
        </p>
      </Section>

      <Section page="voorwaarden" n={5}>
        <p>
          Met een uitnodigingslink kan iedereen die een account heeft, deelnemen
          aan je tuin. Deel de link dus alleen met mensen die je vertrouwt.
          Deelnemers kunnen alles in de tuin zien, wijzigen en verwijderen, ook
          de uitgaven en inkomsten.
        </p>
        <p>
          Alleen de eigenaar kan de link vernieuwen of uitschakelen, deelnemers
          verwijderen, de tuin overdragen en de tuin verwijderen. Een nieuwe of
          uitgeschakelde link haalt bestaande deelnemers niet weg; dat doe je
          apart in de tuininstellingen. Wat iemand al heeft gezien of gekopieerd,
          kunnen wij niet terugdraaien.
        </p>
      </Section>

      <Section page="voorwaarden" n={6}>
        <p>
          We doen ons best om Oogstplan beschikbaar en betrouwbaar te houden,
          maar we garanderen geen ononderbroken werking. De dienst kan tijdelijk
          niet beschikbaar zijn door onderhoud, storingen of factoren buiten onze
          invloed. We zijn niet aansprakelijk voor verlies van gegevens dat
          daardoor ontstaat; maak indien nodig je eigen kopieën van belangrijke
          informatie.
        </p>
      </Section>

      <Section page="voorwaarden" n={7}>
        <p>
          De software, vormgeving, het logo en de merknaam van Oogstplan blijven
          eigendom van de beheerder van Oogstplan of de rechthebbenden. Je krijgt
          een beperkt, persoonlijk en niet-overdraagbaar recht om de dienst te
          gebruiken. Niets in deze voorwaarden draagt eigendom aan jou over.
        </p>
      </Section>

      <Section page="voorwaarden" n={8}>
        <p>
          Voor zover de wet dit toestaat, is onze aansprakelijkheid beperkt tot
          directe schade die het gevolg is van een toerekenbare tekortkoming aan
          onze kant. We zijn niet aansprakelijk voor indirecte schade,
          gevolgschade, gederfde winst of verlies van gegevens, behalve bij opzet
          of bewuste roekeloosheid.
        </p>
        <p>
          Niets in deze voorwaarden beperkt aansprakelijkheid die op grond van
          dwingend recht niet mag worden beperkt, zoals bij letsel of overlijden
          door onze schuld.
        </p>
      </Section>

      <Section page="voorwaarden" n={9}>
        <p>
          Je kunt op elk moment stoppen en je account zelf verwijderen via je
          profiel. Je account en alle tuinen waarvan jij eigenaar bent, worden
          dan definitief verwijderd, ook voor de andere deelnemers. Draag een
          gedeelde tuin eerst over als die moet blijven bestaan. Lukt het niet,
          mail dan naar{" "}
          <a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a>.
        </p>
        <p>
          Wij kunnen je account beëindigen bij ernstig of herhaald misbruik, of
          als we de dienst definitief stopzetten. Waar redelijk, laten we dat
          vooraf weten.
        </p>
      </Section>

      <Section page="voorwaarden" n={10}>
        <p>
          We kunnen deze voorwaarden aanpassen. De actuele versie staat op deze
          pagina, met de datum van de laatste wijziging. Ben je het niet eens met
          een wijziging, dan kun je stoppen en je account verwijderen.
        </p>
      </Section>

      <Section page="voorwaarden" n={11}>
        <p>
          Op deze voorwaarden is Nederlands recht van toepassing. Geschillen
          leggen we voor aan de bevoegde Nederlandse rechter, tenzij de wet een
          andere rechter verplicht stelt.
        </p>
      </Section>

      <ContactBlock />
    </>
  );
}

function CookiesContent() {
  return (
    <>
      <p className="legal-intro">
        Hier lees je welke cookies Oogstplan gebruikt, wat de app in je browser
        bewaart en hoe je het weer weghaalt.
      </p>

      <Section page="cookies" n={1}>
        <p>
          Statistiekcookies plaatsen we alleen als jij dat toestaat. Weiger je,
          dan werkt Oogstplan precies hetzelfde. Trek je je toestemming in, dan
          stoppen we meteen met meten en wissen we deze cookies.
        </p>
        <CookieChoice />
      </Section>

      <Section page="cookies" n={2}>
        <p>
          Met Matomo zien we hoe Oogstplan wordt gebruikt en wat beter kan.
          Matomo draait op onze eigen website; we delen de cijfers niet met
          advertentiebedrijven.
        </p>
        <StorageTable rows={COOKIE_ROWS} />
        <h3>Wat we meten</h3>
        <ul className="legal-list">
          <li>welke schermen je opent, zonder de naam of het nummer van je tuin;</li>
          <li>
            wat je doet, zoals inloggen, een bed tekenen, een oogst noteren, een
            taak afronden of een tuin delen;
          </li>
          <li>
            welke gewassen uit onze standaardlijst worden geplant, gezaaid en
            geoogst; een gewas met een eigen naam telt als “Eigen gewas”;
          </li>
          <li>
            je browser, apparaat, schermgrootte, ingekort IP-adres en de website
            waar je vandaan komt.
          </li>
        </ul>
        <p>
          Je gebruikersnaam, notities, bedragen en links sturen we niet mee.
        </p>
      </Section>

      <Section page="cookies" n={3}>
        <p>
          Deze opslag is nodig om de app te laten werken en je voorkeuren te
          onthouden. Daarvoor vragen we geen toestemming. De gegevens staan in de opslag van je browser
          (<code>localStorage</code>, <code>IndexedDB</code> en{" "}
          <code>Cache Storage</code>). Als je uitlogt of je account
          verwijdert, wissen we je sessie, de kopie van je tuinen, de
          productfoto&apos;s en de onthouden schermen. Voorkeuren zoals het
          thema en je meldingsinstellingen blijven staan.
        </p>
        <StorageTable rows={STORAGE_ROWS} />
        <p className="legal-note">
          * Verloopt je sessie vanzelf, dan blijven deze gegevens staan tot iemand
          anders in deze browser inlogt of je je browsergegevens wist.
        </p>
        <h3>Meldingen</h3>
        <p>
          Zet je meldingen aan, dan vraagt je browser om toestemming. De
          meldingen maakt de app zelf in je browser; er komt geen externe
          meldingendienst aan te pas.
        </p>
      </Section>

      <Section page="cookies" n={4}>
        <p>
          Klik je op “Doorgaan met Google”, dan laadt je browser de inlogknop
          rechtstreeks bij Google. Klik je daar niet op, dan maakt je browser
          geen verbinding met Google. Na je klik ontvangt Google je IP-adres en
          browsergegevens. De knop plaatst op ons domein de cookie{" "}
          <code>g_state</code>, waarin Google de status van het inlogvenster
          bijhoudt; die blijft ongeveer 180 dagen staan. Google kan ook cookies op zijn eigen domeinen gebruiken.
          Daarvoor geldt het{" "}
          <a
            href="https://policies.google.com/privacy?hl=nl"
            target="_blank"
            rel="noreferrer"
          >
            privacybeleid van Google
          </a>
          .
        </p>
        <p>
          Productfoto&apos;s in de boodschappenlijst laadt je browser
          rechtstreeks bij de webshop. Ook die webshop ontvangt je IP-adres en
          kan cookies plaatsen.
        </p>
      </Section>

      <Section page="cookies" n={5}>
        <p>
          Je kunt de opgeslagen gegevens verwijderen via de instellingen van je
          browser (meestal onder “Privacy” of “Sitegegevens”). Log op een
          gedeelde computer altijd uit; daarmee verdwijnt de kopie van je tuinen
          uit de browser. Na het wissen van je browsergegevens moet je opnieuw inloggen en kunnen voorkeuren terugvallen op de
          standaardwaarden.
        </p>
      </Section>

      <Section page="cookies" n={6}>
        <p>
          Hoe we met persoonsgegevens omgaan, staat in het{" "}
          <a href="/privacy">privacybeleid</a>. Vragen over dit beleid? Mail
          naar <a href={`mailto:${LEGAL_INFO.email}`}>{LEGAL_INFO.email}</a>.
        </p>
      </Section>

      <ContactBlock />
    </>
  );
}

export function LegalPage({
  page,
  theme,
  onToggleTheme,
}: {
  page: LegalPageKind;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [active, pick] = useActiveSection(page);
  const mobileTocRef = useRef<HTMLDetailsElement>(null);

  // De inhoud bestaat pas na het renderen, dus een link met #onderdeel zelf volgen.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    const jump = () => document.getElementById(id)?.scrollIntoView();
    jump();
    // Lettertypen verschuiven de tekst nog; daarna opnieuw uitlijnen.
    void document.fonts.ready.then(() => requestAnimationFrame(jump));
  }, []);

  // Links naar een onderdeel scrollen soepel en laten het adres met rust.
  const onSectionLink = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[href^='#']");
    const id = link?.getAttribute("href")?.slice(1);
    const section = id ? document.getElementById(id) : null;
    if (!id || !section) return;
    e.preventDefault();
    pick(id);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  };

  return (
    <div className="legal-shell" onClick={onSectionLink}>
      <Navbar
        className="navbar-legal"
        brand={
          <div className="legal-nav-brand">
            <a
              className="ge-back"
              href="/"
              title="Terug naar tuinen"
              aria-label="Terug naar tuinen"
            >
              <i className="fa-solid fa-arrow-left" aria-hidden="true" />
            </a>
            <div className="gl-brand">
              <LogoMark className="gl-mark" />
              <h1>oogstplan</h1>
            </div>
          </div>
        }
        actions={<ThemeToggle theme={theme} onToggle={onToggleTheme} />}
      />

      <main className="legal-doc">
        <header className="legal-head">
          <div>
            <h1 className="legal-title">{PAGE_TITLES[page]}</h1>
            <p className="legal-updated">Laatst bijgewerkt op {LEGAL_UPDATED}</p>
          </div>
          <nav className="legal-tabs" aria-label="Juridische pagina's">
            {(Object.keys(PAGE_TITLES) as LegalPageKind[]).map((kind) => (
              <a key={kind} href={PAGE_PATHS[kind]} aria-current={kind === page ? "page" : undefined}>
                {PAGE_TABS[kind]}
              </a>
            ))}
          </nav>
        </header>

        <ul className="legal-summary" aria-label="In het kort">
          {SUMMARIES[page].map(({ lead, text }) => (
            <li key={lead}>
              <strong>{lead}</strong>
              <span>{text}</span>
            </li>
          ))}
        </ul>

        <details className="legal-toc-mobile" ref={mobileTocRef}>
          <summary>
            Op deze pagina
            <i className="fa-solid fa-chevron-down" aria-hidden="true" />
          </summary>
          <TocLinks
            page={page}
            onPick={() => {
              if (mobileTocRef.current) mobileTocRef.current.open = false;
            }}
          />
        </details>

        <div className="legal-columns">
          <nav className="legal-toc" aria-label="Op deze pagina">
            <p>Op deze pagina</p>
            <TocLinks page={page} active={active} />
          </nav>
          <article className="legal-body">
            {page === "privacy" && <PrivacyContent />}
            {page === "voorwaarden" && <TermsContent />}
            {page === "cookies" && <CookiesContent />}
          </article>
        </div>
      </main>

      <PageLand>
        <LegalFooter />
      </PageLand>
    </div>
  );
}

export function LegalFooter() {
  return (
    <footer className="legal-footer">
      <span className="legal-footer-copy">
        <span>© {new Date().getFullYear()} {LEGAL_INFO.productName}</span>
      </span>
      <nav aria-label="Voettekst">
        <a href="/updates">Updates</a>
        <a href="/privacy">Privacy</a>
        <a href="/voorwaarden">Voorwaarden</a>
        <a href="/cookies">Cookies</a>
        <a href={`mailto:${LEGAL_INFO.email}`}>Contact</a>
      </nav>
    </footer>
  );
}
