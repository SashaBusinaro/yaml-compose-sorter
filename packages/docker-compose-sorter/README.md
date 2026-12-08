# docker-compose-sorter

[![CI](https://github.com/SashaBusinaro/yaml-compose-sorter/actions/workflows/ci.yml/badge.svg)](https://github.com/SashaBusinaro/yaml-compose-sorter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/SashaBusinaro/yaml-compose-sorter)](LICENSE)

Standalone CLI and Node.js library to standardize, sort, and format Docker Compose YAML files while preserving comments, anchors, merge keys, multi-document streams, and line endings.

Powered by the same pure AST engine as the [Docker Compose Sorter VS Code extension](https://marketplace.visualstudio.com/items?itemName=SashaBusinaro.yaml-compose-sorter).

## Requirements

- Node.js `>= 20.0.0`

## Installation

Install as a project dev dependency (recommended for teams and CI):

```bash
npm install --save-dev docker-compose-sorter
```

Or install globally:

```bash
npm install --global docker-compose-sorter
```

Or run on demand with `npx`:

```bash
npx docker-compose-sorter compose.yaml
```

## CLI Usage

```text
Usage: docker-compose-sorter [options] [files...]
```

By default, `docker-compose-sorter` is **safe and non-destructive** — it prints formatted YAML to `stdout` without modifying files on disk.

### Common Commands

```bash
# Print formatted YAML to stdout
docker-compose-sorter compose.yaml

# Format one or more files in-place (writes only when content changes)
docker-compose-sorter --write compose.yaml compose.prod.yaml

# Check whether files are already formatted (ideal for CI)
docker-compose-sorter --check compose.yaml compose.prod.yaml

# Format from stdin to stdout
cat compose.yaml | docker-compose-sorter

# Format from stdin while resolving project config relative to a virtual path
docker-compose-sorter --stdin-filepath path/to/compose.yaml < compose.yaml

# Use an explicit configuration file or ignore project configs
docker-compose-sorter --config ./ci-sorter.json --check compose.yaml
docker-compose-sorter --no-config --indent 4 compose.yaml
```

### Options

| Flag                      | Description                                                                                                         |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------ |
| `-w, --write`             | Format files in-place (only writes when output differs from input). Mutually exclusive with `--check` and `stdin`.  |
| `-c, --check`             | Check whether inputs are formatted. Prints `[warn] <path>` to `stderr` and exits `1` if any input needs formatting. |
| `--config <path>`         | Load configuration from an explicit JSON file. Mutually exclusive with `--no-config`.                               |
| `--no-config`             | Ignore `.compose-sorter.json` / `compose-sorter.json` files and use built-in defaults.                              |
| `--indent <n>`            | Indentation width in spaces (integer `1..16`). Overrides the config file `indent` setting (default `2`).            |
| `--stdin-filepath <path>` | Read from `stdin` and resolve project config relative to `<path>` (the path does not need to exist on disk).        |
| `-h, --help`              | Print usage information to `stdout` and exit `0`.                                                                   |
| `-v, --version`           | Print the package version to `stdout` and exit `0`.                                                                 |

### Streams & Exit Codes

- `stdout` is strictly reserved for formatted YAML, `--help`, and `--version`.
- `stderr` receives all diagnostics, usage errors, and `--check` warnings.
- Multi-file runs process every provided file and exit with the highest-severity status:

| Exit Code | Meaning                                                                     |
| :-------- | :-------------------------------------------------------------------------- |
| `0`       | Success (all files formatted, or already formatted under `--check`).        |
| `1`       | One or more inputs require formatting under `--check`.                      |
| `2`       | Usage error, invalid configuration, file I/O error, or invalid YAML syntax. |

> [!NOTE]
> **Jinja2 Templates**: Quoted Jinja2 expressions (for example `image: "{{ web_image }}"`) are valid YAML and are formatted cleanly. Unquoted Jinja2 control-flow tags (such as `{% if %}` / `{% endif %}`) are not valid YAML and cause the CLI to exit with code `2` (unlike the VS Code extension, which silently skips invalid YAML on Format-on-Save).

## Project Configuration

`docker-compose-sorter` shares a single JSON configuration format between the CLI and the VS Code extension.

Starting from the directory of each target file (or `--stdin-filepath`), the sorter walks upward looking for the first matching file:

1. `.compose-sorter.json`
2. `compose-sorter.json`

### Example `.compose-sorter.json`

Add `"$schema"` for editor validation and autocomplete:

```json
{
  "$schema": "./node_modules/docker-compose-sorter/schema.json",
  "indent": 2,
  "removeVersionKey": true,
  "useServiceKeyGroups": true,
  "addBlankLinesBetweenTopLevelKeys": true,
  "addBlankLinesBetweenServices": true,
  "transformKeyValueLists": false
}
```

### Configuration Options

| Option                                     | Type                | Default                                                                                                                                                                       | Description                                                                                                          |
| :----------------------------------------- | :------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| `$schema`                                  | `string`            | —                                                                                                                                                                             | Optional JSON Schema URI for editor autocomplete (ignored at runtime).                                               |
| `indent`                                   | `integer` (`1..16`) | `2`                                                                                                                                                                           | Number of spaces used for YAML indentation.                                                                          |
| `topLevelKeyOrder`                         | `string[]`          | `["version", "name", "services", "volumes", "networks", "configs", "secrets"]`                                                                                                | Order of top-level keys.                                                                                             |
| `serviceKeyOrder`                          | `string[]`          | `["container_name", "image", "build", "restart", "depends_on", "ports", "expose", "volumes", "environment", "env_file", "networks", "labels", "healthcheck"]`                 | Order of keys inside each service definition.                                                                        |
| `serviceKeyGroups`                         | `string[][]`        | `[["container_name"], ["image", "build"], ["restart", "depends_on"], ["ports", "expose"], ["volumes"], ["environment", "env_file"], ["networks"], ["labels", "healthcheck"]]` | Ordered groups of service keys used when `useServiceKeyGroups` is `true`, with blank lines between populated groups. |
| `useServiceKeyGroups`                      | `boolean`           | `false`                                                                                                                                                                       | Use `serviceKeyGroups` instead of `serviceKeyOrder`.                                                                 |
| `preserveBlankLinesWithinServiceKeyGroups` | `boolean`           | `true`                                                                                                                                                                        | Preserve blank lines within configured service-key groups and between unknown service keys.                          |
| `addDocumentSeparator`                     | `boolean`           | `false`                                                                                                                                                                       | Add a leading `---` document separator at the start of the file.                                                     |
| `addBlankLinesBetweenTopLevelKeys`         | `boolean`           | `true`                                                                                                                                                                        | Insert a blank line between top-level blocks.                                                                        |
| `addBlankLinesBetweenServices`             | `boolean`           | `true`                                                                                                                                                                        | Insert a blank line between service definitions.                                                                     |
| `removeVersionKey`                         | `boolean`           | `false`                                                                                                                                                                       | Remove the deprecated `version` top-level key (retained if referenced by an anchor).                                 |
| `transformKeyValueLists`                   | `boolean`           | `false`                                                                                                                                                                       | Convert `KEY=VALUE` arrays (e.g., `environment`, `labels`, `extra_hosts`) into YAML maps.                            |

Unknown keys, wrong types, invalid JSON, or files larger than 1 MB are rejected with a `ConfigError` (exit code `2`).

## Integrations

### `dprint` (`dprint-plugin-exec`)

Install `docker-compose-sorter` locally (`npm i -D docker-compose-sorter`) or globally (`npm i -g docker-compose-sorter`), then configure `dprint-plugin-exec` in `dprint.json`:

```json
{
  "exec": {
    "commands": [
      {
        "command": "docker-compose-sorter --stdin-filepath {{file_path}}",
        "exts": ["yml", "yaml"],
        "associations": [
          "**/compose.yaml",
          "**/compose.yml",
          "**/compose.*.yaml",
          "**/compose.*.yml",
          "**/docker-compose.yaml",
          "**/docker-compose.yml",
          "**/docker-compose.*.yaml",
          "**/docker-compose.*.yml"
        ]
      }
    ]
  },
  "plugins": ["https://plugins.dprint.dev/exec-0.5.1.json"]
}
```

> [!TIP]
> Always invoke a locally or globally installed `docker-compose-sorter` binary in `dprint` rather than `npx docker-compose-sorter`. `dprint` spawns the command per file, and invoking `npx` on every file adds significant startup overhead.

### GitHub Actions CI

Verify that Compose files remain formatted in pull requests:

```yaml
name: Compose Format Check

on:
  pull_request:

jobs:
  check-compose:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Check Docker Compose formatting
        run: npx docker-compose-sorter@1 --check compose.yaml
```

## Programmatic Node.js API

`docker-compose-sorter` supports both native ESM `import` and CommonJS `require`.

### ESM (`import`)

```js
import {
  ComposeSortError,
  DockerComposeSorter,
  loadProjectConfig,
  sortCompose
} from "docker-compose-sorter";

const loaded = loadProjectConfig("compose.yaml");
const yamlInput = `services:
  web:
    ports:
      - "80:80"
    image: nginx
`;

try {
  // Convenience helper
  const formatted = sortCompose(yamlInput, loaded?.config, loaded?.indent ?? 2);

  // Equivalent class method
  const formatted2 = DockerComposeSorter.sort(yamlInput, {
    removeVersionKey: true,
    addBlankLinesServices: true
  });

  console.log(formatted);
} catch (error) {
  if (error instanceof ComposeSortError) {
    console.error(`YAML error at ${error.line}:${error.column}: ${error.message}`);
  }
  throw error;
}
```

### CommonJS (`require`)

```js
const {
  ComposeSortError,
  DockerComposeSorter,
  loadProjectConfig,
  sortCompose
} = require("docker-compose-sorter");

const loaded = loadProjectConfig("compose.yaml");
const formatted = sortCompose(yamlInput, loaded?.config, loaded?.indent ?? 2);
```

> [!NOTE]
> In the programmatic `SorterConfig` TypeScript interface, the blank-line properties are named `addBlankLinesTopLevel` and `addBlankLinesServices` (while `.compose-sorter.json` uses `addBlankLinesBetweenTopLevelKeys` and `addBlankLinesBetweenServices` to match the VS Code settings). `loadProjectConfig()` automatically maps the JSON schema into `SorterConfig`.

## License

[MIT](LICENSE)
