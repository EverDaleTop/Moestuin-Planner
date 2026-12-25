// Deploy naar mijn.host (DirectAdmin) via SFTP. Uitleg: AGENTS.md
//   node scripts/deploy.mjs check      alleen lezen: login, app-map, live build
//   node scripts/deploy.mjs            bouwen, uploaden, herstarten, controleren
//   node scripts/deploy.mjs restart    alleen herstarten
//   node scripts/deploy.mjs rollback   vorige server + index.html terugzetten
// Vlaggen: --import-data (data/oogstplan-import.sql eenmalig in de lege database laden),
//          --allow-dirty (niet-gecommitte code), --force (site is al stuk)
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import SftpClient from "ssh2-sftp-client";

process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
dotenv.config({ path: ".env.deploy", quiet: true });

const args = process.argv.slice(2);
const mode = args.find((a) => !a.startsWith("--")) ?? "deploy";
const flags = new Set(args.filter((a) => a.startsWith("--")));
const env = process.env;
const HOST = env.DEPLOY_HOST || "s14.webhost.company";
const SITE = (env.DEPLOY_URL || "https://oogstplan.nl").replace(/\/$/, "");
// Vingerafdrukken van s14.webhost.company (ED25519, RSA, ECDSA).
const HOST_KEYS = (
  env.DEPLOY_HOST_KEYS ||
  "wXe+V9CT9YlqM9NKtZVVFW0yCML3MR6uIudEoQM59qs,chV2VUlJvXV9riZ2+NHV1B2gmd6UZaEg2TvHfPR0Dh4,TcIpkXvprBrKXFm5yX5irZdYR3CO+Fg+tcAqJSpvacM"
).split(",");
const BACKUPS = "deploy-backup";
const KEEP_BACKUPS = 5;

const IMPORT_FILE = "data/oogstplan-import.sql";

const sftp = new SftpClient();
const git = (cmd) => execSync(`git ${cmd}`, { encoding: "utf8" }).trim();
const join = (...parts) => path.posix.join(...parts);

async function connect() {
  if (!env.DEPLOY_USER || !env.DEPLOY_PASSWORD) {
    throw new Error("DEPLOY_USER of DEPLOY_PASSWORD ontbreekt. Laat de eigenaar .env.deploy invullen (zie AGENTS.md).");
  }
  await sftp.connect({
    host: HOST,
    port: Number(env.DEPLOY_PORT || 22),
    username: env.DEPLOY_USER,
    password: env.DEPLOY_PASSWORD,
    readyTimeout: 20000,
    retries: 0, // Nooit zelf opnieuw inloggen: mislukte logins kunnen een IP-ban geven.
    hostVerifier: (key) =>
      HOST_KEYS.includes(createHash("sha256").update(key).digest("base64").replace(/=+$/, "")),
  });
}

/** Map op de host waarin build/server.cjs staat. */
async function findApp() {
  const domain = "domains/oogstplan.nl";
  const candidates = env.DEPLOY_PATH
    ? [env.DEPLOY_PATH]
    : [".", domain, `${domain}/app`];
  const found = [];
  for (const dir of candidates) {
    if (await sftp.exists(join(dir, "build/server.cjs"))) found.push(await sftp.realPath(dir));
  }
  if (found.length === 1) return found[0];
  if (found.length) throw new Error(`Meerdere app-mappen: ${found.join(", ")}. Zet DEPLOY_PATH in .env.deploy.`);
  const names = (await sftp.list(".")).map((f) => f.name).join(", ");
  throw new Error(`Geen build/server.cjs in: ${candidates.join(", ")}. Zichtbaar na login: ${names || "(leeg)"}`);
}

