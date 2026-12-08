import * as esbuild from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const production = process.argv.includes("--production");
const extensionDir = path.dirname(fileURLToPath(import.meta.url));
const schemaSource = path.resolve(extensionDir, "../docker-compose-sorter/schema.json");
const schemaTarget = path.resolve(extensionDir, "dist/schema.json");

await esbuild.build({
  entryPoints: ["src/extension.ts"],
  bundle: true,
  format: "cjs",
  minify: production,
  sourcemap: !production,
  sourcesContent: false,
  platform: "node",
  target: "node20",
  outfile: "dist/extension.js",
  external: ["vscode"],
  logLevel: "info"
});

mkdirSync(path.dirname(schemaTarget), { recursive: true });
copyFileSync(schemaSource, schemaTarget);
