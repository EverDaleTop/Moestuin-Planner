import { build } from "esbuild";

await build({
  entryPoints: ["server/index.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outfile: "build/server.cjs",
  sourcemap: true,
  logLevel: "info",
  // Alles meebundelen: op de host is geen shell, dus ook geen `npm ci`.
  // Alleen Playwright (met eigen browser) kan niet mee; dat wordt lui geladen.
  external: ["playwright"],
  define: {
    __BUILD_ID__: JSON.stringify(process.env.BUILD_ID || "lokaal"),
    // In CommonJS bestaat import.meta niet; server/index.ts gebruikt daar __dirname.
    "import.meta.url": "undefined",
  },
});
