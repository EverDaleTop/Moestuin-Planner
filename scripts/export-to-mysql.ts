/**
 * Zet bestaande gegevens om naar een SQL-bestand voor MySQL/MariaDB.
 * De database op de host is alleen daar bereikbaar; importeer het bestand dus via phpMyAdmin.
 *
 * Supabase:  npm run db:export                     (SUPABASE_URL en SUPABASE_SERVICE_ROLE_KEY uit .env)
 * JSON:      npm run db:export -- data/db.json
 *
 * Leest alleen; de bron verandert niet. Het resultaat bevat wachtwoordhashes en sessies:
 * nooit committen (data/ staat in .gitignore) en na de import verwijderen.
 */
import "dotenv/config";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { format } from "mysql2";
import { SCHEMA, normalizeStoredGarden } from "../server/mysqlStore.ts";
import { DEFAULT_CROP_CATALOG, dedupeCatalog, seedCatalog } from "../src/storage.ts";
import type { Crop, Garden } from "../src/types.ts";
import type { Db, Session, StoredUser } from "../server/types.ts";

const OUT_FILE = path.join("data", "oogstplan-import.sql");
const PAGE = 500;

async function readSupabase(): Promise<Db> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL of SUPABASE_SERVICE_ROLE_KEY ontbreekt in .env.");
  const sb = createClient(url, key, { auth: { persistSession: false } });

  // Supabase geeft hooguit 1000 rijen per verzoek en kapt de rest stil af.
  const readAll = async (table: string, keyColumn: string): Promise<[string, any][]> => {
    const out: [string, any][] = [];
    for (;;) {
      const { data, error } = await sb
        .from(table)
        .select("*")
        .order(keyColumn)
        .range(out.length, out.length + PAGE - 1);
      if (error) throw new Error(`Supabase ${table} lezen mislukt: ${error.message}`);
      if (data.length === 0) return out;
      for (const row of data as any[]) out.push([row[keyColumn], row.data]);
    }
  };

  // Tuinen vóór gebruikers: een nieuwe tuin heeft dan altijd zijn eigenaar in de export.
  const sessions = await readAll("app_sessions", "token");
  const gardens = await readAll("app_gardens", "id");
  const state = new Map(await readAll("app_state", "key"));
  const users = await readAll("app_users", "id");
  const catalog = (state.get("cropCatalog") as Crop[] | undefined) ?? [];
  return {
    users: users.map(([, data]) => data as StoredUser),
    sessions: sessions.map(([, data]) => data as Session),
    gardens: gardens.map(([, data]) => data as Garden),
    cropCatalog: catalog.length > 0 ? catalog : DEFAULT_CROP_CATALOG,
    catalogDeleted: (state.get("cropCatalogDeleted") as Record<string, number>) ?? {},
  };
}

async function readJson(file: string): Promise<Db> {
  const db = JSON.parse(await fs.readFile(file, "utf8")) as Partial<Db>;
  return {
    users: db.users ?? [],
    sessions: db.sessions ?? [],
    gardens: db.gardens ?? [],
    cropCatalog: db.cropCatalog?.length ? db.cropCatalog : DEFAULT_CROP_CATALOG,
    catalogDeleted: db.catalogDeleted ?? {},
  };
}

function toSql(db: Db): string {
  const userIds = new Set(db.users.map((u) => u.id));
  const lines: string[] = [];
  // Gewone INSERT's: een botsing stopt de import in plaats van een account te overschrijven.
  const insert = (table: string, columns: string, values: unknown[]) =>
    lines.push(`${format(`INSERT INTO ${table} (${columns}) VALUES (?)`, [values])};`);

  for (const u of db.users) {
    insert("users", "id, username_lower, data, created_at", [
      u.id, u.username.trim().toLowerCase(), JSON.stringify(u), u.createdAt,
    ]);
  }
  for (const s of db.sessions) {
    if (!userIds.has(s.userId)) {
      console.warn("Overgeslagen: sessie van een verwijderde gebruiker");
      continue;
    }
    insert("sessions", "token, user_id, data, created_at", [
      s.token, s.userId, JSON.stringify(s), s.createdAt,
    ]);
  }
  for (const raw of db.gardens) {
    if (!userIds.has(raw.ownerId)) {
      console.warn(`Overgeslagen: tuin ${raw.id}, eigenaar bestaat niet meer`);
      continue;
    }
    const g = normalizeStoredGarden({
      ...raw,
      cropCatalog: dedupeCatalog(
        seedCatalog(raw.cropCatalog ?? [], db.cropCatalog, raw.deleted?.catalog)
      ),
      sharedWith: [...new Set(raw.sharedWith ?? [])].filter((id) => userIds.has(id)),
    });
    insert("gardens", "id, owner_id, name, data, created_at, updated_at", [
      g.id, g.ownerId, g.name, JSON.stringify(g), g.createdAt, g.updatedAt ?? g.createdAt,
    ]);
    for (const userId of g.sharedWith) {
      if (userId !== g.ownerId) insert("garden_members", "garden_id, user_id", [g.id, userId]);
    }
  }
  // De server vult deze twee bij de eerste start al met standaardwaarden: die mogen weg.
  for (const [key, value] of [
    ["cropCatalog", dedupeCatalog(db.cropCatalog)],
    ["catalogDeleted", db.catalogDeleted],
  ] as const) {
    lines.push(
      `${format("INSERT INTO app_state (state_key, data) VALUES (?) ON DUPLICATE KEY UPDATE data = VALUES(data)", [[key, JSON.stringify(value)]])};`
    );
  }

  return [
    "SET NAMES utf8mb4;",
    ...SCHEMA.map((statement) => `${statement};`),
    "START TRANSACTION;",
    ...lines,
    "COMMIT;",
    "",
  ].join("\n");
}

const jsonFile = process.argv[2];
const db = jsonFile ? await readJson(jsonFile) : await readSupabase();
await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
await fs.writeFile(OUT_FILE, toSql(db));
console.log(
  `${OUT_FILE}: ${db.users.length} gebruikers, ${db.sessions.length} sessies, ${db.gardens.length} tuinen.`
);
