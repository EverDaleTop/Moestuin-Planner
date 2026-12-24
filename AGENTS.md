# Instructies voor AI-agents: Oogstplan

Geldt voor elke AI (Claude, Codex, Cursor, Copilot, opencode, enz.).

## Live zetten

De site <https://oogstplan.nl> draait als Node.js-app bij mijn.host (DirectAdmin).
Op de host is **geen shell**: poort 22 is alleen SFTP met wachtwoord. `ssh`, `git pull`
en `npm ci` werken daar niet. Gebruik altijd het script:

| Opdracht | Wat het doet |
| --- | --- |
| `npm run deploy:check` | Alleen lezen: test de login, zoekt de app-map, toont de live build |
| `npm run deploy` | Bouwt, maakt een back-up, uploadt, herstart en controleert |
| `npm run deploy:restart` | Alleen herstarten, zonder nieuwe code |
| `npm run deploy:rollback` | Zet de vorige server en `index.html` terug en herstart |

### Stappen

1. Deploy alleen als de eigenaar daar in dit gesprek om vraagt. Een deploy is direct live.
2. Controleer branch en `git status`. Het script zet live wat in de werkmap staat, niet wat op
   GitHub staat. Noem de branch als dat niet `main` is.
3. Draai `npm run deploy:check`. Stop als die een fout geeft of "KOMT NIET OVEREEN" meldt.
4. Draai `npm run deploy`.
5. Het is pas gelukt bij `DEPLOY_OK`. Meld anders de letterlijke fout.

### Herstarten

Na een deploy gaat dit vanzelf. Los herstarten: `npm run deploy:restart` (gelukt bij `RESTART_OK`).
Het script uploadt `tmp/restart.txt` en wacht tot `/api/version` een nieuwe build
of starttijd meldt. Blijft dat uit, dan moet de eigenaar herstarten via DirectAdmin → Extra Features →
Setup Node.js App → Restart. Alleen gewijzigde omgevingsvariabelen? Die staan in DirectAdmin
en vragen ook daar om een herstart.

### Zo min mogelijk verzoeken (anders volgt een IP-ban)

De host kan het IP van de eigenaar blokkeren bij te veel verzoeken of mislukte logins.

- Draai elke deploy-opdracht hooguit één keer per keer dat het nodig is, nooit in een lus of
  tegelijk met een andere.
- Mislukt de login of verbinding? Probeer niet opnieuw. Stop en meld het aan de eigenaar.
- Scan geen poorten, probeer geen andere gebruikers of keys, en doe geen load- of crawltests op
  de site of op DirectAdmin.
- Het script controleert zelf al of de site draait. Doe daarna hooguit één extra verzoek.
- Test wijzigingen aan het script of de site lokaal, niet op de host.

### Regels

- Vraag nooit om het wachtwoord in de chat. De eigenaar vult zelf `.env.deploy` in.
- Toon of commit `.env` en `.env.deploy` nooit, en upload ze niet.
- Alleen na akkoord van de eigenaar, en precies zo (via `npm run` komt de vlag niet door):
  - `node scripts/deploy.mjs --allow-dirty`: ook niet-gecommitte code live zetten;
  - `node scripts/deploy.mjs --force`: controle of de app-map bij de live site hoort overslaan.
- Mislukt een deploy? Zoek eerst de oorzaak of doe een rollback. Blijf niet herhalen: elke poging
  maakt een back-up van wat er dan staat en alleen de laatste 5 blijven bewaard.
- Verwijder `node_modules` op de host niet; oudere builds hebben die map nodig na een rollback.
- Een rollback zet geen database terug. De server maakt ontbrekende tabellen zelf aan bij het
  starten; meld wijzigingen in `server/mysqlInit.ts` vóór de deploy.

### Problemen

| Melding | Oplossing |
| --- | --- |
| `DEPLOY_USER of DEPLOY_PASSWORD ontbreekt` | Eigenaar vult `.env.deploy` in (zie HOSTING.md §3) |
| `All configured authentication methods failed` | Gebruiker of wachtwoord klopt niet, of het FTP-account mag geen SFTP |
| `Geen build/server.cjs in` | Zet `DEPLOY_PATH` op de Application root uit DirectAdmin, gezien vanaf de FTP-login |
| `Host denied (verification failed)` | De serversleutel is veranderd. Niet omzeilen; laat de eigenaar dit navragen bij mijn.host |
| Site stuk na deploy | `npm run deploy:rollback` |

## Goed om te weten

- `build/server.cjs` bevat alle npm-pakketten behalve Playwright (productlinks uitlezen).
  Dat pakket moet los op de host staan; ontbreekt het, dan werkt alleen die functie niet.
- Meer over hosting, database en lokaal ontwikkelen: [HOSTING.md](./HOSTING.md).
