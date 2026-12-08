import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Readable } from "node:stream";
import { runCli, type CliIo } from "../src/cli/runner";

const PACKAGE_ROOT = path.resolve(__dirname, "../..");
const PACKAGE_JSON_PATH = path.join(PACKAGE_ROOT, "package.json");
const DIST_CLI_ENTRY = path.join(PACKAGE_ROOT, "dist/cli/index.js");
const PACKAGE_VERSION = (
  JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8")) as {
    version: string;
  }
).version;

const UNSORTED_LF = [
  "services:",
  "  web:",
  "    ports:",
  '      - "80:80"',
  "    image: nginx:alpine",
  ""
].join("\n");

const SORTED_LF = [
  "services:",
  "  web:",
  "    image: nginx:alpine",
  "    ports:",
  '      - "80:80"',
  ""
].join("\n");

const UNSORTED_CRLF = UNSORTED_LF.replace(/\n/g, "\r\n");
const SORTED_CRLF = SORTED_LF.replace(/\n/g, "\r\n");

const UNSORTED_BOM_CRLF = `\uFEFF${UNSORTED_CRLF}`;
const SORTED_BOM_CRLF = `\uFEFF${SORTED_CRLF}`;

const INVALID_YAML = "services:\n  web:\n    image: [unclosed\n";

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "compose-sorter-cli-test-"));
}

async function execRunCli(
  argv: string[],
  options: {
    cwd?: string;
    stdinText?: string;
    isTTY?: boolean;
    stopDir?: string;
    version?: string;
  } = {}
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  let stdout = "";
  let stderr = "";

  const io: CliIo = {
    cwd: options.cwd,
    stdin: Readable.from(
      options.stdinText !== undefined ? [Buffer.from(options.stdinText, "utf8")] : []
    ),
    stdout: {
      write(chunk: string): boolean {
        stdout += chunk;
        return true;
      }
    },
    stderr: {
      write(chunk: string): boolean {
        stderr += chunk;
        return true;
      }
    },
    isTTY: options.isTTY ?? false,
    stopDir: options.stopDir,
    version: options.version
  };

  const exitCode = await runCli(argv, io);
  return { exitCode, stdout, stderr };
}

