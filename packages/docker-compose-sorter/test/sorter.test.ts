import assert from "node:assert/strict";
import * as yaml from "yaml";
import {
  ComposeSortError,
  DEFAULT_CONFIG,
  DEFAULT_SERVICE_KEY_GROUPS as CORE_DEFAULT_SERVICE_KEY_GROUPS,
  DEFAULT_SERVICE_KEY_ORDER,
  DEFAULT_TOP_LEVEL_KEY_ORDER,
  DockerComposeSorter,
  resolveSorterConfig,
  sortCompose,
  SorterConfig
} from "../src";
import { cleanConfig, DEFAULT_SERVICE_KEY_GROUPS } from "./helpers";

suite("DockerComposeSorter Test Suite", () => {
  suite("Document header regressions", () => {
    test("Keeps an adjacent file header above reordered top-level keys", () => {
      const input = `# File header
services: {}
# Version note
version: "3.8"
`;
      const config = cleanConfig();
      const result = DockerComposeSorter.sort(input, config);
      assert.ok(result.startsWith('# File header\n\n# Version note\nversion: "3.8"'));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Keeps key comments attached when changing the order of a formatted file", () => {
      const input = `# File header
services: {}
# Version note
version: "3.8"
`;
      const first = DockerComposeSorter.sort(input, cleanConfig());
      const config = cleanConfig({ topLevelKeyOrder: ["services", "version"] });
      const result = DockerComposeSorter.sort(first, config);
      assert.ok(result.startsWith("# File header\n\nservices:"));
      assert.ok(result.includes('# Version note\nversion: "3.8"'));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Preserves header and version comments when removing version", () => {
      const input = `# File header
version:
  # Version value note
  "3.8" # Inline version note
# Services note
services: {}
`;
      const config = cleanConfig({ removeVersionKey: true });
      const result = DockerComposeSorter.sort(input, config);
      assert.ok(!yaml.parse(result).version);
      for (const comment of [
        "# File header",
        "# Version value note",
        "# Inline version note",
        "# Services note"
      ]) {
        assert.ok(result.includes(comment), `Missing ${comment}`);
        assert.ok(result.indexOf(comment) < result.indexOf("services:"));
      }
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Preserves comments when version is the only key", () => {
      const input = '# File header\nversion: "3.8" # Version note\n';
      const config = cleanConfig({ removeVersionKey: true });
      const result = DockerComposeSorter.sort(input, config);
      assert.ok(result.startsWith("# File header\n\n# Version note\n"));
      assert.deepStrictEqual(yaml.parse(result), {});
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Preserves headers on both sides of an existing separator", () => {
      const input = `# Before separator
---
# After separator
services: {}
version: "3.8"
`;
      const config = cleanConfig({ addDocumentSeparator: true });
      const result = DockerComposeSorter.sort(input, config);
      assert.ok(result.startsWith('# Before separator\n---\n# After separator\nversion: "3.8"'));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Preserves independent headers across CRLF documents", () => {
      const input =
        '# First\nservices: {}\nversion: "3"\n---\n# Second\nservices: {}\nversion: "3"\n'.replace(
          /\n/g,
          "\r\n"
        );
      const config = cleanConfig();
      const result = DockerComposeSorter.sort(input, config);
      assert.ok(result.startsWith('# First\r\n\r\nversion: "3"'));
      assert.ok(result.includes('---\r\n# Second\r\nversion: "3"'));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Does not remove a version anchor still used elsewhere", () => {
      const input = `version: &version "3.8"
x-version: *version
services: {}
`;
      const config = cleanConfig({ removeVersionKey: true });
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });
  });

  suite("Compose list conversion regressions", () => {
    const config = cleanConfig({ transformKeyValueLists: true });

    test("Preserves whitespace in label names", () => {
      const input = `services:
  app:
    labels: [" team =platform"]
`;
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(yaml.parse(result).services.app.labels, { " team ": "platform" });
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    for (const tag of ["!override", "!reset"]) {
      test(`Preserves ${tag} on converted Compose lists`, () => {
        const input = `services:
  app:
    environment: ${tag}
      - FOO=override
`;
        const result = DockerComposeSorter.sort(input, config);
        const doc = yaml.parseDocument(result);
        const environment = doc.getIn(["services", "app", "environment"], true);
        assert.ok(yaml.isMap(environment));
        assert.strictEqual(environment.tag, tag);
        assert.strictEqual(environment.get("FOO"), "override");
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });
    }

    test("Preserves collection anchors and aliases during conversion", () => {
      const input = `services:
  a:
    environment: &env
      - FOO=bar
  b:
    environment: *env
`;
      const result = DockerComposeSorter.sort(input, config);
      const data = yaml.parse(result);
      assert.deepStrictEqual(data.services.a.environment, { FOO: "bar" });
      assert.strictEqual(data.services.a.environment, data.services.b.environment);
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Converts lists referenced from a Compose field via an alias", () => {
      const input = `x-env: &env [FOO=bar]
services:
  app:
    environment: *env
`;
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(yaml.parse(result).services.app.environment, { FOO: "bar" });
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Leaves anchored list items intact so scalar aliases retain their value", () => {
      const input = `services:
  a:
    environment:
      - &var FOO=bar
  b:
    environment:
      - *var
`;
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Leaves explicit sequence tags and tagged items untouched", () => {
      const input = `services:
  app:
    environment: !!seq [FOO=bar]
    labels: [!!str FOO=bar]
`;
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Does not transform arbitrary data in extension fields", () => {
      const input = `x-custom:
  environment: [FOO=bar]
  labels: [KEY=value]
  args: [--flag=on]
services:
  app:
    image: nginx
    x-command:
      args: [--flag=on]
      labels: [KEY=value]
    x-hook:
      environment: [FOO=bar]
  x-metadata:
    environment: [FOO=bar]
`;
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
    });

    test("Transforms Compose build, deploy, and lifecycle hook lists", () => {
      const input = `services:
  app:
    build:
      context: .
      args: [FOO=bar]
      labels: [KEY=value]
      extra_hosts: [host=127.0.0.1]
    deploy:
      labels: [KEY=value]
    post_start:
      - command: echo
        environment: [FOO=bar]
    pre_stop:
      - command: echo
        environment: [FOO=bar]
`;
      const result = DockerComposeSorter.sort(input, config);
      const app = yaml.parse(result).services.app;
      assert.deepStrictEqual(app.build.args, { FOO: "bar" });
      assert.deepStrictEqual(app.build.labels, { KEY: "value" });
      assert.deepStrictEqual(app.build.extra_hosts, { host: "127.0.0.1" });
      assert.deepStrictEqual(app.deploy.labels, { KEY: "value" });
      assert.deepStrictEqual(app.post_start[0].environment, { FOO: "bar" });
      assert.deepStrictEqual(app.pre_stop[0].environment, { FOO: "bar" });
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Transforms used Compose fragments but preserves unused extensions", () => {
      const input = `x-unused:
  environment: [UNUSED=yes]
x-service: &service
  environment: [FOO=bar]
x-build: &build
  args: [ARG=value]
services:
  app:
    <<: *service
    build: *build
`;
      const result = DockerComposeSorter.sort(input, config);
      const data = yaml.parse(result, { merge: true });
      assert.deepStrictEqual(data["x-unused"].environment, ["UNUSED=yes"]);
      assert.deepStrictEqual(data.services.app.environment, { FOO: "bar" });
      assert.deepStrictEqual(data.services.app.build.args, { ARG: "value" });
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Recognizes services inherited through a top-level merge", () => {
      const input = `x-compose: &compose
  services:
    app:
      environment: [FOO=bar]
<<: *compose
`;
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(yaml.parse(result, { merge: true }).services.app.environment, {
        FOO: "bar"
      });
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Preserves blank lines and comments between converted entries", () => {
      const input = `services:
  app:
    environment:
      - FOO=bar # First

      # Second
      - BAR=baz
`;
      const result = DockerComposeSorter.sort(input, config);
      assert.ok(result.includes("FOO: bar # First\n\n      # Second\n      BAR: baz"));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });
  });

  suite("Anchor ordering regressions", () => {
    test("Preserves the original order of explicitly configured extension fields", () => {
      const input = `x-first: {}
x-second: {}
services: {}
`;
      const config = cleanConfig({ topLevelKeyOrder: ["services", "x-second", "x-first"] });
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(Object.keys(yaml.parse(result)), ["x-first", "x-second", "services"]);
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    test("Keeps extension order when an extension depends on a standard section", () => {
      const input = `services: &services { app: { image: nginx } }
x-dependent: *services
x-unrelated: {}
`;
      const config = cleanConfig();
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(Object.keys(yaml.parse(result)), [
        "services",
        "x-dependent",
        "x-unrelated"
      ]);
      assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });

    for (const useServiceKeyGroups of [false, true]) {
      test(`Preserves service-local anchors (groups=${useServiceKeyGroups})`, () => {
        const input = `services:
  web:
    x-env: &env { FOO: service }
    environment: *env
    image: nginx
`;
        const config = cleanConfig({ useServiceKeyGroups });
        const result = DockerComposeSorter.sort(input, config);
        assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
        assert.ok(result.indexOf("image: nginx") < result.indexOf("x-env:"));
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });

      test(`Preserves shadowed anchor bindings (groups=${useServiceKeyGroups})`, () => {
        const input = `x-root: &env { FOO: root }
services:
  web:
    x-env: &env { FOO: service }
    environment: *env
    image: nginx
`;
        const config = cleanConfig({ useServiceKeyGroups });
        const result = DockerComposeSorter.sort(input, config);
        assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
        assert.strictEqual(yaml.parse(result).services.web.environment.FOO, "service");
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });
    }

    test("Preserves anchors in standard top-level sections", () => {
      const input = `networks: &shared { default: {} }
services:
  web:
    image: nginx
    networks: *shared
`;
      const result = DockerComposeSorter.sort(input, cleanConfig());
      assert.deepStrictEqual(yaml.parse(result), yaml.parse(input));
      assert.strictEqual(DockerComposeSorter.sort(result, cleanConfig()), result);
    });

    test("Anchor dependencies take precedence over explicit extension-field ordering", () => {
      const input = `x-base: &base { image: nginx }
x-child: &child { <<: *base }
services:
  web: { <<: *child }
`;
      const config = cleanConfig({ topLevelKeyOrder: ["services", "x-child", "x-base"] });
      const result = DockerComposeSorter.sort(input, config);
      assert.deepStrictEqual(
        yaml.parse(result, { merge: true }),
        yaml.parse(input, { merge: true })
      );
      assert.strictEqual(DockerComposeSorter.sort(result, config), result);
    });
  });

  /*
   * ==========================================
   * 1. Sorting Tests
   * ==========================================
   */
  test("Sorts top-level keys according to config", () => {
    const input = `
services: {}
version: "3.8"
networks: {}
volumes: {}
`;
    // Config order: version, name, services, volumes, networks
    const expected = `version: "3.8"

services: {}

volumes: {}

networks: {}
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());
    assert.strictEqual(result.trim(), expected.trim());
  });

  test("Sorts service-level keys according to config", () => {
    const input = `
services:
  web:
    ports: ["80:80"]
    image: nginx
    container_name: my-web
`;
    // Config order: container_name, image, ..., ports

    // We expect: container_name, image, ports
    // Note: Blank lines default is true.
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({ addBlankLinesServices: false, addBlankLinesTopLevel: false })
    );

    const lines = result
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    // Check order by finding lines that START with the key
    const containerIdx = lines.findIndex((l) => l.trim().startsWith("container_name:"));
    const imageIdx = lines.findIndex((l) => l.trim().startsWith("image:"));
    const portsIdx = lines.findIndex((l) => l.trim().startsWith("ports:"));

    assert.ok(containerIdx > -1, "container_name not found");
    assert.ok(imageIdx > -1, "image not found");
    assert.ok(portsIdx > -1, "ports not found");

    assert.ok(containerIdx < imageIdx); // container_name < image
    assert.ok(imageIdx < portsIdx); // image < ports
  });

  test("Sorts unknown keys alphabetically at the end", () => {
    const input = `
services:
  app:
    zebra: true
    apple: true
    image: node
`;
    // 'image' is in config. 'apple' and 'zebra' are not.
    // 'image' should come first (if in config).
    // Then 'apple', then 'zebra' (alpha sort for unknown).

    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({ addBlankLinesServices: false, addBlankLinesTopLevel: false })
    );

    const lines = result.split("\n").map((l) => l.trim());
    const imgIdx = lines.findIndex((l) => l.startsWith("image:"));
    const appleIdx = lines.findIndex((l) => l.startsWith("apple:"));
    const zebraIdx = lines.findIndex((l) => l.startsWith("zebra:"));

    assert.ok(imgIdx < appleIdx);
    assert.ok(appleIdx < zebraIdx);
  });

  test("Sorts service keys by groups and separates populated groups", () => {
    const input = `
services:
  app:
    zebra: true
    environment:
      APP_ENV: production
    command: ["start"]
    build: .
    hostname: app
    image: node
    container_name: app
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        serviceKeyGroups: [
          ["container_name", "hostname"],
          ["image", "build"],
          ["command"],
          ["environment"]
        ],
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false
      })
    );

    const service = result.slice(result.indexOf("  app:"));
    const orderedKeys = [
      "container_name",
      "hostname",
      "image",
      "build",
      "command",
      "environment",
      "zebra"
    ];
    const keyPositions = orderedKeys.map((key) => service.indexOf(`${key}:`));

    assert.ok(keyPositions.every((position) => position >= 0));
    keyPositions.slice(1).forEach((position, index) => {
      assert.ok(keyPositions[index] < position);
    });
    assert.ok(service.includes("hostname: app\n\n    image: node"));
    assert.ok(service.includes("build: .\n\n    command:"));
    assert.ok(service.includes("\n\n    environment:"));
  });

  test("Default groups separate populated groups in Compose services", () => {
    const input = `
services:
  web:
    environment:
      NODE_ENV: production
    ports: ["80:80"]
    image: nginx
    restart: always
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false
      })
    );

    assert.ok(result.includes("image: nginx\n\n    restart: always"));
    assert.ok(result.includes("restart: always\n\n    ports:"));
    assert.match(result, /ports:\s*\[\s*"80:80"\s*\]\n\n    environment:/);
  });

  test("Group mode takes precedence over serviceKeyOrder when enabled", () => {
    const input = `
services:
  app:
    container_name: app
    image: node
    command: ["start"]
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        serviceKeyOrder: ["command", "image", "container_name"],
        serviceKeyGroups: [["container_name"], ["image"], ["command"]],
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false
      })
    );

    const service = result.slice(result.indexOf("  app:"));
    assert.ok(service.indexOf("container_name:") < service.indexOf("image:"));
    assert.ok(service.indexOf("image:") < service.indexOf("command:"));
  });

  test("Service key order remains active when group mode is disabled", () => {
    const input = `
services:
  app:
    container_name: app
    image: node
    command: ["start"]
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: false,
        serviceKeyOrder: ["command", "image", "container_name"],
        serviceKeyGroups: [["container_name"], ["image"], ["command"]],
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false
      })
    );

    const service = result.slice(result.indexOf("  app:"));
    assert.ok(service.indexOf("command:") < service.indexOf("image:"));
    assert.ok(service.indexOf("image:") < service.indexOf("container_name:"));
    assert.ok(!service.includes('command: ["start"]\n\n'));
  });

  test("Grouped sorting is idempotent", () => {
    const config = cleanConfig({
      useServiceKeyGroups: true,
      serviceKeyGroups: [["container_name"], ["image"], ["command"]],
      addBlankLinesTopLevel: false,
      addBlankLinesServices: false
    });
    const input = `
services:
  app:
    command: ["start"]
    image: node
    container_name: app
`;

    const once = DockerComposeSorter.sort(input, config);
    assert.strictEqual(DockerComposeSorter.sort(once, config), once);
    assert.ok(once.includes("container_name: app\n\n    image: node\n\n    command:"));
  });

  test("Separates untracked service keys from configured groups", () => {
    const input = `
services:
  app:
    hostname: app
    image: node
    command: ["start"]
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        serviceKeyGroups: [["image"], ["command"]],
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false
      })
    );

    assert.ok(result.indexOf("command:") < result.indexOf("hostname:"));
    assert.ok(result.includes("\n\n    hostname: app"));
  });

  test("Preserves blank lines within groups and the unknown-key section", () => {
    const input = `
services:
  app:
    build: .

    image: node
    zebra: true

    apple: true
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        serviceKeyGroups: [["image", "build"]],
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false
      })
    );

    assert.ok(result.includes("image: node\n\n    build: ."));
    assert.ok(result.includes("apple: true\n\n    zebra: true"));
  });

  test("Can disable preservation of internal grouped spacing", () => {
    const input = `
services:
  app:
    image: node

    build: .
    apple: true

    zebra: true
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        preserveBlankLinesWithinServiceKeyGroups: false,
        serviceKeyGroups: [["image", "build"]],
        addBlankLinesTopLevel: false,
        addBlankLinesServices: false
      })
    );

    assert.ok(!result.includes("image: node\n\n    build:"));
    assert.ok(!result.includes("apple: true\n\n    zebra:"));
  });

  /*
   * ==========================================
   * 2. Defaults & Config Fallbacks
   * ==========================================
   */
  test("Handles empty config (falls back gracefully)", () => {
    // If we pass empty arrays for order, it should just alpha sort everything?
    // The implementation: if (idxA > -1 ...). if neither in list, alpha sort.
    const emptyConfig: SorterConfig = {
      topLevelKeyOrder: [],
      serviceKeyOrder: [],
      useServiceKeyGroups: false,
      preserveBlankLinesWithinServiceKeyGroups: true,
      addDocumentSeparator: false,
      addBlankLinesTopLevel: false,
      addBlankLinesServices: false,
      removeVersionKey: false,
      transformKeyValueLists: false
    };

    const input = `
b: 1
a: 1
services:
  web:
    d: 1
    c: 1
`;
    const result = DockerComposeSorter.sort(input, emptyConfig);

    // Expect alpha sort
    assert.ok(result.includes("a: 1"));
    assert.ok(result.indexOf("a: 1") < result.indexOf("b: 1"));

    assert.ok(result.includes("c: 1"));
    assert.ok(result.indexOf("c: 1") < result.indexOf("d: 1"));
  });

  /*
   * ==========================================
   * 3. Feature Flags
   * ==========================================
   */
  test("Feature: removeVersionKey = true", () => {
    const input = `version: '3.8'\nservices: {}`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ removeVersionKey: true }));
    assert.ok(!result.includes("version:"));
    assert.ok(result.includes("services:"));
  });

  test("Feature: removeVersionKey = false", () => {
    const input = `version: '3.8'\nservices: {}`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ removeVersionKey: false }));
    assert.ok(result.includes("version:"));
  });

  test("Feature: addDocumentSeparator = true", () => {
    const input = `services: {}`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ addDocumentSeparator: true }));
    assert.ok(result.startsWith("---\n"));
  });

  test("Feature: addDocumentSeparator = false", () => {
    const input = `---\nservices: {}`;
    // specific case: if it already exists, it shouldn't duplicate?
    // Implementation says: if (!output.startsWith("---"))
    const result = DockerComposeSorter.sort(input, cleanConfig({ addDocumentSeparator: true }));
    // If input already has it, output from doc.toString() might include it if it was part of the doc?
    // yaml library usually handles directivves.
    // The implementation logic: output = doc.toString(...). if(config.add... && !startWith) prepend.

    // doc.toString() often omits '---' unless explicitly asked or directives set.
    // If the original had it, does yaml.parseDocument keep it?
    // 'yaml' library: By default doc.toString() doesn't include --- unless directives are set.

    // Let's test checking if it adds it when requested
    const result2 = DockerComposeSorter.sort(
      "services: {}",
      cleanConfig({ addDocumentSeparator: false })
    );
    assert.ok(!result2.startsWith("---"));
  });

  test("Feature: addBlankLinesTopLevel", () => {
    const input = `version: '3'\nservices: {}`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ addBlankLinesTopLevel: true }));
    assert.ok(result.includes("\n\nservices:"));
  });

  test("Feature: transformKeyValueLists = true", () => {
    const input = `
services:
  app:
    environment:
      - NODE_ENV=production
      - DEBUG=true
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    // Should become a map
    assert.ok(result.includes("NODE_ENV: production"));
    // "true" might be quoted or not depending on YAML version/parser
    assert.ok(
      result.includes("DEBUG: true") ||
        result.includes('DEBUG: "true"') ||
        result.includes("DEBUG: 'true'")
    );
    assert.ok(!result.includes("- NODE_ENV=production"));
  });

  /*
   * ==========================================
   * 4. Edge Cases
   * ==========================================
   */
  test("Edge Case: Empty file", () => {
    // Yaml parser often returns null or empty doc
    const input = "";
    const result = DockerComposeSorter.sort(input, cleanConfig());
    assert.strictEqual(result, "");
  });

  test("Edge Case: Invalid YAML throws error with parser detail", () => {
    const input = "services: {"; // Missing closing brace
    assert.throws(() => DockerComposeSorter.sort(input, cleanConfig()), {
      message: /^Invalid YAML: .+/
    });
  });

  test("Edge Case: File already sorted should remain (mostly) unchanged", () => {
    const input = `version: '3.8'

services:
  web:
    image: nginx
`;
    // If we use same settings, it might change spacing slightly if original spacing was weird,
    // but structural content/order should match.
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        addBlankLinesTopLevel: true,
        addBlankLinesServices: false // input doesn't have blank lines in service
      })
    );
    // Standardize quotes or spacing might change
    assert.ok(result.includes("image: nginx"));
    assert.ok(result.includes("services:"));
  });

  /*
   * ==========================================
   * 5. Comments (CRITICAL)
   * ==========================================
   */
  test("Comments: Preserves top-level comments", () => {
    const input = `
# Header Comment
version: '3'
# Service Comment
services: {}
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());
    assert.ok(result.includes("# Header Comment"));
    assert.ok(result.includes("# Service Comment"));
  });

  test("Comments: Comments move with sorted keys", () => {
    const input = `
services:
  web:
    # Ports config
    ports: []
    # Image config
    image: nginx
`;
    // 'image' should come before 'ports' in default config.
    const result = DockerComposeSorter.sort(input, cleanConfig());

    const imgIdx = result.indexOf("image: nginx");
    const imgCommentIdx = result.indexOf("# Image config");
    const portsIdx = result.indexOf("ports: []");

    assert.ok(imgIdx < portsIdx); // Sorted

    // Comments must stay with their keys
    assert.ok(imgCommentIdx < imgIdx);
    assert.ok(imgIdx - imgCommentIdx < 50); // Close proximity

    assert.ok(result.indexOf("# Ports config") < portsIdx);
  });

  test("Comments: Inline comments preserved", () => {
    const input = `
services:
  web:
    image: nginx # The image
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());
    assert.ok(result.includes("image: nginx # The image"));
  });

  /*
   * ==========================================
   * 6. Lists to Maps (Advanced)
   * ==========================================
   */
  test("Transform: Handles multiple = signs", () => {
    const input = `
services:
  web:
    environment:
      - DB_URI=postgres://user:pass@localhost:5432/db
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes("DB_URI:"));
    assert.ok(result.includes("postgres://user:pass@localhost:5432/db"));
  });

  test("Transform: Ignores non-key-value strings", () => {
    const input = `
services:
  web:
    environment:
      - "JUST_A_STRING"
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    // Should remain a list
    assert.ok(result.includes('- "JUST_A_STRING"'));
  });

  test("Transform: Preserves comments on list items when converting", () => {
    const input = `
services:
  web:
    environment:
      # Prod env
      - ENV=prod # Inline too
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));

    assert.ok(result.includes("ENV: prod"));
    assert.ok(result.includes("# Prod env"));
    assert.ok(result.includes("# Inline too"));

    // Ensure comment is attached to the new map pair
    const lines = result.split("\n");
    const commentIdx = lines.findIndex((l) => l.includes("# Prod env"));
    const keyIdx = lines.findIndex((l) => l.includes("ENV: prod"));

    // Usually comment is line before
    assert.notStrictEqual(commentIdx, -1);
    assert.notStrictEqual(keyIdx, -1);
    assert.ok(commentIdx < keyIdx);
  });

  /*
   * ==========================================
   * 7. Robustness (line endings, multi-doc, anchors)
   * ==========================================
   */
  test("Robustness: Preserves CRLF line endings", () => {
    const input = 'services: {}\r\nversion: "3.8"\r\n';
    const result = DockerComposeSorter.sort(input, cleanConfig());

    assert.ok(result.includes("\r\n"));
    // No lone LF should remain once CRLF pairs are stripped
    assert.ok(!result.replace(/\r\n/g, "").includes("\n"));
    assert.ok(result.indexOf("version:") < result.indexOf("services:"));
  });

  test("Robustness: LF input stays LF", () => {
    const input = 'services: {}\nversion: "3.8"\n';
    const result = DockerComposeSorter.sort(input, cleanConfig());
    assert.ok(!result.includes("\r"));
  });

  test("Robustness: Multi-document files keep all documents sorted", () => {
    const input = `services: {}
version: "3.8"
---
networks: {}
services: {}
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ addBlankLinesTopLevel: false }));

    // Both documents survive, separated by ---
    assert.ok(result.includes("---"));
    assert.strictEqual(result.match(/services:/g)?.length, 2);
    assert.ok(result.includes("networks:"));

    // Each document is sorted: version before services (doc 1), services before networks (doc 2)
    assert.ok(result.indexOf("version:") < result.indexOf("services:"));
    const secondDoc = result.slice(result.indexOf("---"));
    assert.ok(secondDoc.indexOf("services:") < secondDoc.indexOf("networks:"));
  });

  test("Robustness: Anchors, aliases and merge keys are preserved", () => {
    const input = `x-common: &common
  restart: always
services:
  web:
    <<: *common
    image: nginx
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());

    assert.ok(result.includes("&common"));
    assert.ok(result.includes("*common"));
    assert.ok(result.includes("<<:"));
    assert.ok(result.includes("image: nginx"));
  });

  test("Robustness: Merge keys survive transformKeyValueLists", () => {
    const input = `x-env: &env
  environment:
    - A=1
services:
  web:
    <<: *env
    image: nginx
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes("<<:"));
    assert.ok(result.includes("A: 1") || result.includes('A: "1"') || result.includes("A: '1'"));
  });

  test("Robustness: Non-map root document returned unchanged", () => {
    const input = "- a\n- b\n";
    const result = DockerComposeSorter.sort(input, cleanConfig());
    assert.strictEqual(result, input);
  });

  test("Robustness: Honors custom indent width", () => {
    const input = `services:
  web:
    image: nginx
`;
    const result = DockerComposeSorter.sort(input, cleanConfig(), 4);
    assert.ok(result.includes("\n    web:"));
    assert.ok(result.includes("\n        image: nginx"));
  });

  test("Robustness: Sorting is idempotent", () => {
    const input = `networks: {}
services:
  web:
    ports: ["80:80"]
    image: nginx # comment
version: "3.8"
`;
    const once = DockerComposeSorter.sort(input, cleanConfig());
    const twice = DockerComposeSorter.sort(once, cleanConfig());
    assert.strictEqual(twice, once);
  });

  /*
   * ==========================================
   * 8. Idempotency with trailing comments (issue #21)
   * ==========================================
   *
   * A comment that closes a block absorbs the blank line separating it from the
   * next section as trailing newlines in its `comment` string. That blank line
   * is also owned by the next key's `spaceBefore`, so without normalization the
   * two stack and a new blank line is added on every format run.
   */
  test("Idempotency: trailing comment before a top-level section (issue #21)", () => {
    const input = `services:
  nginx:
    image: nginx
    networks:
      - nginx-net
    # Comment

networks:
  nginx-net:
    name: nginx-net
`;
    const expected = `services:
  nginx:
    image: nginx
    networks:
      - nginx-net
    # Comment

networks:
  nginx-net:
    name: nginx-net
`;
    const once = DockerComposeSorter.sort(input, cleanConfig());
    // Exactly one blank line between the comment and the next section.
    assert.strictEqual(once, expected);

    // Re-running must not add further blank lines.
    let current = once;
    for (let i = 0; i < 4; i++) {
      current = DockerComposeSorter.sort(current, cleanConfig());
      assert.strictEqual(current, once, `run ${i + 2} changed the output`);
    }
  });

  test("Idempotency: trailing comment between two services", () => {
    const input = `services:
  alpha:
    image: alpha
    # tail comment

  beta:
    image: beta
`;
    const once = DockerComposeSorter.sort(input, cleanConfig());
    const twice = DockerComposeSorter.sort(once, cleanConfig());
    assert.strictEqual(twice, once);
    // Single blank line between the comment and the next service.
    assert.ok(once.includes("# tail comment\n\n  beta:"));
    assert.ok(!once.includes("# tail comment\n\n\n"));
  });

  test("Idempotency: deeply nested trailing comment before a section", () => {
    const input = `services:
  nginx:
    image: nginx
    networks:
      - nginx-net
      # deep comment

networks:
  net: {}
`;
    const once = DockerComposeSorter.sort(input, cleanConfig());
    const twice = DockerComposeSorter.sort(once, cleanConfig());
    assert.strictEqual(twice, once);
    assert.ok(once.includes("# deep comment\n\nnetworks:"));
    assert.ok(!once.includes("# deep comment\n\n\n"));
  });

  test("Idempotency: blank line inside a block (no spaceBefore) is preserved", () => {
    // The comment closes the `environment` list and is followed by `labels`, a
    // service key that never receives `spaceBefore` (only top-level keys and
    // service names do). The blank line is intra-block and must survive
    // untouched, proving the fix is not over-eager. Keys are already in config
    // order so sorting does not move them.
    const input = `services:
  web:
    image: nginx
    environment:
      - A=1
      # note

    labels:
      - x=y
`;
    const once = DockerComposeSorter.sort(input, cleanConfig());
    const twice = DockerComposeSorter.sort(once, cleanConfig());
    assert.strictEqual(twice, once);
    assert.ok(once.includes("# note\n\n    labels:"));
  });

  /*
   * ==========================================
   * 9. Issue #34: Trailing Null / Empty Scalar Spacing
   * ==========================================
   */
  test("Issue #34: Service network ending with colon does not produce extra blank lines", () => {
    const input = `services:
  langflow:
    networks:
      outbound_network:

  other:
    image: nginx
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());
    assert.ok(result.includes("outbound_network:\n\n  other:"));
    assert.ok(!result.includes("outbound_network:\n\n\n"));
  });

  test("Issue #34: Trailing null scalar is idempotent across multiple runs", () => {
    const input = `services:
  langflow:
    networks:
      outbound_network:

  other:
    image: nginx
`;
    let current = input;
    for (let i = 0; i < 5; i++) {
      current = DockerComposeSorter.sort(current, cleanConfig());
      assert.ok(current.includes("outbound_network:\n\n  other:"));
      assert.ok(!current.includes("outbound_network:\n\n\n"));
    }
  });

  test("Issue #34: Trailing null scalar with inline comment retains single blank line", () => {
    const input = `services:
  langflow:
    networks:
      outbound_network: # outbound proxy network

  other:
    image: nginx
`;
    const once = DockerComposeSorter.sort(input, cleanConfig());
    const twice = DockerComposeSorter.sort(once, cleanConfig());
    assert.strictEqual(twice, once);
    assert.ok(once.includes("outbound_network: # outbound proxy network\n\n  other:"));
    assert.ok(!once.includes("outbound_network: # outbound proxy network\n\n\n"));
  });

  test("Issue #34: Top-level section ending with colon does not produce extra blank lines", () => {
    const input = `services:
  web:
    image: nginx

networks:
  default:

volumes:
  data:
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({ topLevelKeyOrder: ["services", "networks", "volumes"] })
    );
    assert.ok(result.includes("default:\n\nvolumes:"));
    assert.ok(!result.includes("default:\n\n\n"));
  });

  /*
   * ==========================================
   * 10. Issue #45: Support Jinja2 Compose Templates
   * ==========================================
   */
  test("Issue #45: Sorts Compose files containing Jinja2 template expressions", () => {
    const input = `services:
  web:
    environment:
      APP_ENV: "{{ env | default('production') }}"
    ports:
      - "{{ host_port }}:80"
    image: "{{ image_name }}:{{ tag }}"
    container_name: "{{ app_name }}"
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());
    const webSection = result.slice(result.indexOf("  web:"));

    const containerIdx = webSection.indexOf("container_name:");
    const imageIdx = webSection.indexOf("image:");
    const portsIdx = webSection.indexOf("ports:");
    const envIdx = webSection.indexOf("environment:");

    assert.ok(containerIdx < imageIdx);
    assert.ok(imageIdx < portsIdx);
    assert.ok(portsIdx < envIdx);
    assert.ok(result.includes("\"{{ env | default('production') }}\""));
    assert.ok(result.includes('"{{ image_name }}:{{ tag }}"'));
  });

  test("Issue #45: Jinja2 Compose template sorting is idempotent", () => {
    const input = `services:
  web:
    image: "{{ image_name }}"
    container_name: "{{ app_name }}"
`;
    const once = DockerComposeSorter.sort(input, cleanConfig());
    const twice = DockerComposeSorter.sort(once, cleanConfig());
    assert.strictEqual(twice, once);
  });

  /*
   * ==========================================
   * 11. Merge Keys & Enhanced List Transformation
   * ==========================================
   */
  test("Merge keys (<<) are prioritized to top of service definitions by default", () => {
    const input = `x-common: &common
  restart: always

services:
  web:
    image: nginx
    container_name: web
    <<: *common
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());
    const webSection = result.slice(result.indexOf("  web:"));
    const mergeIdx = webSection.indexOf("<<: *common");
    const containerIdx = webSection.indexOf("container_name: web");
    const imageIdx = webSection.indexOf("image: nginx");

    assert.ok(mergeIdx !== -1, "Expected merge key in web section");
    assert.ok(mergeIdx < containerIdx, "Expected << to come before container_name");
    assert.ok(containerIdx < imageIdx, "Expected container_name before image");
  });

  test("Merge keys (<<) are prioritized to top of service definitions in grouped mode", () => {
    const input = `x-common: &common
  restart: always

services:
  web:
    image: nginx
    <<: *common
    container_name: web
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        serviceKeyGroups: [["container_name"], ["image"]]
      })
    );
    const webSection = result.slice(result.indexOf("  web:"));
    const mergeIdx = webSection.indexOf("<<: *common");
    const containerIdx = webSection.indexOf("container_name: web");

    assert.ok(mergeIdx !== -1);
    assert.ok(mergeIdx < containerIdx, "Expected << to come before group 0 in grouped mode");
  });

  test("Transform: supports empty values (e.g., - FOO= -> FOO: '')", () => {
    const input = `services:
  app:
    environment:
      - FOO=
      - BAR=baz
      - EMPTY=
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes('FOO: ""') || result.includes("FOO: ''") || result.includes("FOO:"));
    assert.ok(result.includes("BAR: baz") || result.includes('BAR: "baz"'));
    assert.ok(
      result.includes('EMPTY: ""') || result.includes("EMPTY: ''") || result.includes("EMPTY:")
    );
  });

  test("Transform: safely scopes transformation to compose keys and ignores unapproved keys", () => {
    const input = `services:
  app:
    labels:
      - traefik.enable=true
    extra_hosts:
      - somehost=162.242.195.82
    command:
      - "--config=/app/config.yaml"
      - "--log-level=debug"
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    // labels and extra_hosts should transform to map
    assert.ok(result.includes("traefik.enable: true") || result.includes('traefik.enable: "true"'));
    assert.ok(
      result.includes("somehost: 162.242.195.82") || result.includes('somehost: "162.242.195.82"')
    );
    // command must remain a sequence
    assert.ok(result.includes('- "--config=/app/config.yaml"'));
    assert.ok(result.includes('- "--log-level=debug"'));
  });

  test("Merge keys (<<) after top-level anchors preserve anchor declaration before alias", () => {
    const input = `x-base: &base
  name: shared

<<: *base

services:
  web:
    image: nginx
`;
    const result = DockerComposeSorter.sort(input, cleanConfig());
    const anchorIdx = result.indexOf("x-base: &base");
    const mergeIdx = result.indexOf("<<: *base");
    assert.ok(anchorIdx !== -1, "Expected anchor to be present");
    assert.ok(mergeIdx !== -1, "Expected merge key to be present");
    assert.ok(anchorIdx < mergeIdx, "Expected anchor declaration to precede merge key alias");
  });

  test("Transform: refuses sequences with duplicate keys to prevent map key collision", () => {
    const input = `services:
  app:
    environment:
      - FOO=1
      - FOO=2
`;
    // Should safely leave the sequence untouched rather than throwing or dropping keys
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes("- FOO=1"), "Expected FOO=1 sequence item to be preserved");
    assert.ok(result.includes("- FOO=2"), "Expected FOO=2 sequence item to be preserved");
  });

  test("Feature: addDocumentSeparator = true does not duplicate existing separator after comments", () => {
    const input = `# File-level header comment
---
services:
  web:
    image: nginx
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ addDocumentSeparator: true }));
    const matches = result.match(/---/g);
    assert.strictEqual(matches?.length, 1, "Expected exactly one document separator");
    const commentIdx = result.indexOf("# File-level header comment");
    const sepIdx = result.indexOf("---");
    assert.ok(commentIdx !== -1 && sepIdx !== -1);
  });

  /*
   * ==========================================
   * 12. AST Transform & Spacing Edge Cases
   * ==========================================
   */
  test("Transform: leaves empty sequence untouched", () => {
    const input = `services:
  app:
    environment: []
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes("environment: []"));
  });

  test("Transform: refuses sequences containing non-scalar or mapping items", () => {
    const input = `services:
  app:
    environment:
      - FOO=1
      - nested:
          bar: 1
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes("- FOO=1"));
    assert.ok(result.includes("nested:"));
  });

  test("Transform: preserves comment directly on the sequence node", () => {
    const input = `services:
  app:
    environment: # sequence comment
      - FOO=1
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes("# sequence comment"));
    assert.ok(result.includes("FOO: 1") || result.includes('FOO: "1"'));
  });

  test("Transform: preserves commentBefore on sequence items when converting to map", () => {
    const input = `services:
  app:
    environment:
      # Lead comment before item
      - FOO=bar
`;
    const result = DockerComposeSorter.sort(input, cleanConfig({ transformKeyValueLists: true }));
    assert.ok(result.includes("# Lead comment before item"));
    assert.ok(result.includes("FOO: bar") || result.includes('FOO: "bar"'));
  });

  test("Group spacing gracefully handles non-scalar complex keys inside service mapping", () => {
    const input = `services:
  app:
    image: node:20
    ? [complex, key]
    : value
`;
    const result = DockerComposeSorter.sort(
      input,
      cleanConfig({
        useServiceKeyGroups: true,
        serviceKeyGroups: [["image"]]
      })
    );
    assert.ok(result.includes("image: node:20"));
    assert.ok(result.includes("[ complex, key ]") || result.includes("[complex, key]"));
  });

  /*
   * ==========================================
   * 13. Phase 0 Engine Hardening Regressions
   * ==========================================
   */
  suite("Phase 0 engine hardening regressions", () => {
    suite("UTF-8 BOM handling [P0-1]", () => {
      test("Preserves BOM on map root and sorts keys idempotently", () => {
        const input = '\uFEFFservices: {}\nversion: "3.8"\n';
        const once = DockerComposeSorter.sort(input);
        assert.ok(once.startsWith("\uFEFF"), "Expected output to preserve leading BOM");
        assert.ok(once.indexOf("version:") < once.indexOf("services:"));
        assert.strictEqual(DockerComposeSorter.sort(once), once);
      });

      test("Does not throw on BOM-prefixed sequence root and preserves BOM", () => {
        const input = "\uFEFF- a\n- b\n";
        const result = DockerComposeSorter.sort(input);
        assert.strictEqual(result, input);
      });

      test("Preserves BOM on empty document and BOM + CRLF document", () => {
        assert.strictEqual(DockerComposeSorter.sort("\uFEFF"), "\uFEFF");
        const crlfInput = '\uFEFFservices: {}\r\nversion: "3.8"\r\n';
        const result = DockerComposeSorter.sort(crlfInput);
        assert.ok(result.startsWith('\uFEFFversion: "3.8"\r\n\r\nservices: {}\r\n'));
        assert.strictEqual(DockerComposeSorter.sort(result), result);
      });
    });

    suite("Shared anchor guard in transformKeyValueLists [P0-2]", () => {
      const config = cleanConfig({ transformKeyValueLists: true });

      test("Refuses to convert anchored sequence shared with non-transformable command key", () => {
        const input = `x-args: &shared
  - FOO=bar

services:
  app:
    command: *shared
    environment: *shared
`;
        const result = DockerComposeSorter.sort(input, config);
        const parsed = yaml.parse(result);
        assert.ok(Array.isArray(parsed.services.app.command), "command must remain an array");
        assert.deepStrictEqual(parsed.services.app.command, ["FOO=bar"]);
        assert.deepStrictEqual(parsed.services.app.environment, ["FOO=bar"]);
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });

      test("Refuses to convert anchored sequence shared with an unrelated x-* alias", () => {
        const input = `x-args: &shared
  - FOO=bar
x-copy: *shared

services:
  app:
    environment: *shared
`;
        const result = DockerComposeSorter.sort(input, config);
        const parsed = yaml.parse(result);
        assert.ok(Array.isArray(parsed["x-copy"]), "x-copy must remain an array");
        assert.deepStrictEqual(parsed.services.app.environment, ["FOO=bar"]);
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });

      test("Refuses to convert sequence anchored on a non-transformable key", () => {
        const input = `services:
  a:
    command: &shared
      - FOO=bar
  b:
    environment: *shared
`;
        const result = DockerComposeSorter.sort(input, config);
        const parsed = yaml.parse(result);
        assert.ok(Array.isArray(parsed.services.a.command), "services.a.command must stay array");
        assert.deepStrictEqual(parsed.services.b.environment, ["FOO=bar"]);
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });

      test("Refuses to convert sequence anchored on environment when aliased by command", () => {
        const input = `services:
  a:
    environment: &shared
      - FOO=bar
  b:
    command: *shared
`;
        const result = DockerComposeSorter.sort(input, config);
        const parsed = yaml.parse(result);
        assert.ok(Array.isArray(parsed.services.b.command), "services.b.command must stay array");
        assert.deepStrictEqual(parsed.services.a.environment, ["FOO=bar"]);
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });
    });

    suite("Intra-map anchor/alias dependency ordering [P0-3]", () => {
      test("Prioritizes <<: *common above environment: *env referencing root anchors", () => {
        const input = `x-common: &common
  restart: always
x-env: &env
  A: "1"

services:
  web:
    environment: *env
    image: nginx
    <<: *common
`;
        const result = DockerComposeSorter.sort(input);
        const web = result.slice(result.indexOf("  web:"));
        assert.ok(web.indexOf("<<: *common") < web.indexOf("image: nginx"));
        assert.ok(web.indexOf("image: nginx") < web.indexOf("environment: *env"));
        assert.deepStrictEqual(
          yaml.parse(result, { merge: true }),
          yaml.parse(input, { merge: true })
        );
        assert.strictEqual(DockerComposeSorter.sort(result), result);
      });

      test("Keeps service key groups contiguous when keys reference root anchors", () => {
        const input = `x-env: &env
  A: "1"
x-lbl: &lbl
  app: web

services:
  web:
    labels: *lbl
    env_file: .env
    environment: *env
    healthcheck:
      test: ["CMD", "true"]
`;
        const config = cleanConfig({ useServiceKeyGroups: true });
        const result = DockerComposeSorter.sort(input, config);
        const web = result.slice(result.indexOf("  web:"));
        assert.ok(web.indexOf("environment: *env") < web.indexOf("env_file: .env"));
        assert.ok(web.indexOf("env_file: .env") < web.indexOf("labels: *lbl"));
        assert.ok(web.indexOf("labels: *lbl") < web.indexOf("healthcheck:"));
        assert.ok(web.includes("environment: *env\n    env_file: .env\n\n    labels: *lbl"));
        assert.strictEqual(DockerComposeSorter.sort(result, config), result);
      });

      test("Preserves order when an alias precedes a shadowed anchor redefinition", () => {
        const input = `x-root: &env
  FROM: root

services:
  web:
    environment: *env
    x-shadow: &env
      FROM: local
    image: nginx
`;
        const result = DockerComposeSorter.sort(input);
        const parsed = yaml.parse(result);
        assert.strictEqual(parsed.services.web.environment.FROM, "root");
        assert.strictEqual(parsed.services.web["x-shadow"].FROM, "local");
        assert.strictEqual(DockerComposeSorter.sort(result), result);
      });
    });

    suite("removeVersionKey comment-rescue idempotency [P0-4]", () => {
      test("Is strictly idempotent on Run 1 when top version has inline comment without file header", () => {
        const input = `version: "3.8" # old version
services: {}
networks: {}
`;
        const config = cleanConfig({ removeVersionKey: true });
        const once = DockerComposeSorter.sort(input, config);
        const twice = DockerComposeSorter.sort(once, config);
        assert.strictEqual(twice, once);
        assert.ok(once.includes("# old version"));
        assert.ok(!once.includes("version:"));
      });

      test("Does not teleport bottom-of-file version comment above preceding x-* blocks", () => {
        const input = `x-common: &common
  restart: always

services:
  web:
    <<: *common
    image: nginx

# legacy version note
version: "3.8"
`;
        const config = cleanConfig({ removeVersionKey: true });
        const once = DockerComposeSorter.sort(input, config);
        const twice = DockerComposeSorter.sort(once, config);
        assert.strictEqual(twice, once);
        assert.ok(once.includes("# legacy version note"));
        assert.ok(
          once.indexOf("x-common: &common") < once.indexOf("# legacy version note"),
          "Expected bottom version comment to stay below x-common"
        );
      });

      test("Attaches mid-file version comment to following sibling instead of top of file", () => {
        const input = `x-common: &common
  restart: always
# old version
version: "3.8"
services: {}
`;
        const config = cleanConfig({ removeVersionKey: true });
        const once = DockerComposeSorter.sort(input, config);
        const twice = DockerComposeSorter.sort(once, config);
        assert.strictEqual(twice, once);
        assert.ok(once.indexOf("x-common: &common") < once.indexOf("# old version"));
        assert.ok(once.indexOf("# old version") < once.indexOf("services:"));
      });

      test("Is idempotent with removeVersionKey and addDocumentSeparator together", () => {
        const input = `version: "3.8" # old version
services: {}
`;
        const config = cleanConfig({ removeVersionKey: true, addDocumentSeparator: true });
        const once = DockerComposeSorter.sort(input, config);
        const twice = DockerComposeSorter.sort(once, config);
        assert.strictEqual(twice, once);
        assert.ok(once.startsWith("---\n# old version\nservices: {}\n"));
      });
    });

    suite("Empty multi-document newline accumulation [P0-5]", () => {
      test("Trailing empty document after --- is strictly idempotent", () => {
        const input = "services:\n  web:\n    image: nginx\n---\n";
        let current = DockerComposeSorter.sort(input);
        assert.strictEqual(current, input);
        for (let i = 0; i < 4; i++) {
          const next = DockerComposeSorter.sort(current);
          assert.strictEqual(next, current, `Diverged on run ${i + 2}`);
          current = next;
        }
      });

      test("Intermediate empty document between --- separators is strictly idempotent", () => {
        const input = "services: {}\n---\n---\nnetworks: {}\n";
        const once = DockerComposeSorter.sort(input);
        const twice = DockerComposeSorter.sort(once);
        assert.strictEqual(twice, once);
        assert.strictEqual(once, input);
      });

      test("Explicit null document in multi-document stream is preserved", () => {
        const input = "services: {}\n---\nnull\n";
        const once = DockerComposeSorter.sort(input);
        const twice = DockerComposeSorter.sort(once);
        assert.strictEqual(twice, once);
        assert.strictEqual(once, input);
      });

      test("Explicit document-end marker (...) on empty trailing document is preserved", () => {
        const input = "services:\n  web:\n    image: nginx\n---\n...\n";
        const once = sortCompose(input);
        const twice = sortCompose(once);
        assert.strictEqual(twice, once);
        assert.ok(once.includes("..."), "Expected explicit ... document-end marker to survive");
      });

      test("Reordering a commented top-level key to index 0 is single-pass idempotent", () => {
        const input = 'services:\n  web:\n    image: nginx\n\n# Version comment\nversion: "3.8"\n';
        const once = sortCompose(input);
        const twice = sortCompose(once);
        assert.strictEqual(twice, once);
        assert.ok(once.includes("# Version comment"));
      });

      test("Removing uncommented version above a commented services key is single-pass idempotent", () => {
        const input = 'version: "3.8"\n# Services section\nservices:\n  web:\n    image: nginx\n';
        const once = sortCompose(input, { removeVersionKey: true });
        const twice = sortCompose(once, { removeVersionKey: true });
        assert.strictEqual(twice, once);
        assert.ok(once.includes("# Services section"));
      });
    });

    suite("Public library API hardening [P0-6, P1-7, P1-8, P1-9, P1-10]", () => {
      test("DockerComposeSorter.sort and sortCompose accept omitted or partial config", () => {
        const input = 'services: {}\nversion: "3.8"\n';
        const defaultResult = DockerComposeSorter.sort(input);
        assert.strictEqual(defaultResult, 'version: "3.8"\n\nservices: {}\n');
        assert.strictEqual(sortCompose(input), defaultResult);

        const partialResult = sortCompose(input, { removeVersionKey: true });
        assert.strictEqual(partialResult, "services: {}\n");
      });

      test("resolveSorterConfig merges partial overrides with defaults", () => {
        assert.strictEqual(resolveSorterConfig(), DEFAULT_CONFIG);
        const merged = resolveSorterConfig({
          removeVersionKey: true,
          addBlankLinesTopLevel: false
        });
        assert.strictEqual(merged.removeVersionKey, true);
        assert.strictEqual(merged.addBlankLinesTopLevel, false);
        assert.strictEqual(merged.addBlankLinesServices, DEFAULT_CONFIG.addBlankLinesServices);
        assert.deepStrictEqual(merged.topLevelKeyOrder, DEFAULT_CONFIG.topLevelKeyOrder);
      });

      test("Validates indent before early returns", () => {
        for (const badIndent of [0, -2, 2.5, Number.NaN, 17, Number.POSITIVE_INFINITY]) {
          assert.throws(() => DockerComposeSorter.sort("", {}, badIndent), RangeError);
          assert.throws(() => DockerComposeSorter.sort("- a\n- b\n", {}, badIndent), RangeError);
          assert.throws(() => sortCompose("services: {}\n", {}, badIndent), RangeError);
        }
        assert.strictEqual(
          sortCompose("services:\n  web:\n    image: nginx\n", {}, 1),
          "services:\n web:\n  image: nginx\n"
        );
        assert.doesNotThrow(() => sortCompose("services: {}\n", {}, 16));
      });

      test("Default constants and config are deeply frozen", () => {
        assert.ok(Object.isFrozen(DEFAULT_CONFIG));
        assert.ok(Object.isFrozen(DEFAULT_TOP_LEVEL_KEY_ORDER));
        assert.ok(Object.isFrozen(DEFAULT_SERVICE_KEY_ORDER));
        assert.ok(Object.isFrozen(CORE_DEFAULT_SERVICE_KEY_GROUPS));
        for (const group of CORE_DEFAULT_SERVICE_KEY_GROUPS) {
          assert.ok(Object.isFrozen(group));
        }
      });

      test("Throws structured ComposeSortError with line, column, code, and cause on invalid YAML", () => {
        const input = "services:\n  web:\n    ports: [80\n";
        let caught: unknown;
        try {
          sortCompose(input);
        } catch (err) {
          caught = err;
        }
        assert.ok(caught instanceof Error);
        assert.ok(caught instanceof ComposeSortError);
        assert.match(caught.message, /^Invalid YAML: /);
        assert.strictEqual(typeof caught.line, "number");
        assert.strictEqual(typeof caught.column, "number");
        assert.strictEqual(typeof caught.code, "string");
        assert.ok(caught.cause !== undefined);
      });
    });

    suite("Group internal blank lines [P1-1]", () => {
      test("Does not shift blank line to earlier keys inside an already-sorted 3+ key group", () => {
        const input = `services:
  app:
    image: nginx

    apple: 1
    banana: 2

    cherry: 3
`;
        const config = cleanConfig({
          useServiceKeyGroups: true,
          preserveBlankLinesWithinServiceKeyGroups: true
        });
        const once = DockerComposeSorter.sort(input, config);
        assert.strictEqual(once, input);
        assert.strictEqual(DockerComposeSorter.sort(once, config), once);
      });

      test("Strips intra-group trailing comment blank lines when preserveBlankLinesWithinServiceKeyGroups=false", () => {
        const input = `services:
  app:
    environment:
      - A=1
      # end of env

    env_file: .env
`;
        const config = cleanConfig({
          useServiceKeyGroups: true,
          preserveBlankLinesWithinServiceKeyGroups: false,
          serviceKeyGroups: [["environment", "env_file"]]
        });
        const once = DockerComposeSorter.sort(input, config);
        assert.ok(once.includes("# end of env\n    env_file: .env"));
        assert.ok(!once.includes("# end of env\n\n    env_file: .env"));
        assert.strictEqual(DockerComposeSorter.sort(once, config), once);
      });
    });

    suite("Post-separator and multi-paragraph headers [P1-2]", () => {
      test("Splits post-separator header from adjacent first-key comment", () => {
        const input = `---
# Document header

# Services note
services: {}
version: "3.8"
`;
        const once = DockerComposeSorter.sort(input);
        assert.ok(
          once.startsWith(
            '---\n# Document header\n\nversion: "3.8"\n\n# Services note\nservices: {}\n'
          )
        );
        assert.strictEqual(DockerComposeSorter.sort(once), once);
      });

      test("Keeps multi-paragraph file header together and attaches only final block to first key", () => {
        const input = `# Header paragraph 1

# Header paragraph 2

# Services note
services: {}
version: "3.8"
`;
        const once = DockerComposeSorter.sort(input);
        assert.ok(
          once.startsWith(
            '# Header paragraph 1\n\n# Header paragraph 2\n\nversion: "3.8"\n\n# Services note\nservices: {}\n'
          )
        );
        assert.strictEqual(DockerComposeSorter.sort(once), once);
      });

      test("Keeps multi-paragraph post-separator header together and idempotent across reordering", () => {
        const input = `---
# Header 1

# Header 2

# Services note
services: {}
version: "3.8"
`;
        const once = DockerComposeSorter.sort(input);
        assert.ok(
          once.startsWith(
            '---\n# Header 1\n\n# Header 2\n\nversion: "3.8"\n\n# Services note\nservices: {}\n'
          )
        );
        assert.strictEqual(DockerComposeSorter.sort(once), once);

        const reordered = DockerComposeSorter.sort(once, {
          topLevelKeyOrder: ["services", "version"]
        });
        assert.ok(
          reordered.startsWith("---\n# Header 1\n\n# Header 2\n\n# Services note\nservices: {}")
        );
      });
    });

    suite("Deterministic codepoint fallback sorting [P1-3]", () => {
      test("Sorts unknown keys in deterministic codepoint order in flat and grouped modes", () => {
        const input = `services:
  app:
    ä_key: 1
    z_key: 2
    a_key: 3
    Z_key: 4
`;
        for (const useServiceKeyGroups of [false, true]) {
          const result = sortCompose(input, { useServiceKeyGroups });
          const app = result.slice(result.indexOf("  app:"));
          assert.ok(app.indexOf("Z_key:") < app.indexOf("a_key:"));
          assert.ok(app.indexOf("a_key:") < app.indexOf("z_key:"));
          assert.ok(app.indexOf("z_key:") < app.indexOf("ä_key:"));
        }
      });
    });

    suite("Consistent addBlankLinesServices=false and addBlankLinesTopLevel=false [P1-4]", () => {
      test("addBlankLinesServices=false removes existing blank lines and comment blanks between services", () => {
        const input = `services:
  web:
    image: nginx
    # end of web

  api:
    image: node

  worker:
    image: redis
`;
        const config = cleanConfig({ addBlankLinesServices: false });
        const once = DockerComposeSorter.sort(input, config);
        assert.ok(once.includes("# end of web\n  api:"));
        assert.ok(once.includes("image: node\n  worker:"));
        assert.ok(!once.includes("\n\n  api:"));
        assert.ok(!once.includes("\n\n  worker:"));
        assert.strictEqual(DockerComposeSorter.sort(once, config), once);
      });

      test("addBlankLinesTopLevel=false removes trailing comment boundary blanks between sections", () => {
        const input = `services:
  web:
    image: nginx
    # end of services

networks:
  default: {}
`;
        const config = cleanConfig({ addBlankLinesTopLevel: false });
        const once = DockerComposeSorter.sort(input, config);
        assert.ok(once.includes("# end of services\nnetworks:"));
        assert.ok(!once.includes("# end of services\n\nnetworks:"));
        assert.strictEqual(DockerComposeSorter.sort(once, config), once);
      });
    });
  });
});