async function get(url) {
  // GET, geen HEAD: HEAD / geeft op deze app 404.
  const res = await fetch(SITE + url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  return { ok: res.ok, status: res.status, text: await res.text() };
}

async function liveVersion() {
  try {
    const res = await get("/api/version");
    return res.ok ? JSON.parse(res.text) : null;
  } catch {
    return null;
  }
}
const liveBuild = async () => (await liveVersion())?.build ?? null;

/** Voorkomt uploaden naar een map die niet de draaiende site is. */
async function isLiveApp(app) {
  try {
    const remote = await sftp.get(join(app, "dist/index.html"));
    const live = await get("/");
    return live.ok && remote.toString("utf8").trim() === live.text.trim();
  } catch {
    return false;
  }
}

/** Eerst tijdelijk uploaden en dan hernoemen, zodat er nooit een half bestand staat. */
async function replaceFile(source, target) {
  const temp = `${target}.uploading`;
  await sftp.put(source, temp);
  try {
    await sftp.posixRename(temp, target);
  } catch {
    if (await sftp.exists(target)) await sftp.delete(target);
    await sftp.rename(temp, target);
  }
}

async function restart(app) {
  await sftp.mkdir(join(app, "tmp"), true);
  await sftp.put(Buffer.from(new Date().toISOString()), join(app, "tmp/restart.txt"));
}

async function listBackups(app) {
  const dir = join(app, BACKUPS);
  if (!(await sftp.exists(dir))) return [];
  return (await sftp.list(dir))
    .filter((f) => f.type === "d" && /^\d{14}$/.test(f.name))
    .map((f) => f.name)
    .sort()
    .reverse();
}

const BACKUP_FILES = ["build/server.cjs", "dist/index.html"];

async function backup(app) {
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const dir = join(app, BACKUPS, stamp);
  await sftp.mkdir(dir, true);
  for (const file of BACKUP_FILES) {
    if (await sftp.exists(join(app, file))) {
      await sftp.put(await sftp.get(join(app, file)), join(dir, path.posix.basename(file)));
    }
  }
  for (const old of (await listBackups(app)).slice(KEEP_BACKUPS)) {
    await sftp.rmdir(join(app, BACKUPS, old), true);
  }
  return stamp;
}

async function uploadDir(app, local) {
  const files = readdirSync(local, { recursive: true })
    .map((f) => String(f).replaceAll("\\", "/"))
    .filter((f) => statSync(join(local, f)).isFile() && f !== "index.html");
  // Assets eerst; index.html volgt als laatste, zodat hij nooit naar iets ontbrekends wijst.
  files.sort((a, b) => Number(b.startsWith("assets/")) - Number(a.startsWith("assets/")));

  const remoteSizes = new Map();
  for (const dir of new Set(files.map((f) => path.posix.dirname(f)))) {
    const remoteDir = join(app, local, dir);
    if (!(await sftp.exists(remoteDir))) await sftp.mkdir(remoteDir, true);
    for (const f of await sftp.list(remoteDir)) remoteSizes.set(join(dir, f.name), f.size);
  }
  // Assets hebben een hash in de naam: zelfde naam en grootte = zelfde bestand.
  const todo = files.filter(
    (f) => !(f.startsWith("assets/") && remoteSizes.get(f) === statSync(join(local, f)).size)
  );
  console.log(`Uploaden: ${local}, ${todo.length} bestanden (${files.length - todo.length} stonden er al)`);
  for (const f of todo) await replaceFile(join(local, f), join(app, local, f));
}

/** Rustig aan: hooguit 5 pogingen, zodat de host ons IP niet blokkeert. */
async function waitUntil(test) {
  for (const seconds of [5, 10, 15, 15, 15]) {
    await new Promise((r) => setTimeout(r, seconds * 1000));
    if (await test()) return true;
  }
  return false;
}

async function check() {
  await connect();
  const app = await findApp();
  console.log(`Login:      gelukt`);
  console.log(`App-map:    ${app}`);
  console.log(`Live site:  ${(await isLiveApp(app)) ? "hoort bij deze map" : "KOMT NIET OVEREEN met deze map"}`);
  console.log(`Live build: ${(await liveBuild()) ?? "onbekend (nog zonder /api/version)"}`);
  console.log(`Back-ups:   ${(await listBackups(app)).join(", ") || "geen"}`);
}

async function deploy() {
  const dirty = git("status --porcelain");
  console.log(`Branch ${git("branch --show-current") || "(detached)"}, commit ${git("rev-parse --short HEAD")}`);
  if (dirty && !flags.has("--allow-dirty")) {
    throw new Error(
      `Er zijn ${dirty.split("\n").length} niet-gecommitte wijzigingen. Commit eerst, of draai na akkoord van de eigenaar: node scripts/deploy.mjs --allow-dirty`
    );
  }
  const localEnv = existsSync(".env") ? dotenv.parse(readFileSync(".env")) : {};
  if (!env.VITE_GOOGLE_CLIENT_ID && !localEnv.VITE_GOOGLE_CLIENT_ID) {
    throw new Error("VITE_GOOGLE_CLIENT_ID ontbreekt (.env): Google-login zou live stukgaan.");
  }

  const importData = flags.has("--import-data");

  // Eerst host controleren, dan pas bouwen: fouten zijn zo snel zichtbaar.
  await connect();
  const app = await findApp();
  if (!(await isLiveApp(app)) && !flags.has("--force")) {
    throw new Error(`${app} hoort niet aantoonbaar bij ${SITE}. Controleer DEPLOY_PATH; Alleen als de site al stuk is: node scripts/deploy.mjs --force`);
  }

  const id = `${git("rev-parse --short HEAD")}${dirty ? "-dirty" : ""}-${Date.now()}`;
  const options = { stdio: "inherit", env: { ...env, BUILD_ID: id, DEPLOY_PASSWORD: "" } };
  execSync("npm run build", options);
  execSync("npm run build:server", options);

  // Zelfde verbinding als hierboven: één login per deploy.
  console.log(`Back-up:    ${await backup(app)}`);
  await uploadDir(app, "dist");
  // De webserver serveert public/ zelf, vóór de Node-app: anders blijft daar een oude sw.js staan.
  await uploadDir(app, "public");
  if (importData) {
    // Pas nu exporteren, zodat wijzigingen van zonet nog meegaan.
    execSync("npm run db:export", options);
    await replaceFile(IMPORT_FILE, join(app, IMPORT_FILE));
  }
  await replaceFile("build/server.cjs", join(app, "build/server.cjs"));
  await replaceFile("dist/index.html", join(app, "dist/index.html"));
  await restart(app);
  console.log("Herstart aangevraagd, wachten op de nieuwe build...");
  if (!(await waitUntil(async () => (await liveBuild()) === id))) {
    throw new Error(
      "Bestanden staan online, maar de nieuwe server draait niet aantoonbaar. Herstart de Node.js-app in DirectAdmin; " +
        `kijk daarna op ${SITE}/api/version (verwacht: ${id}). Site stuk? npm run deploy:rollback`
    );
  }
  // De server verwijdert het bestand zodra alles erin staat.
  if (importData) {
    if (await sftp.exists(join(app, IMPORT_FILE))) throw new Error(`De import is niet uitgevoerd: ${IMPORT_FILE} staat nog op de host.`);
    console.log("IMPORT_OK   gegevens staan in de database");
  }
  if (!(await get("/")).ok) throw new Error("De server draait, maar de homepage geeft een fout. Overweeg npm run deploy:rollback");
  const liveSw = await get("/sw.js").catch(() => null);
  if (liveSw?.text !== readFileSync("dist/sw.js", "utf8")) {
    console.warn("LET OP: de live sw.js is niet die van deze build. Controleer public/sw.js op de host.");
  }
  console.log(`DEPLOY_OK   ${SITE} draait build ${id}`);
}

async function rollback() {
  await connect();
  const app = await findApp();
  const [latest] = await listBackups(app);
  if (!latest) throw new Error("Geen back-up op de host gevonden.");
  let server = "";
  for (const file of BACKUP_FILES) {
    const saved = join(app, BACKUPS, latest, path.posix.basename(file));
    if (!(await sftp.exists(saved))) continue;
    const content = await sftp.get(saved);
    if (file === "build/server.cjs") server = content.toString("utf8");
    await replaceFile(content, join(app, file));
  }
  // Verbruikt: een tweede rollback gaat zo nog een versie verder terug.
  await sftp.rmdir(join(app, BACKUPS, latest), true);
  await restart(app);
  const ok = await waitUntil(async () => {
    const build = await liveBuild();
    // Builds van vóór dit script hebben geen /api/version.
    if (build) return server.includes(build);
    return !server.includes("/api/version") && (await get("/").catch(() => ({}))).ok === true;
  });
  if (!ok) throw new Error(`Back-up ${latest} staat terug, maar draait niet aantoonbaar. Herstart de Node.js-app in DirectAdmin.`);
  console.log(`ROLLBACK_OK back-up ${latest} draait weer`);
}

async function restartOnly() {
  await connect();
  const app = await findApp();
  const before = (await liveVersion())?.startedAt;
  await restart(app);
  console.log("Herstart aangevraagd, wachten op een nieuwe starttijd...");
  let now;
  const ok = await waitUntil(async () => {
    now = (await liveVersion())?.startedAt;
    return Boolean(now) && now !== before;
  });
  if (!ok) {
    throw new Error("Herstart is aangevraagd, maar niet aantoonbaar gebeurd. Herstart de Node.js-app in DirectAdmin.");
  }
  console.log(`RESTART_OK  gestart om ${now}`);
}

const modes = { check, deploy, restart: restartOnly, rollback };
try {
  if (!Object.hasOwn(modes, mode)) throw new Error(`Onbekende opdracht: ${mode}. Kies check, deploy, restart of rollback.`);
  await modes[mode]();
} catch (err) {
  console.error(`FOUT: ${err.message}`);
  process.exitCode = 1;
} finally {
  await sftp.end().catch(() => {});
}
