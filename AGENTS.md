# AGENTS.md — Development Guidelines for AI Agents

Guidelines and architectural invariants for autonomous AI coding agents working on **Docker Compose Sorter**.

---

## 1. Project Overview & Identity

- **Extension Display Name**: `Docker Compose Sorter` (formerly `YAML Compose Sorter`)
- **Marketplace Package Name**: `yaml-compose-sorter` (`packages/vscode-extension/package.json`)
- **npm Package / CLI Name**: `docker-compose-sorter` (`packages/docker-compose-sorter/package.json`)
- **Publisher**: `SashaBusinaro`
- **Marketplace Identifier**: `SashaBusinaro.yaml-compose-sorter`
- **Core Purpose**: Standalone CLI, Node.js library, and VS Code extension that formats, sorts, and organizes Docker Compose files while preserving all comments (inline, block, header) and document structure.

---

## 2. Architecture & Directory Structure

This repository is an npm workspaces monorepo partitioned into two packages:

```text
packages/
├── docker-compose-sorter/         # PURE AST ENGINE, CONFIG LOADER & CLI (Zero VS Code dependencies)
│   ├── schema.json                # Single source of truth JSON Schema for .compose-sorter.json
│   ├── src/
│   │   ├── core/                  # Pure AST sorting engine using 'yaml'
│   │   │   ├── constants.ts       # Default key ordering, service groups, and recognized keys
│   │   │   ├── types.ts           # Type definitions and sorter configuration interfaces
│   │   │   ├── sorter.ts          # Core sorting engine (DockerComposeSorter, sortCompose, ComposeSortError)
│   │   │   └── index.ts           # Explicit named exports (no `export *`)
│   │   ├── config/                # Project config discovery, JSON validation, and SorterConfig mapping
│   │   │   ├── types.ts           # ProjectConfig, LoadedProjectConfig, ConfigError
│   │   │   ├── loader.ts          # Upward search, hardened validation, defaults merge
│   │   │   └── index.ts           # Explicit named exports
│   │   ├── cli/                   # Standalone CLI binary (`docker-compose-sorter`)
│   │   │   ├── args.ts            # node:util parseArgs + strict validation
│   │   │   ├── runner.ts          # Testable CLI runner (stdin/stdout, --write, --check, exit codes)
│   │   │   └── index.ts           # #!/usr/bin/env node entry point
│   │   └── index.ts               # Public API explicit named exports (CJS + Node ESM compatible)
│   └── test/
│       ├── sorter.test.ts         # Core AST engine unit tests
│       ├── adversary.test.ts      # Stress, boundary, and adversarial tests
│       ├── config.test.ts         # Project config discovery, validation, and security tests
│       ├── cli.test.ts            # CLI stdout, --write, --check, stdin, and exit code tests
│       └── helpers.ts             # Test utility helpers
│
└── vscode-extension/              # VS CODE INTEGRATION LAYER (bundled with esbuild)
    ├── esbuild.mjs                # Bundles src/extension.ts -> dist/extension.js & copies dist/schema.json
    ├── .vscode-test.mjs           # @vscode/test-cli configuration
    ├── src/
    │   └── extension.ts           # Formatting provider, command registration, config resolution
    └── test/
        ├── activation.test.ts     # Extension activation tests
        ├── extension.test.ts      # VS Code API integration & project config precedence tests
        └── docker-compose.yaml    # Test fixture
```

### Layer Rules

- **`packages/docker-compose-sorter/` must NEVER import `'vscode'`**. It must remain a pure Node.js / TypeScript package depending solely on the `yaml` npm package. This enables fast unit/CLI testing outside of the VS Code Electron host and standalone npm distribution.
- **Explicit named exports only**: Never use `export *` in `packages/docker-compose-sorter/src/index.ts`, `src/core/index.ts`, or `src/config/index.ts` so Node's `cjs-module-lexer` statically discovers all named exports for ESM consumers.
- **`packages/vscode-extension/`** bundles `src/extension.ts` together with `docker-compose-sorter` and `yaml` into `dist/extension.js` via `esbuild` (`esbuild.mjs` also copies `packages/docker-compose-sorter/schema.json` into `dist/schema.json` as SSOT). Always package `.vsix` bundles with `vsce package --no-dependencies`.

---

## 3. Immutable Invariants — Do Not Violate

1. **Marketplace ID & Settings Keys are Immutable**:
   - Never change `"name": "yaml-compose-sorter"` in `packages/vscode-extension/package.json`.
   - Never rename existing `yaml-compose-sorter.*` configuration keys. Changing them breaks user settings across thousands of installs.
