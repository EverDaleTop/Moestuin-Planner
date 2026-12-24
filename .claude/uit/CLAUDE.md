# Oogstplan

## Modelkeuze

De gebruiker vraagt je hierbij uitdrukkelijk om subagents te gebruiken. Vraag niet eerst om toestemming.
Bepaal vóór je eerste zoek- of leesactie welke regel geldt:

1. **Alleen zoeken of uitleg (geen wijziging) over meer dan 3 bestanden:** start ALTIJD eerst `zoeker` (Haiku). Doe dat zoekwerk niet zelf. Dit geldt ook voor vragen als "hoe werkt X" of "waar staat Y" als je de bestanden nog niet kent.
2. **Afgebakende wijziging in 2 of meer bestanden, of een normale bugfix:** laat `bouwer` (Sonnet) die uitvoeren.
3. **Auth, rechten, database, sync, realtime, deploy, beveiliging, architectuur of een lastige bug:** laat `expert` (Opus) wijzigingen en diepgaande analyse doen. Deze regel gaat vóór regel 2. Alleen iets opzoeken in die code valt onder regel 1.

Doe het alleen zelf als:

- het een vraag is waarvoor je geen code hoeft te lezen;
- je hooguit 3 bekende bestanden hoeft te lezen;
- het een kleine wijziging in één bestand is die niet onder regel 3 valt;
- de gebruiker vraagt om geen subagent te gebruiken.

Werkwijze:

- Bij wijzigingen (regel 2 en 3): start `bouwer` of `expert` direct, zonder eerst `zoeker`.
- Is er al onderzocht? Geef de bevindingen met `bestand:regel` mee en zeg dat de agent dat onderzoek niet overdoet.
- Meld in één zin welke agent je start en waarom.
- Geef de subagent alle nodige context mee; die ziet het gesprek niet.
- Doe het werk van de subagent niet over. Controleer alleen de belangrijkste conclusies of de diff.
- Laat nooit twee subagents tegelijk dezelfde bestanden wijzigen.
- Ben je zelf een subagent? Voer je opdracht dan zelf uit en start geen andere subagents.
