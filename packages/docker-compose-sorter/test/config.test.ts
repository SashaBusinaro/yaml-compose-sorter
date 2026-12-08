import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  CONFIG_FILENAMES,
  ConfigError,
  DEFAULT_CONFIG,
  MAX_CONFIG_SIZE_BYTES,
  findProjectConfig,
  loadProjectConfig,
  parseProjectConfig,
  projectConfigToSorterConfig
} from "../src";

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "compose-sorter-config-test-"));
}

suite("Project Configuration Loader Test Suite", () => {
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

  suite("Discovery and precedence", () => {
    test("exports expected config filenames and 1 MB size cap", () => {
      assert.deepStrictEqual(CONFIG_FILENAMES, [".compose-sorter.json", "compose-sorter.json"]);
      assert.strictEqual(MAX_CONFIG_SIZE_BYTES, 1_048_576);
    });

    test("finds .compose-sorter.json in target directory", () => {
      const root = makeWorkspace();
      const configPath = path.join(root, ".compose-sorter.json");
      fs.writeFileSync(configPath, JSON.stringify({ removeVersionKey: true }), "utf8");

      const found = findProjectConfig(path.join(root, "compose.yaml"), { stopDir: root });
      assert.strictEqual(found, configPath);
    });

    test("finds compose-sorter.json when .compose-sorter.json is absent", () => {
      const root = makeWorkspace();
      const configPath = path.join(root, "compose-sorter.json");
      fs.writeFileSync(configPath, JSON.stringify({ addDocumentSeparator: true }), "utf8");

      const found = findProjectConfig(path.join(root, "compose.yaml"), { stopDir: root });
      assert.strictEqual(found, configPath);
    });

    test("prefers .compose-sorter.json over compose-sorter.json in the same directory", () => {
      const root = makeWorkspace();
      const dotConfig = path.join(root, ".compose-sorter.json");
      const plainConfig = path.join(root, "compose-sorter.json");
      fs.writeFileSync(dotConfig, JSON.stringify({ indent: 4 }), "utf8");
      fs.writeFileSync(plainConfig, JSON.stringify({ indent: 2 }), "utf8");

      const loaded = loadProjectConfig(path.join(root, "compose.yaml"), { stopDir: root });
      assert.ok(loaded);
      assert.strictEqual(loaded.filePath, dotConfig);
      assert.strictEqual(loaded.indent, 4);
    });

    test("walks upward to find config in parent directory and prefers nearest config", () => {
      const root = makeWorkspace();
      const child = path.join(root, "services", "api");
      fs.mkdirSync(child, { recursive: true });

      const rootConfig = path.join(root, ".compose-sorter.json");
      fs.writeFileSync(rootConfig, JSON.stringify({ indent: 4 }), "utf8");

      const fromChild = loadProjectConfig(path.join(child, "compose.yaml"), { stopDir: root });
      assert.ok(fromChild);
      assert.strictEqual(fromChild.filePath, rootConfig);
      assert.strictEqual(fromChild.indent, 4);

      const childConfig = path.join(child, "compose-sorter.json");
      fs.writeFileSync(childConfig, JSON.stringify({ indent: 3 }), "utf8");

      const overridden = loadProjectConfig(path.join(child, "compose.yaml"), { stopDir: root });
      assert.ok(overridden);
      assert.strictEqual(overridden.filePath, childConfig);
      assert.strictEqual(overridden.indent, 3);
    });

    test("skips directories named .compose-sorter.json", () => {
      const root = makeWorkspace();
      fs.mkdirSync(path.join(root, ".compose-sorter.json"));
      const fallback = path.join(root, "compose-sorter.json");
      fs.writeFileSync(fallback, JSON.stringify({ removeVersionKey: true }), "utf8");

      const found = findProjectConfig(path.join(root, "compose.yaml"), { stopDir: root });
      assert.strictEqual(found, fallback);
    });

    test("respects stopDir and does not walk above it", () => {
      const root = makeWorkspace();
      const sub = path.join(root, "project", "nested");
      fs.mkdirSync(sub, { recursive: true });

      fs.writeFileSync(
        path.join(root, ".compose-sorter.json"),
        JSON.stringify({ removeVersionKey: true }),
        "utf8"
      );

      const stopped = loadProjectConfig(path.join(sub, "compose.yaml"), {
        stopDir: path.join(root, "project")
      });
      assert.strictEqual(stopped, null);

      // Config placed inside stopDir itself IS discovered
      const stopConfig = path.join(root, "project", ".compose-sorter.json");
      fs.writeFileSync(stopConfig, JSON.stringify({ addDocumentSeparator: true }), "utf8");

      const loaded = loadProjectConfig(path.join(sub, "compose.yaml"), {
        stopDir: path.join(root, "project")
      });
      assert.ok(loaded);
      assert.strictEqual(loaded.filePath, stopConfig);
      assert.strictEqual(loaded.config.addDocumentSeparator, true);
    });

    test("works for non-existent virtual paths and missing intermediate directories", () => {
      const root = makeWorkspace();
      const rootConfig = path.join(root, ".compose-sorter.json");
      fs.writeFileSync(rootConfig, JSON.stringify({ transformKeyValueLists: true }), "utf8");

      const virtualTarget = path.join(root, "does-not-exist", "nested", "unsaved.compose.yaml");
      const loaded = loadProjectConfig(virtualTarget, { stopDir: root });
      assert.ok(loaded);
      assert.strictEqual(loaded.filePath, rootConfig);
      assert.strictEqual(loaded.config.transformKeyValueLists, true);
    });

    test("resolves relative paths against options.cwd", () => {
      const root = makeWorkspace();
      const nested = path.join(root, "apps", "web");
      fs.mkdirSync(nested, { recursive: true });
      const configPath = path.join(root, ".compose-sorter.json");
      fs.writeFileSync(configPath, JSON.stringify({ indent: 4 }), "utf8");

      const loaded = loadProjectConfig("apps/web/compose.yaml", {
        cwd: root,
        stopDir: "."
      });
      assert.ok(loaded);
      assert.strictEqual(loaded.filePath, configPath);
      assert.strictEqual(loaded.indent, 4);
    });

    test("loads explicitConfigPath and ignores upward discovery", () => {
      const root = makeWorkspace();
      const explicitPath = path.join(root, "custom-config.json");
      fs.writeFileSync(explicitPath, JSON.stringify({ removeVersionKey: true, indent: 4 }), "utf8");
      fs.writeFileSync(
        path.join(root, ".compose-sorter.json"),
        JSON.stringify({ removeVersionKey: false, indent: 2 }),
        "utf8"
      );

      const loaded = loadProjectConfig("compose.yaml", {
        cwd: root,
        explicitConfigPath: "custom-config.json"
      });
      assert.ok(loaded);
      assert.strictEqual(loaded.filePath, explicitPath);
      assert.strictEqual(loaded.config.removeVersionKey, true);
      assert.strictEqual(loaded.indent, 4);
    });

    test("throws ConfigError when explicitConfigPath does not exist or is a directory", () => {
      const root = makeWorkspace();

      assert.throws(
        () =>
          loadProjectConfig("compose.yaml", {
            cwd: root,
            explicitConfigPath: "missing.json"
          }),
        (err: unknown) => {
          assert.ok(err instanceof ConfigError);
          assert.strictEqual(err.filePath, path.join(root, "missing.json"));
          return true;
        }
      );

      const dirPath = path.join(root, "config-dir");
      fs.mkdirSync(dirPath);

      assert.throws(
        () =>
          loadProjectConfig("compose.yaml", {
            cwd: root,
            explicitConfigPath: dirPath
          }),
        (err: unknown) => {
          assert.ok(err instanceof ConfigError);
          assert.match(err.message, /not a file/);
          return true;
        }
      );
    });
  });

  suite("Parsing and key mapping", () => {
    test("empty object resolves to DEFAULT_CONFIG with undefined indent", () => {
      const parsed = parseProjectConfig("{}", "/tmp/.compose-sorter.json");
      assert.deepStrictEqual(parsed.config, DEFAULT_CONFIG);
      assert.strictEqual(parsed.indent, undefined);
    });

    test("maps all supported project config keys to SorterConfig", () => {
      const raw = JSON.stringify({
        $schema: "https://example.com/schema.json",
        indent: 4,
        topLevelKeyOrder: ["services", "volumes"],
        serviceKeyOrder: ["image", "ports"],
        serviceKeyGroups: [["image"], ["ports", "expose"]],
        useServiceKeyGroups: true,
        preserveBlankLinesWithinServiceKeyGroups: false,
        addDocumentSeparator: true,
        addBlankLinesBetweenTopLevelKeys: false,
        addBlankLinesBetweenServices: false,
        removeVersionKey: true,
        transformKeyValueLists: true
      });

      const parsed = parseProjectConfig(raw, "/tmp/.compose-sorter.json");
      assert.strictEqual(parsed.indent, 4);
      assert.deepStrictEqual(parsed.config, {
        topLevelKeyOrder: ["services", "volumes"],
        serviceKeyOrder: ["image", "ports"],
        serviceKeyGroups: [["image"], ["ports", "expose"]],
        useServiceKeyGroups: true,
        preserveBlankLinesWithinServiceKeyGroups: false,
        addDocumentSeparator: true,
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false,
        removeVersionKey: true,
        transformKeyValueLists: true
      });
    });

    test("projectConfigToSorterConfig maps blank-line keys and preserves defaults", () => {
      const mapped = projectConfigToSorterConfig({
        addBlankLinesBetweenTopLevelKeys: false,
        addBlankLinesBetweenServices: false
      });

      assert.strictEqual(mapped.addBlankLinesTopLevel, false);
      assert.strictEqual(mapped.addBlankLinesServices, false);
      assert.deepStrictEqual(mapped.topLevelKeyOrder, DEFAULT_CONFIG.topLevelKeyOrder);
      assert.strictEqual(mapped.removeVersionKey, DEFAULT_CONFIG.removeVersionKey);
    });

    test("strips UTF-8 BOM before parsing JSON", () => {
      const raw = `\uFEFF${JSON.stringify({ removeVersionKey: true, indent: 3 })}`;
      const parsed = parseProjectConfig(raw, "/tmp/.compose-sorter.json");
      assert.strictEqual(parsed.config.removeVersionKey, true);
      assert.strictEqual(parsed.indent, 3);
    });
  });

  suite("Validation and security hardening", () => {
    test("rejects malformed JSON with ConfigError containing filePath and cause", () => {
      assert.throws(
        () => parseProjectConfig("{ invalid json", "/repo/.compose-sorter.json"),
        (err: unknown) => {
          assert.ok(err instanceof ConfigError);
          assert.strictEqual(err.filePath, "/repo/.compose-sorter.json");
          assert.ok(err.cause instanceof SyntaxError);
          return true;
        }
      );
    });

    test("rejects non-plain objects (null, arrays, primitives)", () => {
      for (const raw of ["null", "[]", '"hello"', "42", "true"]) {
        assert.throws(
          () => parseProjectConfig(raw, "/repo/.compose-sorter.json"),
          (err: unknown) => err instanceof ConfigError && /JSON object/.test(err.message)
        );
      }
    });

    test("rejects unknown keys, SorterConfig internal names, __proto__, and constructor", () => {
      const invalidPayloads = [
        '{"unknownKey": true}',
        '{"addBlankLinesTopLevel": false}',
        '{"addBlankLinesServices": false}',
        '{"__proto__": {"polluted": true}}',
        '{"constructor": {}}'
      ];

      for (const raw of invalidPayloads) {
        assert.throws(
          () => parseProjectConfig(raw, "/repo/.compose-sorter.json"),
          (err: unknown) =>
            err instanceof ConfigError && /Unknown configuration key/.test(err.message)
        );
      }
    });

    test("rejects invalid indent values", () => {
      for (const badIndent of [0, -2, 17, 2.5, "2", null, true]) {
        assert.throws(
          () =>
            parseProjectConfig(JSON.stringify({ indent: badIndent }), "/repo/.compose-sorter.json"),
          (err: unknown) => err instanceof ConfigError && /"indent"/.test(err.message)
        );
      }
    });

    test("rejects invalid $schema, string[], string[][], and boolean values", () => {
      const invalidConfigs: unknown[] = [
        { $schema: 123 },
        { topLevelKeyOrder: "services" },
        { topLevelKeyOrder: ["services", 42] },
        { serviceKeyOrder: [null] },
        { serviceKeyGroups: "image" },
        { serviceKeyGroups: ["image"] },
        { serviceKeyGroups: [["image", 1]] },
        { useServiceKeyGroups: "true" },
        { preserveBlankLinesWithinServiceKeyGroups: 1 },
        { addDocumentSeparator: null },
        { addBlankLinesBetweenTopLevelKeys: "false" },
        { addBlankLinesBetweenServices: 0 },
        { removeVersionKey: [] },
        { transformKeyValueLists: {} }
      ];

      for (const cfg of invalidConfigs) {
        assert.throws(
          () => parseProjectConfig(JSON.stringify(cfg), "/repo/.compose-sorter.json"),
          ConfigError
        );
      }
    });

    test("rejects config files exceeding MAX_CONFIG_SIZE_BYTES", () => {
      const root = makeWorkspace();
      const oversized = path.join(root, ".compose-sorter.json");
      const padding = " ".repeat(MAX_CONFIG_SIZE_BYTES + 16);
      fs.writeFileSync(oversized, `{${padding}}`, "utf8");

      assert.throws(
        () => loadProjectConfig(path.join(root, "compose.yaml"), { stopDir: root }),
        (err: unknown) => {
          assert.ok(err instanceof ConfigError);
          assert.strictEqual(err.filePath, oversized);
          assert.match(err.message, /exceeds maximum size/);
          return true;
        }
      );
    });

    test("schema.json is valid Draft-07 JSON Schema with strict additionalProperties: false", () => {
      const schemaPath = path.resolve(__dirname, "../../schema.json");
      const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8")) as {
        $schema: string;
        type: string;
        additionalProperties: boolean;
        properties: Record<string, unknown>;
      };

      assert.strictEqual(schema.$schema, "http://json-schema.org/draft-07/schema#");
      assert.strictEqual(schema.type, "object");
      assert.strictEqual(schema.additionalProperties, false);

      const expectedKeys = [
        "$schema",
        "indent",
        "topLevelKeyOrder",
        "serviceKeyOrder",
        "serviceKeyGroups",
        "useServiceKeyGroups",
        "preserveBlankLinesWithinServiceKeyGroups",
        "addDocumentSeparator",
        "addBlankLinesBetweenTopLevelKeys",
        "addBlankLinesBetweenServices",
        "removeVersionKey",
        "transformKeyValueLists"
      ].sort();

      assert.deepStrictEqual(Object.keys(schema.properties).sort(), expectedKeys);
    });
  });
});
