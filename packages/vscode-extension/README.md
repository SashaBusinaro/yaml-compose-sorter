<div align="center">

[![VS Code Marketplace](https://vsmarketplacebadges.dev/version-short/SashaBusinaro.yaml-compose-sorter.svg?style=flat-square)](https://marketplace.visualstudio.com/items?itemName=SashaBusinaro.yaml-compose-sorter)
[![VS Marketplace Installs](https://vsmarketplacebadges.dev/installs-short/SashaBusinaro.yaml-compose-sorter.svg?style=flat-square)](https://marketplace.visualstudio.com/items?itemName=SashaBusinaro.yaml-compose-sorter)
[![VS Marketplace Rating](https://vsmarketplacebadges.dev/rating-short/SashaBusinaro.yaml-compose-sorter.svg?style=flat-square)](https://marketplace.visualstudio.com/items?itemName=SashaBusinaro.yaml-compose-sorter)
[![CI](https://img.shields.io/github/actions/workflow/status/SashaBusinaro/docker-compose-sorter/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/SashaBusinaro/docker-compose-sorter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/SashaBusinaro/docker-compose-sorter?style=flat-square)](LICENSE)

</div>

# Docker Compose Sorter

A VS Code extension that sorts and formats Docker Compose YAML files while keeping comments, anchors, and document structure intact.

> Also available as a standalone CLI and Node.js library on npm: [`docker-compose-sorter`](https://github.com/SashaBusinaro/docker-compose-sorter/blob/main/packages/docker-compose-sorter/README.md).

![Example](images/example.png)

## What it does

- Sorts top-level sections (`version`, `name`, `services`, `volumes`, `networks`, `configs`, `secrets`) and service keys (`container_name`, `image`, `ports`, `environment`, etc.) in a consistent order, with support for custom keys and grouped service keys.
- Integrates with VS Code's **Format Document** and **Format On Save**.
- Automatically reads `.compose-sorter.json` / `compose-sorter.json` with built-in JSON Schema validation and autocomplete, matching the standalone CLI in CI.
- Optionally adds blank lines between top-level blocks, services, and service key groups; inserts a leading `---` separator; removes the deprecated `version` key; and converts `KEY=VALUE` lists into YAML maps.

## Usage

### Format on save

Add this to your `settings.json`:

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

### Project configuration and CLI

To share the same rules across VS Code and CI, add a `.compose-sorter.json` (or `compose-sorter.json`) file to your repository:

```json
{
  "indent": 2,
  "removeVersionKey": true,
  "useServiceKeyGroups": true,
  "addBlankLinesBetweenTopLevelKeys": true,
  "addBlankLinesBetweenServices": true
}
```

- **Discovery and precedence**: The extension walks upward from the active file's directory and stops at the workspace folder root. When a valid project config is found, it overrides personal VS Code `yaml-compose-sorter.*` settings (merging with defaults) so editor output matches the [`docker-compose-sorter` CLI](https://github.com/SashaBusinaro/docker-compose-sorter/blob/main/packages/docker-compose-sorter/README.md). If `indent` is omitted, the editor's `tabSize` is used.
- **Invalid config**: If a project config exists on disk but has invalid JSON, unknown keys, or wrong types, formatting is aborted rather than falling back to defaults. Format-on-Save logs the error to the `Docker Compose Sorter` Output Channel without popups; the manual **Sort Docker Compose YAML** command also shows an error notification.
- **Fallback**: When no project config is found (or for untitled and virtual workspace files), the extension uses VS Code `yaml-compose-sorter.*` settings.

To run the same check in CI or `dprint`:

```bash
npx docker-compose-sorter --check compose.yaml
```

## Supported files

The formatter runs on any file with the `dockercompose` Language Mode, as well as files in `yaml`, `jinja`, `jinja-yaml`, or `plaintext` mode matching:

- `docker-compose.yaml` / `.yml` and `compose.yaml` / `.yml` (including `.j2` variants)
- `docker-compose.*.yaml` / `.yml` and `compose.*.yaml` / `.yml` (for example `docker-compose.prod.yaml` or `compose.dev.yml`, including `.j2` variants)
- Files starting with `docker-compose` or `compose` and ending in `.j2`, `.jinja`, or `.jinja2`

> [!NOTE]
> In Jinja2 templates (`.j2`, `.jinja`, `.jinja2`), quote variable expressions (for example `image: "{{ web_image }}"`) so the file remains valid YAML for the parser.

## Settings

Configure these options in VS Code settings, or in `.compose-sorter.json` without the `yaml-compose-sorter.` prefix.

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
- **Indentation**: Uses `indent` from the project config when set, or falls back to `editor.tabSize` (using 2 spaces when tabs are configured, since YAML forbids tab indentation).
- **Blank lines**: Consecutive blank lines are collapsed to a single blank line.

## Requirements

- Visual Studio Code `1.101.0` or higher.

## Release notes

See [CHANGELOG.md](https://github.com/SashaBusinaro/docker-compose-sorter/blob/main/CHANGELOG.md).