2. **Pure AST Manipulation Only**:
   - Never perform string-based or regex replacements to sort YAML keys or manipulate comments.
   - All sorting, spacing, and transformations must operate on the Abstract Syntax Tree / Concrete Syntax Tree (`yaml` Document, Node, Pair, YAMLMap, YAMLSeq).
3. **Comment Preservation**:
   - Comments must survive sorting without displacement or loss.
   - Header comments stay at the top of the file/block.
   - Key-associated comments move with their respective keys.
   - Trailing comments at section boundaries must not accumulate empty blank lines on repeated runs (idempotency).
4. **Extension Fields (`x-*`) and Anchor Ordering**:
   - Top-level `x-*` blocks must remain **before** the services or keys that reference their YAML anchors (`*anchor`), maintaining their original relative order (issue #6).
5. **Round-Trip & Idempotency Fidelity**:
   - Line endings (LF vs CRLF) and leading UTF-8 BOM must be detected and preserved.
   - Multi-document YAML files separated by `---` must be preserved and sorted per document.
   - YAML merge keys (`<<: *anchor`) must round-trip cleanly.
   - Running the sorter multiple times on already sorted YAML must produce zero changes (`formatted === input`).
6. **Project Config Safety**:
   - Project config files (`.compose-sorter.json` / `compose-sorter.json`) must remain pure JSON (never execute JS) to stay compatible with VS Code `untrustedWorkspaces` and `virtualWorkspaces`.
   - When a project config file exists on disk but is invalid, the VS Code extension must abort formatting rather than silently falling back to defaults.
7. **Regression Testing**:
   - Every bug fix must include a regression test in `packages/docker-compose-sorter/test/` or `packages/vscode-extension/test/`.

---

## 4. Commands & Verification

| Task                  | Command                                                                                 | Description                                                                          |
| :-------------------- | :-------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- |
| **Compile**           | `npm run compile`                                                                       | Builds `packages/docker-compose-sorter` (`tsc -b`) and bundles extension (`esbuild`) |
| **Typecheck**         | `npm run typecheck`                                                                     | Strict TypeScript project-reference and test type checking across both packages      |
| **Lint**              | `npm run lint`                                                                          | ESLint check across `packages/`                                                      |
| **Format Check**      | `npm run format:check`                                                                  | Prettier code style check                                                            |
| **Format Fix**        | `npm run format`                                                                        | Prettier automatic formatting                                                        |
| **Unit & CLI Tests**  | `npm run test:unit`                                                                     | Fast pure-Node Mocha test suite for `packages/docker-compose-sorter`                 |
| **Integration Tests** | `npm run test:integration`                                                              | VS Code extension test runner via `@vscode/test-cli`                                 |
| **All Tests**         | `npm test`                                                                              | Runs `test:unit` followed by `test:integration`                                      |
| **Coverage**          | `npm run test:coverage`                                                                 | Runs `c8` coverage for `docker-compose-sorter` and VS Code extension coverage        |
| **Package VSIX**      | `npm --prefix packages/vscode-extension exec -- @vscode/vsce package --no-dependencies` | Package local `.vsix` bundle inside `packages/vscode-extension/`                     |

---

## 5. Git & Release Workflow

- **Conventional Commits**: All commit messages and PR titles must adhere to the Conventional Commits specification:
  - `feat: ...` (triggers MINOR version bump)
  - `fix: ...` (triggers PATCH version bump)
  - `perf: ...` (triggers PATCH version bump)
  - `refactor: ...` (code change with no behavior change)
  - `docs: ...`, `chore: ...`, `test: ...`, `ci: ...`
- **Release Please**: Releases, version bumps, and `CHANGELOG.md` updates are automated via Google's Release Please (configured on root `"."` with `extra-files` syncing `packages/docker-compose-sorter/package.json`, `packages/vscode-extension/package.json`, and `package-lock.json`).
  - Release Please creates release PRs targeting `main`.
  - When the release PR is merged, GitHub Actions publishes `docker-compose-sorter` to npm, packages `DockerComposeSorter.vsix` with `--no-dependencies`, attaches it to the GitHub Release, and publishes to the VS Code Marketplace and Open VSX.
- **Pre-commit Hooks**:
  - Husky runs `lint-staged` (ESLint fix + Prettier write) and `npm run test:unit` before each commit.
  - Husky runs `commitlint` on the commit message.
