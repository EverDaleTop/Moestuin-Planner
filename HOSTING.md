# Hosten op mijn.host / DirectAdmin + lokaal ontwikkelen

De app gebruikt dezelfde code lokaal en op de hosting. Alleen de omgevings­variabelen verschillen. De server kiest de opslag via `DATA_STORE`.

## 1. Database aanmaken in DirectAdmin

1. Log in op DirectAdmin.
2. Ga naar **MySQL Management**.
3. Maak een database aan, bijvoorbeeld `oogstplan`.
4. Maak een databasegebruiker aan met een sterk wachtwoord.
5. Koppel de gebruiker aan de database met **alle rechten** op die database.
6. Noteer:
   - databasenaam (vaak met accountprefix, bijvoorbeeld `gebruiker_oogstplan`);
   - gebruikersnaam (bijvoorbeeld `gebruiker_oogstplan`);
   - wachtwoord;
   - host: meestal `localhost`.

De tabellen hoef je niet handmatig aan te maken. De server doet dat bij de eerste start automatisch met `CREATE TABLE IF NOT EXISTS`. Bij latere starts gebeurt er niets meer.

## 2. Node.js-app aanmaken

Heb je al gegevens in Supabase of JSON? Volg dan eerst hoofdstuk 5.

1. Ga in DirectAdmin naar **Extra Features → Setup Node.js App**.
2. Kies **Create Application**.
3. Kies Node.js 20 of 22.
4. Application root: de map waar de app komt, bijvoorbeeld:
   `/home/GEBRUIKER/domains/JOUWDOMEIN.nl/app`
5. Application URL: je domein of subdomein.
6. Application startup file: `build/server.cjs`.
7. Voeg deze environment variables toe:

```env
NODE_ENV=production
APP_URL=https://oogstplan.nl
DATA_STORE=auto
DB_HOST=localhost
DB_PORT=3306
DB_NAME=GEBRUIKER_oogstplan
DB_USER=GEBRUIKER_oogstplan
DB_PASSWORD=je-sterke-wachtwoord
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
VITE_GOOGLE_CLIENT_ID=...apps.googleusercontent.com
```

`VITE_GOOGLE_CLIENT_ID` is nodig tijdens `npm run build`; de frontend neemt hem mee de build in.

### Google-login

De app gebruikt directe Google-login via Google Identity Services.

Zet in Google Cloud Console bij je OAuth Client ID (type Web):

- **Authorized JavaScript origins:** `https://oogstplan.nl`
- voor lokaal testen ook: `http://localhost:5173`

Een redirect-URI is hiervoor niet nodig. De **client secret** is voor deze
ID-token-login ook niet nodig; bewaar die veilig en zet hem nooit in een
`VITE_`-variabele of in de frontend.

Staat de OAuth-consent screen nog op **Testing**? Voeg dan je testaccounts toe
als test user, of publiceer de app. Anders kunnen alleen test users inloggen.

Laat `PORT` leeg; DirectAdmin/Passenger geeft die meestal zelf door. Werkt de app niet, zet dan `PORT=3001`.

## 3. Code op de server zetten

Dit pakket heeft geen SSH-shell, alleen SFTP. Een script bouwt lokaal, uploadt en herstart.

Eenmalig instellen:

1. Maak in DirectAdmin bij **FTP Management** een apart account met een sterk wachtwoord. Kies als
   map (custom) de Application root van de Node.js-app.
2. Kopieer `.env.deploy.example` naar `.env.deploy` en vul gebruiker en wachtwoord in. De
   gebruikersnaam is meestal `naam@oogstplan.nl`. Dit bestand wordt nooit gecommit.
3. Test met `npm run deploy:check`.

Daarna bij elke update:

```bash
npm run deploy
```

Terugdraaien kan met `npm run deploy:rollback`. Regels en foutoplossing staan in [AGENTS.md](./AGENTS.md).

Via GitHub kan ook: zet de secrets `DEPLOY_USER`, `DEPLOY_PASSWORD` en `VITE_GOOGLE_CLIENT_ID`
(en zo nodig `DEPLOY_PATH`) en start de workflow **Deploy naar DirectAdmin**.

## 4. Controleren of de tabellen gemaakt zijn

Na de eerste start zou de app moeten loggen:

```text
Data: MySQL (GEBRUIKER_oogstplan)
```

Je kunt optioneel handmatig initialiseren (vanaf een computer die bij de database kan):

```bash
npm run db:init
```

Daarna staan deze tabellen in de database:

- `users`
- `sessions`
- `gardens`
- `garden_members`
- `app_state`

## 5. Bestaande data overzetten

De database is alleen op de host zelf bereikbaar. De server leest de data daarom zelf één keer in:

```bash
node scripts/deploy.mjs --import-data
```

Dit exporteert Supabase (keys in `.env`) naar `data/oogstplan-import.sql`, zet dat bestand met de
nieuwe code op de host en herstart. De server laadt het in de lege database en verwijdert het.
Gelukt bij `IMPORT_OK`. Staan er al accounts in de database, dan start de server niet en verandert
er niets; doe dan `npm run deploy:rollback` en verwijder het bestand van de host.

- Alleen het bestand maken: `npm run db:export`, of van JSON: `npm run db:export -- data/db.json`.
- Verwijder daarna ook het lokale bestand: er staan wachtwoordhashes en sessies in.

## 6. Lokaal ontwikkelen

```bash
npm install
npm run dev
```

De frontend draait via Vite en de server automatisch op poort 3101. Met `DATA_STORE=auto` en
zonder `NODE_ENV` gebruikt de server lokaal `data/db.json`, los van de live gegevens.

Wil je lokaal MySQL testen, zet dan in `.env` tijdelijk:

```env
DATA_STORE=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=oogstplan_lokaal
DB_USER=root
DB_PASSWORD=
```

En zet daarna `DATA_STORE` weer terug op `auto`.

## 7. Belangrijk

- Zet poort 3306 nooit openbaar open.
- Gebruik geen MySQL-rootaccount voor de app.
- Maak vooraf een backup van bestaande data.
- Test na deployment: inloggen, tuin openen, taak toevoegen, pagina verversen en de server herstarten.
- WebSockets voor live samenwerken worden door DirectAdmin/Node ondersteund, maar test dit na de eerste deployment.
