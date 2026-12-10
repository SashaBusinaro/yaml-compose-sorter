# Change Log

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.1](https://github.com/SashaBusinaro/docker-compose-sorter/compare/v1.2.0...v1.2.1) (2026-12-10)


### Bug Fixes

* make Marketplace extension icon background transparent ([#78](https://github.com/SashaBusinaro/docker-compose-sorter/issues/78)) ([ad32e5f](https://github.com/SashaBusinaro/docker-compose-sorter/commit/ad32e5fadcf96c6b3581b6f27dc028cb343dc47b))

## [1.2.0](https://github.com/SashaBusinaro/docker-compose-sorter/compare/v1.1.2...v1.2.0) (2026-12-10)


### Features

* add standalone docker-compose-sorter CLI, shared config, and monorepo ([#75](https://github.com/SashaBusinaro/docker-compose-sorter/issues/75)) ([d9fdb99](https://github.com/SashaBusinaro/docker-compose-sorter/commit/d9fdb994b020c614ba6da16171ce6f0cc86e157f))

## [1.1.2](https://github.com/SashaBusinaro/yaml-compose-sorter/compare/v1.1.1...v1.1.2) (2026-10-03)


### Bug Fixes

* activate compose formatting for plaintext templates ([ff2233b](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/ff2233b8c8d6d4d900e2cee13b1928a234a2d659))
* preserve anchor bindings when sorting compose keys ([595129d](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/595129d98de0b302723ac706f14c5faba4d4ce26))
* preserve compose semantics, comments and template activation ([59e0ec5](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/59e0ec5d10541c2ce8699e806bb3ffe8f77d943a))
* preserve compose semantics, comments and template activation ([#63](https://github.com/SashaBusinaro/yaml-compose-sorter/issues/63)) ([59e0ec5](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/59e0ec5d10541c2ce8699e806bb3ffe8f77d943a))
* preserve compose tags and scope list conversion ([6d1a212](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/6d1a2123840baf35c83b08be9fafe3cd00b0e108))
* preserve header boundaries and literal compose keys ([7a21f87](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/7a21f8709fe5ca0d25a0cee253f079cb0fb5792d))
* retain document headers and removed version comments ([9b6ec04](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/9b6ec046cf43af8647debd2d8b30a50734592249))

## [1.1.1](https://github.com/SashaBusinaro/yaml-compose-sorter/compare/v1.1.0...v1.1.1) (2026-09-15)


### Bug Fixes

* **core:** preserve anchor order before merge keys and guard list conversions ([889bdb1](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/889bdb1021af8e09bd66ad3dc593971dd3e2ff7d))


### Code Refactoring

* **core:** decouple AST sorter engine from VS Code API and refine algorithms ([aa518f8](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/aa518f8a4e684930990c3cd4a6f6e7e64dea03b8))
* **test:** migrate assertions to node:assert/strict and remove chai ([e83821a](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/e83821a4d8baf0a159ab069fb29c8083872b7c4b))

## [1.1.0](https://github.com/SashaBusinaro/yaml-compose-sorter/compare/v1.0.2...v1.1.0) (2026-09-14)


### Features

* support grouped service sorting, Jinja2 templates, and fix boundary spacing ([#54](https://github.com/SashaBusinaro/yaml-compose-sorter/issues/54), [#34](https://github.com/SashaBusinaro/yaml-compose-sorter/issues/34), [#45](https://github.com/SashaBusinaro/yaml-compose-sorter/issues/45)) ([b0a4100](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/b0a41000a45d43c60fe083656aee60d323862aee))

## [1.0.2](https://github.com/SashaBusinaro/yaml-compose-sorter/compare/v1.0.1...v1.0.2) (2026-06-14)


### Bug Fixes

* stop blank lines stacking between trailing comments and sections ([#23](https://github.com/SashaBusinaro/yaml-compose-sorter/issues/23)) ([0d0994d](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/0d0994d508716ab4debaaee182c48cfe5e215115)), closes [#21](https://github.com/SashaBusinaro/yaml-compose-sorter/issues/21)

## [1.0.1](https://github.com/SashaBusinaro/yaml-compose-sorter/compare/v1.0.0...v1.0.1) (2026-06-10)


### Bug Fixes

* align settings UI title with Docker Compose Sorter display name ([d99d8df](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/d99d8df7058d00f1174b1fcdfa2a800dde99db48))
* preserve CRLF, multi-doc files and x-* anchor ordering ([23df403](https://github.com/SashaBusinaro/yaml-compose-sorter/commit/23df403a465292009f24213d434d659acf7a2345)), closes [#6](https://github.com/SashaBusinaro/yaml-compose-sorter/issues/6)

## [1.0.0] - 2026-01-15

### ⚠️ Breaking Changes

- **Removed `sortOnSave` Setting**: The custom `yaml-compose-sorter.sortOnSave` setting has been removed.
  - **Action Required**: You must now enable the native VS Code "Format On Save" setting.
  - Add `"[dockercompose]": { "editor.formatOnSave": true }` to your `settings.json`.

### Added

- **AST-based Comment Preservation**: Fully redesigned the formatting engine to use an Abstract Syntax Tree (AST). All comments (header, inline, block) are now perfectly preserved and moved with their corresponding keys.
- **Native VS Code Formatting**: The extension now integrates directly with the VS Code formatting API.
  - Supports "Format Document" command.
  - Supports standard "Format On Save" (`editor.formatOnSave`).
- **Smarter File Detection**: Automatically activates for files with the `dockercompose` language ID, in addition to standard file patterns.

### Changed

- **Renamed Extension**: Display name updated to **Docker Compose Sorter**.
- **Formatted Output**: Improved spacing logic to add visual separation sections and services more reliably.

## [0.3.0] - 2025-08-15

### Added

- **Blank lines between services**: New optional feature to add blank lines between individual services in the services section
  - Does not add blank line before the first service

### Configuration Options

- `yaml-compose-sorter.addBlankLinesBetweenServices`: Add blank lines between services (default: true)

## [0.2.1] - 2025-07-28

### Fixed

- **Key=Value List Transformation**: Fixes a formatting issue in the command section
when the yaml-compose-sorter.transformKeyValueLists flag is set to true.

## [0.2.0] - 2025-06-21

### Added

- **Key=Value List Transformation**: New optional feature to transform arrays of key=value strings into standard YAML key-value maps
  - Applies to any part of the document (labels, environment variables, etc.)
  - Configurable via `yaml-compose-sorter.transformKeyValueLists` setting (disabled by default)
  - Recursively processes nested objects
  - Only transforms arrays where ALL items are valid key=value pairs
  - Preserves arrays that contain non-key=value items (ports, volumes, commands, etc.)

### Enhanced

- **Comprehensive test coverage**: Added extensive tests for the new transformation feature
- **Type safety**: Improved TypeScript type handling in test suite

### Configuration Options

- `yaml-compose-sorter.transformKeyValueLists`: Transform key=value arrays into objects (default: false)

### Examples

```yaml
# Before transformation
labels:
  - traefik.enable=true
  - traefik.http.routers.web.rule=Host(`example.org`)

# After transformation  
labels:
  traefik.enable: "true"
  traefik.http.routers.web.rule: "Host(`example.org`)"
```

## [0.1.4] - 2025-06-17

### Docs

- **Preview GIF**: Added a GIF showcasing the extension's functionality

## [0.1.3] - 2025-06-16

### Fixed

- **Runtime dependencies**: Ensure js-yaml dependency is properly included in VSIX package for extension functionality
- **Package structure**: Optimized dependency separation between runtime and development dependencies

## [0.1.2] - 2025-06-16

### Changed

- **Package preparation**: Final cleanup and optimization for VS Code Marketplace publication
- **Icon optimization**: Added proper extension icon for marketplace visibility
- **Metadata enhancement**: Improved package.json with gallery banner and keywords

## [0.1.1] - 2025-06-15

### Fixed

- **Test infrastructure**: Added comprehensive test suite with proper VS Code extension testing framework
- **Extension compliance**: Improved code structure and exported functions for better testability
- **Build configuration**: Enhanced debug and test configurations for development
- **Documentation**: Updated README with improved installation and configuration instructions
- **Packaging**: Ensured proper license compliance and VSIX package structure

### Technical Improvements

- Added `.vscode/launch.json` for extension debugging
- Implemented proper test runner with `.vscode-test.mjs`
- Enhanced test coverage with `extension.test.ts`
- Updated `.gitignore` to exclude platform-specific files
- Improved code exports for testing compatibility

## [0.1.0] - 2025-06-15

### Added

- **Extended file support**: Added support for `compose.yml` and `compose.yaml` files
- **Document separator**: Optionally adds `---` at the beginning of YAML files (configurable, disabled by default)
- **Blank lines between top-level keys**: Improves readability by adding blank lines between sections (configurable, enabled by default)
- **Version key removal**: Optional setting to automatically remove the deprecated `version` key from Docker Compose files (disabled by default)

### Enhanced

- **Improved file detection**: Now supports additional Docker Compose file naming patterns:
  - `compose.yaml` and `compose.yml`
  - `docker-compose.*.yaml` and `docker-compose.*.yml`
  - `compose.*.yaml` and `compose.*.yml`
- **Better YAML formatting**: Enhanced output formatting with proper spacing and structure

### Configuration Options

- `yaml-compose-sorter.addDocumentSeparator`: Add `---` document separator (default: false)
- `yaml-compose-sorter.addBlankLinesBetweenTopLevelKeys`: Add blank lines between top-level keys (default: true)
- `yaml-compose-sorter.removeVersionKey`: Remove the `version` key (default: false)

## [0.0.1] - 2025-06-15

### Added

- **Initial release of YAML Compose Sorter**