suite("Standalone CLI Test Suite", () => {
  const tempDirs: string[] = [];

  function makeWorkspace(): string {
    const dir = createTempDir();
    tempDirs.push(dir);
    return dir;
  }

  teardown(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  suite("Help, version, and argument validation", () => {
    test("--help and -h print usage to stdout and exit 0", async () => {
      for (const flag of ["--help", "-h"]) {
        const res = await execRunCli([flag], { isTTY: true });
        assert.strictEqual(res.exitCode, 0);
        assert.match(res.stdout, /^Usage: docker-compose-sorter/m);
        assert.strictEqual(res.stderr, "");
      }
    });

    test("--version and -v print package.json version to stdout and exit 0", async () => {
      for (const flag of ["--version", "-v"]) {
        const res = await execRunCli([flag], { isTTY: true });
        assert.strictEqual(res.exitCode, 0);
        assert.strictEqual(res.stdout, `${PACKAGE_VERSION}\n`);
        assert.strictEqual(res.stderr, "");
      }
    });

    test("unknown flags return concise error on stderr and exit 2 without stack trace", async () => {
      const res = await execRunCli(["--does-not-exist"]);
      assert.strictEqual(res.exitCode, 2);
      assert.strictEqual(res.stdout, "");
      assert.match(res.stderr, /^\[error\] /);
      assert.ok(!res.stderr.includes("\n    at "));
    });

    test("rejects mutually exclusive --write and --check", async () => {
      const res = await execRunCli(["--write", "--check", "compose.yaml"]);
      assert.strictEqual(res.exitCode, 2);
      assert.match(res.stderr, /Cannot combine --write and --check/);
    });

    test("rejects mutually exclusive --config and --no-config", async () => {
      const res = await execRunCli(["--config", "a.json", "--no-config", "compose.yaml"]);
      assert.strictEqual(res.exitCode, 2);
      assert.match(res.stderr, /Cannot combine --config and --no-config/);
    });

    test("rejects invalid --indent values", async () => {
      for (const bad of ["0", "-2", "2foo", "17", "2.5", "", " 2"]) {
        const res = await execRunCli([`--indent=${bad}`, "compose.yaml"]);
        assert.strictEqual(res.exitCode, 2, `Expected exit 2 for --indent=${JSON.stringify(bad)}`);
        assert.match(res.stderr, /Invalid --indent/);
      }

      const ambiguousNegative = await execRunCli(["--indent", "-2", "compose.yaml"]);
      assert.strictEqual(ambiguousNegative.exitCode, 2);
      assert.match(ambiguousNegative.stderr, /^\[error\] /);
    });

    test("0 positional args on interactive TTY prints usage to stderr and exits 2", async () => {
      const res = await execRunCli([], { isTTY: true });
      assert.strictEqual(res.exitCode, 2);
      assert.strictEqual(res.stdout, "");
      assert.match(res.stderr, /^Usage: docker-compose-sorter/m);
    });

    test("--write with 0 files or stdin exits 2", async () => {
      const zeroFiles = await execRunCli(["--write"], { isTTY: false });
      assert.strictEqual(zeroFiles.exitCode, 2);
      assert.match(zeroFiles.stderr, /--write requires at least one file/);

      const dash = await execRunCli(["--write", "-"], { isTTY: false });
      assert.strictEqual(dash.exitCode, 2);
      assert.match(dash.stderr, /Cannot use --write when reading from stdin/);

      const stdinFp = await execRunCli(["--write", "--stdin-filepath", "compose.yaml"], {
        isTTY: false
      });
      assert.strictEqual(stdinFp.exitCode, 2);
      assert.match(stdinFp.stderr, /Cannot use --write when reading from stdin/);
    });

    test("--stdin-filepath combined with file arguments exits 2", async () => {
      const res = await execRunCli(["--stdin-filepath", "virtual.yaml", "real.yaml"]);
      assert.strictEqual(res.exitCode, 2);
      assert.match(res.stderr, /Cannot combine --stdin-filepath with file arguments/);
    });

    test("multiple files without --write or --check exits 2 with suggestion", async () => {
      const res = await execRunCli(["a.yaml", "b.yaml"]);
      assert.strictEqual(res.exitCode, 2);
      assert.match(res.stderr, /--write/);
      assert.match(res.stderr, /--check/);
    });
  });

  suite("File stdout, --write, and --check modes", () => {
    test("single file writes exact LF/CRLF/BOM bytes to stdout without modifying disk", async () => {
      const root = makeWorkspace();
      const lfPath = path.join(root, "lf.yaml");
      const crlfPath = path.join(root, "crlf.yaml");
      const bomPath = path.join(root, "bom.yaml");

      fs.writeFileSync(lfPath, UNSORTED_LF, "utf8");
      fs.writeFileSync(crlfPath, UNSORTED_CRLF, "utf8");
      fs.writeFileSync(bomPath, UNSORTED_BOM_CRLF, "utf8");

      const lfRes = await execRunCli(["lf.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(lfRes.exitCode, 0);
      assert.strictEqual(lfRes.stdout, SORTED_LF);
      assert.strictEqual(lfRes.stderr, "");
      assert.strictEqual(fs.readFileSync(lfPath, "utf8"), UNSORTED_LF);

      const crlfRes = await execRunCli(["crlf.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(crlfRes.exitCode, 0);
      assert.strictEqual(crlfRes.stdout, SORTED_CRLF);
      assert.strictEqual(fs.readFileSync(crlfPath, "utf8"), UNSORTED_CRLF);

      const bomRes = await execRunCli(["bom.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(bomRes.exitCode, 0);
      assert.strictEqual(bomRes.stdout, SORTED_BOM_CRLF);
      assert.strictEqual(fs.readFileSync(bomPath, "utf8"), UNSORTED_BOM_CRLF);
    });

    test("--write updates single and multiple files in-place and is idempotent", async () => {
      const root = makeWorkspace();
      const fileA = path.join(root, "a.yaml");
      const fileB = path.join(root, "b.yaml");
      fs.writeFileSync(fileA, UNSORTED_LF, "utf8");
      fs.writeFileSync(fileB, UNSORTED_BOM_CRLF, "utf8");

      const first = await execRunCli(["--write", "a.yaml", "b.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(first.exitCode, 0);
      assert.strictEqual(first.stdout, "");
      assert.strictEqual(first.stderr, "");
      assert.strictEqual(fs.readFileSync(fileA, "utf8"), SORTED_LF);
      assert.strictEqual(fs.readFileSync(fileB, "utf8"), SORTED_BOM_CRLF);

      const second = await execRunCli(["-w", "a.yaml", "b.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(second.exitCode, 0);
      assert.strictEqual(fs.readFileSync(fileA, "utf8"), SORTED_LF);
      assert.strictEqual(fs.readFileSync(fileB, "utf8"), SORTED_BOM_CRLF);
    });

    test("--check returns 0 for formatted files (including UTF-8 BOM) and 1 for unformatted", async () => {
      const root = makeWorkspace();
      fs.writeFileSync(path.join(root, "ok.yaml"), SORTED_LF, "utf8");
      fs.writeFileSync(path.join(root, "ok-bom.yaml"), SORTED_BOM_CRLF, "utf8");
      fs.writeFileSync(path.join(root, "dirty.yaml"), UNSORTED_LF, "utf8");

      const okRes = await execRunCli(["--check", "ok.yaml", "ok-bom.yaml"], {
        cwd: root,
        stopDir: root
      });
      assert.strictEqual(okRes.exitCode, 0);
      assert.strictEqual(okRes.stdout, "");
      assert.strictEqual(okRes.stderr, "");

      const dirtyRes = await execRunCli(["-c", "ok.yaml", "dirty.yaml"], {
        cwd: root,
        stopDir: root
      });
      assert.strictEqual(dirtyRes.exitCode, 1);
      assert.strictEqual(dirtyRes.stdout, "");
      assert.strictEqual(dirtyRes.stderr, "[warn] dirty.yaml\n");
    });

    test("multi-file --check returns highest severity exit code (2 > 1 > 0) and processes all files", async () => {
      const root = makeWorkspace();
      fs.writeFileSync(path.join(root, "ok.yaml"), SORTED_LF, "utf8");
      fs.writeFileSync(path.join(root, "dirty.yaml"), UNSORTED_LF, "utf8");
      fs.writeFileSync(path.join(root, "broken.yaml"), INVALID_YAML, "utf8");

      const res1 = await execRunCli(["--check", "dirty.yaml", "broken.yaml", "ok.yaml"], {
        cwd: root,
        stopDir: root
      });
      assert.strictEqual(res1.exitCode, 2);
      assert.strictEqual(res1.stdout, "");
      assert.match(res1.stderr, /\[warn\] dirty\.yaml\n/);
      assert.match(res1.stderr, /\[error\] broken\.yaml:\d+:\d+: Invalid YAML/);

      const res2 = await execRunCli(["--check", "broken.yaml", "dirty.yaml"], {
        cwd: root,
        stopDir: root
      });
      assert.strictEqual(res2.exitCode, 2);
      assert.match(res2.stderr, /\[error\] broken\.yaml:\d+:\d+: Invalid YAML/);
      assert.match(res2.stderr, /\[warn\] dirty\.yaml\n/);
    });
  });

  suite("stdin, --stdin-filepath, and config resolution", () => {
    test("reads stdin via '-' and via piped non-TTY input", async () => {
      const root = makeWorkspace();

      const dashRes = await execRunCli(["-"], {
        cwd: root,
        stopDir: root,
        stdinText: UNSORTED_LF,
        isTTY: true
      });
      assert.strictEqual(dashRes.exitCode, 0);
      assert.strictEqual(dashRes.stdout, SORTED_LF);
      assert.strictEqual(dashRes.stderr, "");

      const pipedRes = await execRunCli([], {
        cwd: root,
        stopDir: root,
        stdinText: UNSORTED_CRLF,
        isTTY: false
      });
      assert.strictEqual(pipedRes.exitCode, 0);
      assert.strictEqual(pipedRes.stdout, SORTED_CRLF);
      assert.strictEqual(pipedRes.stderr, "");
    });

    test("--check with stdin exits 0 when formatted and 1 when unformatted with empty stdout", async () => {
      const root = makeWorkspace();

      const okRes = await execRunCli(["--check"], {
        cwd: root,
        stopDir: root,
        stdinText: SORTED_LF,
        isTTY: false
      });
      assert.strictEqual(okRes.exitCode, 0);
      assert.strictEqual(okRes.stdout, "");
      assert.strictEqual(okRes.stderr, "");

      const dirtyRes = await execRunCli(["--check", "-"], {
        cwd: root,
        stopDir: root,
        stdinText: UNSORTED_LF,
        isTTY: true
      });
      assert.strictEqual(dirtyRes.exitCode, 1);
      assert.strictEqual(dirtyRes.stdout, "");
      assert.strictEqual(dirtyRes.stderr, "[warn] <stdin>\n");
    });

    test("--stdin-filepath enters stdin mode unconditionally even when isTTY is true and resolves ancestor config for virtual paths", async () => {
      const root = makeWorkspace();
      fs.writeFileSync(
        path.join(root, ".compose-sorter.json"),
        JSON.stringify({ indent: 4, addDocumentSeparator: true }),
        "utf8"
      );

      const res = await execRunCli(
        ["--stdin-filepath", "nonexistent/nested/virtual/compose.yaml"],
        {
          cwd: root,
          stopDir: root,
          stdinText: UNSORTED_LF,
          isTTY: true
        }
      );
      assert.strictEqual(res.exitCode, 0);
      assert.strictEqual(res.stderr, "");
      assert.ok(res.stdout.startsWith("---\n"));
      assert.ok(res.stdout.includes("    web:\n        image: nginx:alpine\n"));
    });

    test("--config, --no-config, and --indent override behave as expected", async () => {
      const root = makeWorkspace();
      fs.writeFileSync(
        path.join(root, ".compose-sorter.json"),
        JSON.stringify({ indent: 4, addDocumentSeparator: true }),
        "utf8"
      );
      const customConfigPath = path.join(root, "custom.json");
      fs.writeFileSync(
        customConfigPath,
        JSON.stringify({ indent: 3, removeVersionKey: true }),
        "utf8"
      );
      const composePath = path.join(root, "compose.yaml");
      fs.writeFileSync(composePath, 'version: "3.9"\n' + UNSORTED_LF, "utf8");

      const noConfigRes = await execRunCli(["--no-config", "compose.yaml"], {
        cwd: root,
        stopDir: root
      });
      assert.strictEqual(noConfigRes.exitCode, 0);
      assert.ok(!noConfigRes.stdout.startsWith("---\n"));
      assert.ok(noConfigRes.stdout.includes('version: "3.9"'));
      assert.ok(noConfigRes.stdout.includes("  web:\n    image: nginx:alpine\n"));

      const explicitRes = await execRunCli(["--config", "custom.json", "compose.yaml"], {
        cwd: root,
        stopDir: root
      });
      assert.strictEqual(explicitRes.exitCode, 0);
      assert.ok(!explicitRes.stdout.includes("version:"));
      assert.ok(explicitRes.stdout.includes("   web:\n      image: nginx:alpine\n"));

      const indentOverrideRes = await execRunCli(
        ["--config", "custom.json", "--indent", "6", "compose.yaml"],
        { cwd: root, stopDir: root }
      );
      assert.strictEqual(indentOverrideRes.exitCode, 0);
      assert.ok(indentOverrideRes.stdout.includes("      web:\n            image: nginx:alpine\n"));
    });
  });

  suite("Diagnostics for YAML, config, directory, and glob errors", () => {
    test("formats ComposeSortError with file:line:col for files, raw stdin, and --stdin-filepath", async () => {
      const root = makeWorkspace();
      fs.writeFileSync(path.join(root, "bad.yaml"), INVALID_YAML, "utf8");

      const fileRes = await execRunCli(["bad.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(fileRes.exitCode, 2);
      assert.match(fileRes.stderr, /^\[error\] bad\.yaml:\d+:\d+: Invalid YAML/);

      const stdinRes = await execRunCli(["-"], {
        cwd: root,
        stopDir: root,
        stdinText: INVALID_YAML
      });
      assert.strictEqual(stdinRes.exitCode, 2);
      assert.match(stdinRes.stderr, /^\[error\] <stdin>:\d+:\d+: Invalid YAML/);

      const virtualRes = await execRunCli(["--stdin-filepath", "virtual/compose.yaml"], {
        cwd: root,
        stopDir: root,
        stdinText: INVALID_YAML
      });
      assert.strictEqual(virtualRes.exitCode, 2);
      assert.match(virtualRes.stderr, /^\[error\] virtual\/compose\.yaml:\d+:\d+: Invalid YAML/);
    });

    test("reports ConfigError on stderr and exits 2", async () => {
      const root = makeWorkspace();
      fs.writeFileSync(path.join(root, ".compose-sorter.json"), '{"unknownKey": true}', "utf8");
      fs.writeFileSync(path.join(root, "compose.yaml"), UNSORTED_LF, "utf8");

      const res = await execRunCli(["compose.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(res.exitCode, 2);
      assert.strictEqual(res.stdout, "");
      assert.match(res.stderr, /^\[error\] Unknown configuration key "unknownKey"/);
    });

    test("reports clear diagnostic for directory path (EISDIR) and unexpanded glob literal", async () => {
      const root = makeWorkspace();
      const subDir = path.join(root, "subdir");
      fs.mkdirSync(subDir);

      const dirRes = await execRunCli(["subdir"], { cwd: root, stopDir: root });
      assert.strictEqual(dirRes.exitCode, 2);
      assert.match(dirRes.stderr, /is a directory/i);

      const globRes = await execRunCli(["*.yml"], { cwd: root, stopDir: root });
      assert.strictEqual(globRes.exitCode, 2);
      assert.match(globRes.stderr, /glob/i);

      const missingRes = await execRunCli(["missing.yaml"], { cwd: root, stopDir: root });
      assert.strictEqual(missingRes.exitCode, 2);
      assert.match(missingRes.stderr, /File not found: "missing\.yaml"/);
    });
  });

  suite("Subprocess integration tests (dist/cli/index.js)", () => {
    test("dist/cli/index.js starts with LF shebang #!/usr/bin/env node\\n", () => {
      const bytes = fs.readFileSync(DIST_CLI_ENTRY);
      const expectedPrefix = Buffer.from("#!/usr/bin/env node\n", "utf8");
      assert.ok(
        bytes.subarray(0, expectedPrefix.length).equals(expectedPrefix),
        "Expected dist/cli/index.js to start with '#!/usr/bin/env node\\n' (LF, not CRLF)"
      );
    });

    test("executes --version and --help via Node subprocess", () => {
      const ver = spawnSync(process.execPath, [DIST_CLI_ENTRY, "--version"], {
        encoding: "utf8"
      });
      assert.strictEqual(ver.status, 0);
      assert.strictEqual(ver.stdout, `${PACKAGE_VERSION}\n`);
      assert.strictEqual(ver.stderr, "");

      const help = spawnSync(process.execPath, [DIST_CLI_ENTRY, "--help"], {
        encoding: "utf8"
      });
      assert.strictEqual(help.status, 0);
      assert.match(help.stdout, /^Usage: docker-compose-sorter/m);
      assert.strictEqual(help.stderr, "");
    });

    test("preserves exact UTF-8 BOM and CRLF bytes over stdin/stdout in subprocess", () => {
      const root = makeWorkspace();
      const proc = spawnSync(process.execPath, [DIST_CLI_ENTRY, "--no-config"], {
        cwd: root,
        input: Buffer.from(UNSORTED_BOM_CRLF, "utf8")
      });
      assert.strictEqual(proc.status, 0);
      assert.strictEqual(proc.stderr.toString("utf8"), "");
      assert.ok(
        proc.stdout.equals(Buffer.from(SORTED_BOM_CRLF, "utf8")),
        "Expected exact byte-for-byte BOM + CRLF output"
      );
    });

    test("handles --check, --write, --stdin-filepath, and invalid YAML in subprocess", () => {
      const root = makeWorkspace();
      fs.writeFileSync(
        path.join(root, ".compose-sorter.json"),
        JSON.stringify({ addDocumentSeparator: true }),
        "utf8"
      );
      const composeFile = path.join(root, "compose.yaml");
      fs.writeFileSync(composeFile, UNSORTED_LF, "utf8");

      const checkDirty = spawnSync(process.execPath, [DIST_CLI_ENTRY, "--check", "compose.yaml"], {
        cwd: root,
        encoding: "utf8"
      });
      assert.strictEqual(checkDirty.status, 1);
      assert.strictEqual(checkDirty.stdout, "");
      assert.strictEqual(checkDirty.stderr, "[warn] compose.yaml\n");

      const writeRes = spawnSync(process.execPath, [DIST_CLI_ENTRY, "--write", "compose.yaml"], {
        cwd: root,
        encoding: "utf8"
      });
      assert.strictEqual(writeRes.status, 0);
      assert.strictEqual(fs.readFileSync(composeFile, "utf8"), `---\n${SORTED_LF}`);

      const checkClean = spawnSync(process.execPath, [DIST_CLI_ENTRY, "--check", "compose.yaml"], {
        cwd: root,
        encoding: "utf8"
      });
      assert.strictEqual(checkClean.status, 0);
      assert.strictEqual(checkClean.stdout, "");
      assert.strictEqual(checkClean.stderr, "");

      const stdinFp = spawnSync(
        process.execPath,
        [DIST_CLI_ENTRY, "--stdin-filepath", "deep/virtual/compose.yaml"],
        {
          cwd: root,
          input: UNSORTED_LF,
          encoding: "utf8"
        }
      );
      assert.strictEqual(stdinFp.status, 0);
      assert.strictEqual(stdinFp.stdout, `---\n${SORTED_LF}`);

      const badPath = path.join(root, "bad.yaml");
      fs.writeFileSync(badPath, INVALID_YAML, "utf8");
      const badRes = spawnSync(process.execPath, [DIST_CLI_ENTRY, "bad.yaml"], {
        cwd: root,
        encoding: "utf8"
      });
      assert.strictEqual(badRes.status, 2);
      assert.strictEqual(badRes.stdout, "");
      assert.match(badRes.stderr, /^\[error\] bad\.yaml:\d+:\d+: Invalid YAML/);
    });
  });
});
