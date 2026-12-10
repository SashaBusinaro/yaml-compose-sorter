<div align="center">

[![VS Code Marketplace](https://vsmarketplacebadges.dev/version-short/SashaBusinaro.yaml-compose-sorter.svg?style=flat-square)](https://marketplace.visualstudio.com/items?itemName=SashaBusinaro.yaml-compose-sorter)
[![VS Marketplace Installs](https://vsmarketplacebadges.dev/installs-short/SashaBusinaro.yaml-compose-sorter.svg?style=flat-square)](https://marketplace.visualstudio.com/items?itemName=SashaBusinaro.yaml-compose-sorter)
[![VS Marketplace Rating](https://vsmarketplacebadges.dev/rating-short/SashaBusinaro.yaml-compose-sorter.svg?style=flat-square)](https://marketplace.visualstudio.com/items?itemName=SashaBusinaro.yaml-compose-sorter)
[![CI](https://img.shields.io/github/actions/workflow/status/SashaBusinaro/docker-compose-sorter/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/SashaBusinaro/docker-compose-sorter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/SashaBusinaro/docker-compose-sorter?style=flat-square)](LICENSE)

</div>

# Docker Compose Sorter

A VS Code extension, standalone CLI, and Node.js library that sorts and formats Docker Compose YAML files while keeping comments, anchors, and document structure intact.

![Example](packages/vscode-extension/images/example.png)

## What it does

- Sorts top-level sections (`version`, `name`, `services`, `volumes`, `networks`, `configs`, `secrets`) and service keys (`container_name`, `image`, `ports`, `environment`, etc.) in a predictable order, with support for custom keys and grouped service keys.
- Formats through VS Code's built-in **Format Document** and **Format On Save**, or from the terminal, CI, `dprint`, and Node.js via [`docker-compose-sorter`](packages/docker-compose-sorter/README.md).
- Reads shared `.compose-sorter.json` (or `compose-sorter.json`) files so VS Code and CI use the same rules.
- Optionally inserts blank lines between top-level blocks, services, and service key groups; adds a leading `---` separator; removes the deprecated `version` key; and converts `KEY=VALUE` lists into YAML maps.

## Standalone CLI

Run the formatter from the command line, CI, or `dprint` without VS Code:

```bash
# Print formatted YAML to stdout
npx docker-compose-sorter compose.yaml

# Format files in-place
npx docker-compose-sorter --write compose.yaml

# Check formatting in CI (exits 1 if changes are needed)
npx docker-compose-sorter --check compose.yaml
```

See [packages/docker-compose-sorter/README.md](packages/docker-compose-sorter/README.md) for all CLI flags, exit codes, `dprint` (`dprint-plugin-exec`) setup, GitHub Actions usage, and the Node.js API.

## Project configuration (`.compose-sorter.json`)

Both the CLI and the VS Code extension look for `.compose-sorter.json` or `compose-sorter.json` by walking upward from the target file's directory. In VS Code, this search stops at the workspace folder root, and the extension provides built-in JSON Schema validation and autocomplete for both filenames.

```json
{
  "indent": 2,
  "removeVersionKey": true,
  "useServiceKeyGroups": true,
  "addBlankLinesBetweenTopLevelKeys": true,
  "addBlankLinesBetweenServices": true
}
```

### Precedence and error handling in VS Code

- When a valid project config is found, it overrides personal VS Code `yaml-compose-sorter.*` settings (merging with defaults) so editor formatting matches the CLI. If `indent` is omitted, VS Code uses the editor's `tabSize` (default `2`).
- When a project config exists on disk but is invalid (malformed JSON, unknown keys, or wrong types), formatting is aborted rather than falling back to defaults. Format-on-Save logs the error to the `Docker Compose Sorter` Output Channel without popups; the manual **Sort Docker Compose YAML** command also shows an error notification.
- When no project config is found (or for untitled and virtual workspace files), VS Code falls back to `yaml-compose-sorter.*` settings.

## VS Code usage

### Format on save

Add this to your VS Code `settings.json`:

```json
"[dockercompose]": {
  "editor.defaultFormatter": "SashaBusinaro.yaml-compose-sorter",
  "editor.formatOnSave": true
},
"[yaml]": {
  "editor.defaultFormatter": "SashaBusinaro.yaml-compose-sorter",
  "editor.formatOnSave": true
}
```

### Manual sorting

Right-click in the editor and select **Format Document**, or run **Sort Docker Compose** from the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`).

## Supported files

In VS Code, the formatter runs on any file with the `dockercompose` Language Mode, as well as files in `yaml`, `jinja`, `jinja-yaml`, or `plaintext` mode matching:

- `docker-compose.yaml` / `.yml` and `compose.yaml` / `.yml` (including `.j2` variants)
- `docker-compose.*.yaml` / `.yml` and `compose.*.yaml` / `.yml` (for example `docker-compose.prod.yaml` or `compose.dev.yml`, including `.j2` variants)
- Files starting with `docker-compose` or `compose` and ending in `.j2`, `.jinja`, or `.jinja2`

> [!NOTE]
> In Jinja2 templates (`.j2`, `.jinja`, `.jinja2`), quote variable expressions (for example `image: "{{ web_image }}"`) so the file remains valid YAML for the parser.

## Settings

Configure these options in VS Code settings, or in `.compose-sorter.json` without the `yaml-compose-sorter.` prefix. See `example-settings.json` for a sample setup.

| Setting                                                        | Default                          | Description                                                               |
| -------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------- |
| `yaml-compose-sorter.topLevelKeyOrder`                         | `[version, name, services...]`   | Order of root keys.                                                       |
| `yaml-compose-sorter.serviceKeyOrder`                          | `[container_name, image, ...]`   | Order of keys inside a service definition.                                |
| `yaml-compose-sorter.serviceKeyGroups`                         | `[[container_name], [image...]]` | Ordered groups of service keys used when `useServiceKeyGroups` is `true`. |
| `yaml-compose-sorter.useServiceKeyGroups`                      | `false`                          | Sort service keys by `serviceKeyGroups` instead of `serviceKeyOrder`.     |
| `yaml-compose-sorter.preserveBlankLinesWithinServiceKeyGroups` | `true`                           | Keep existing blank lines inside groups and between unknown service keys. |
| `yaml-compose-sorter.addBlankLinesBetweenTopLevelKeys`         | `true`                           | Add a blank line between top-level blocks.                                |
| `yaml-compose-sorter.addBlankLinesBetweenServices`             | `true`                           | Add a blank line between services.                                        |
| `yaml-compose-sorter.addDocumentSeparator`                     | `false`                          | Ensure the file starts with `---`.                                        |
| `yaml-compose-sorter.removeVersionKey`                         | `false`                          | Remove the deprecated `version` key.                                      |
| `yaml-compose-sorter.transformKeyValueLists`                   | `false`                          | Convert `KEY=VALUE` lists into YAML maps.                                 |

### Grouped service keys

Grouped sorting is off by default. Set `useServiceKeyGroups` to `true` to organize service keys into ordered groups separated by blank lines. The default groups match `serviceKeyOrder`.

Keys inside each group follow their listed order, and unlisted keys are sorted alphabetically after the groups. Existing blank lines within a group or between unknown keys are kept unless `preserveBlankLinesWithinServiceKeyGroups` is set to `false`.

```json
"yaml-compose-sorter.serviceKeyGroups": [
  ["container_name"],
  ["image", "build"],
  ["restart", "depends_on"],
  ["ports", "expose"],
  ["volumes"],
  ["environment", "env_file"],
  ["networks"],
  ["labels", "healthcheck"]
],
"yaml-compose-sorter.useServiceKeyGroups": true,
"yaml-compose-sorter.preserveBlankLinesWithinServiceKeyGroups": true
```

### Key=Value list conversion

When `transformKeyValueLists` is enabled, `KEY=VALUE` sequences are converted into YAML maps. This applies to service `environment`, `labels`, and `extra_hosts`; build `args`, `labels`, and `extra_hosts`; deploy `labels`; and lifecycle-hook `environment`. Aliases and merged fragments used in those fields are also handled, while unrelated fields and unused extensions are left alone.

Collection anchors, comments, blank lines, whitespace in key names, and Compose `!override` / `!reset` tags are preserved. Lists containing anchored or explicitly tagged scalar items, duplicate keys, or entries without `=` are skipped.

**Before:**

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.web.rule=Host(`example.org`)"
```

**After:**

```yaml
labels:
  traefik.enable: "true"
  traefik.http.routers.web.rule: "Host(`example.org`)"
```

## Behavior

- **Line endings**: Original LF or CRLF line endings are preserved.
- **Multi-document files**: Files containing multiple YAML documents separated by `---` are sorted document by document.
- **Comments**: File headers stay at the top, and key comments move with their keys. Comments attached to a removed `version` key are kept at the start of the document.
- **Extension fields (`x-*`) and anchors**: Top-level `x-*` fields keep their original relative order and stay ahead of Compose sections, even when listed in a custom key order. Blocks containing anchors or aliases keep their relative order so forward references and shadowed anchor bindings remain valid.
- **Version removal**: If `version` defines an anchor referenced elsewhere in the file, it is not removed.
- **Indentation**: In VS Code, indentation uses `indent` from the project config when set, or falls back to `editor.tabSize` (using 2 spaces if tabs are configured).
- **Blank lines**: Consecutive blank lines are collapsed to a single blank line.

## Requirements

- VS Code extension: Visual Studio Code `1.101.0` or higher.
- Standalone CLI / library: Node.js `20.0.0` or higher.

## Release notes

See [CHANGELOG.md](CHANGELOG.md).
