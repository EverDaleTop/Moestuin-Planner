import "dotenv/config";
import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JsonStore, type DataStore } from "./db.ts";
import { MysqlStore } from "./mysqlStore.ts";
import { AuthService } from "./auth.ts";
import { createRouter } from "./routes.ts";
import { WsHub } from "./ws.ts";

// Ingebakken door scripts/build-server.mjs; bewijst na een deploy welke build draait.
declare const __BUILD_ID__: string | undefined;
const BUILD_ID = typeof __BUILD_ID__ === "undefined" ? "dev" : __BUILD_ID__;
// De host zet NODE_ENV niet; een gebouwde server is altijd productie.
const PRODUCTION = process.env.NODE_ENV === "production" || typeof __BUILD_ID__ !== "undefined";
const STARTED_AT = new Date().toISOString();

const currentDir =
  typeof __dirname !== "undefined"
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));
// `npm run dev` geeft --port mee: preview-tools zetten PORT soms op de Vite-poort.
const portArg = process.argv.find((arg) => arg.startsWith("--port="))?.slice("--port=".length);
const PORT = Number(portArg ?? process.env.PORT ?? 3001);
const APP_URL = (process.env.APP_URL ?? "").replace(/\/$/, "");
const DATA_FILE = process.env.DATA_FILE ?? path.join(currentDir, "..", "data", "db.json");

async function openStore(): Promise<{ store: DataStore; label: string }> {
  const mode = (process.env.DATA_STORE ?? "").trim().toLowerCase();
  if (!["", "auto", "mysql", "json"].includes(mode)) {
    throw new Error(`Onbekende DATA_STORE: ${mode}. Gebruik auto, mysql of json.`);
  }

  // auto: productie MySQL, lokaal de JSON-file.
  // Productie valt nooit stil terug op JSON: de site zou dan leeg lijken.
  const useMysql =
    mode === "mysql" ||
    (mode !== "json" && PRODUCTION) ||
    (!mode && MysqlStore.isConfigured());
  if (!useMysql) return { store: await JsonStore.open(DATA_FILE), label: DATA_FILE };

  const store = await MysqlStore.openFromEnv();
  if (!store) throw new Error("MySQL is gekozen, maar DB_NAME en DB_USER ontbreken.");
  await MysqlStore.importFile(path.join(currentDir, "..", "data", "oogstplan-import.sql"));
  return { store, label: `MySQL (${process.env.DB_NAME})` };
}

async function main(): Promise<void> {
  const { store, label } = await openStore();
  console.log(`Data: ${label}`);
  const auth = new AuthService(store);

  const app = express();
  app.use(express.json({ limit: "5mb" }));

  const server = createServer(app);
  const ws = new WsHub(server, store, auth);

  app.get("/api/version", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ build: BUILD_ID, startedAt: STARTED_AT });
  });
  app.use(createRouter(store, auth, ws));

  // In production the built frontend lives in dist/ next to the server.
  const distDir = path.join(currentDir, "..", "dist");
  const indexHtml = path.join(distDir, "index.html");
  // Gehashte assets (app-*.js/css) mogen lang gecachet worden; index.html
  // nooit, zodat een nieuwe build altijd wordt opgepikt na herladen.
  app.use(
    "/assets",
    express.static(path.join(distDir, "assets"), {
      maxAge: "1y",
      immutable: true,
    })
  );
  // Zelf-gehoste lettertypen: één maand cachen (bestandsnamen zijn stabiel).
  app.use(
    "/fonts",
    express.static(path.join(distDir, "fonts"), { maxAge: "30d" })
  );
  app.use(express.static(distDir, { index: false }));
  // SPA fallback (Express 5: use a middleware instead of a "*" route)
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api") || req.path.startsWith("/ws")) {
      return next();
    }
    res.sendFile(
      indexHtml,
      { headers: { "Cache-Control": "no-store" } },
      (err) => err && next()
    );
  });

  server.listen(PORT, () => {
    console.log(
      APP_URL
        ? `Oogstplan server draait op ${APP_URL}`
        : `Oogstplan server draait op http://localhost:${PORT}`
    );
  });

  const shutdown = () => {
    // MysqlStore heeft geen flush; JsonStore wel.
    const maybeFlush = (store as { flush?: () => Promise<void> }).flush;
    if (maybeFlush) void maybeFlush.call(store).finally(() => process.exit(0));
    else process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
