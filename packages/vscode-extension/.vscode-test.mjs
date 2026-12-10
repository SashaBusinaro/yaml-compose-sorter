import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig } from "@vscode/test-cli";

function freshUserDataDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export default defineConfig([
  {
    label: "Template activation",
    version: "1.101.0",
    files: "out/test/activation.test.js",
    launchArgs: ["--user-data-dir", freshUserDataDir("dcs-act-")]
  },
  {
    label: "Integration",
    version: "1.101.0",
    files: "out/test/extension.test.js",
    launchArgs: ["--user-data-dir", freshUserDataDir("dcs-int-")]
  }
]);
