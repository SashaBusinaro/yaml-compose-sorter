import * as fs from "node:fs";
import * as path from "node:path";
import { resolveSorterConfig } from "../core/sorter";
import type { SorterConfig } from "../core/types";
import {
  ConfigError,
  type LoadedProjectConfig,
  type LoadProjectConfigOptions,
  type ProjectConfig
} from "./types";

export const CONFIG_FILENAMES = Object.freeze([
  ".compose-sorter.json",
  "compose-sorter.json"
] as const);

export const MAX_CONFIG_SIZE_BYTES = 1_048_576;

const ALLOWED_CONFIG_KEYS: ReadonlySet<string> = new Set<string>([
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
]);

const STRING_ARRAY_KEYS = ["topLevelKeyOrder", "serviceKeyOrder"] as const;

const BOOLEAN_KEYS = [
  "useServiceKeyGroups",
  "preserveBlankLinesWithinServiceKeyGroups",
  "addDocumentSeparator",
  "addBlankLinesBetweenTopLevelKeys",
  "addBlankLinesBetweenServices",
  "removeVersionKey",
  "transformKeyValueLists"
] as const;

export function projectConfigToSorterConfig(projectConfig: ProjectConfig): SorterConfig {
  return resolveSorterConfig({
    topLevelKeyOrder: projectConfig.topLevelKeyOrder,
    serviceKeyOrder: projectConfig.serviceKeyOrder,
    serviceKeyGroups: projectConfig.serviceKeyGroups,
    useServiceKeyGroups: projectConfig.useServiceKeyGroups,
    preserveBlankLinesWithinServiceKeyGroups:
      projectConfig.preserveBlankLinesWithinServiceKeyGroups,
    addDocumentSeparator: projectConfig.addDocumentSeparator,
    addBlankLinesTopLevel: projectConfig.addBlankLinesBetweenTopLevelKeys,
    addBlankLinesServices: projectConfig.addBlankLinesBetweenServices,
    removeVersionKey: projectConfig.removeVersionKey,
    transformKeyValueLists: projectConfig.transformKeyValueLists
  });
}

export function findProjectConfig(
  targetPath: string,
  options?: { stopDir?: string; cwd?: string }
): string | null {
  const cwd = options?.cwd ? path.resolve(options.cwd) : process.cwd();
  const resolvedTarget = path.resolve(cwd, targetPath);
  const resolvedStopDir = options?.stopDir ? path.resolve(cwd, options.stopDir) : undefined;

  let currentDir = path.dirname(resolvedTarget);

  while (true) {
    for (const filename of CONFIG_FILENAMES) {
      const candidate = path.join(currentDir, filename);
      try {
        const stats = fs.statSync(candidate);
        if (stats.isFile()) {
          return candidate;
        }
      } catch {
        // Ignore missing/inaccessible entries while walking upward
      }
    }

    if (resolvedStopDir !== undefined && currentDir === resolvedStopDir) {
      break;
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      break;
    }

    currentDir = parentDir;
  }

  return null;
}

export function parseProjectConfig(
  rawJson: string,
  filePath: string
): { config: SorterConfig; indent?: number } {
  const normalized = rawJson.startsWith("\uFEFF") ? rawJson.slice(1) : rawJson;

  let parsed: unknown;
  try {
    parsed = JSON.parse(normalized);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Invalid JSON in config file "${filePath}": ${msg}`, {
      filePath,
      cause: error
    });
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new ConfigError(`Config file "${filePath}" must contain a JSON object`, { filePath });
  }

  const record = parsed as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (!Object.hasOwn(record, key)) {
      continue;
    }
    if (!ALLOWED_CONFIG_KEYS.has(key)) {
      throw new ConfigError(`Unknown configuration key "${key}" in "${filePath}"`, { filePath });
    }
  }

  const projectConfig: ProjectConfig = {};

  if (Object.hasOwn(record, "$schema")) {
    const value = record["$schema"];
    if (typeof value !== "string") {
      throw new ConfigError(`Configuration key "$schema" in "${filePath}" must be a string`, {
        filePath
      });
    }
    projectConfig.$schema = value;
  }

  if (Object.hasOwn(record, "indent")) {
    const value = record["indent"];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 16) {
      throw new ConfigError(
        `Configuration key "indent" in "${filePath}" must be an integer between 1 and 16`,
        { filePath }
      );
    }
    projectConfig.indent = value;
  }

  for (const key of STRING_ARRAY_KEYS) {
    if (Object.hasOwn(record, key)) {
      const value = record[key];
      if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
        throw new ConfigError(
          `Configuration key "${key}" in "${filePath}" must be an array of strings`,
          { filePath }
        );
      }
      projectConfig[key] = value;
    }
  }

  if (Object.hasOwn(record, "serviceKeyGroups")) {
    const value = record["serviceKeyGroups"];
    if (
      !Array.isArray(value) ||
      !value.every(
        (group) => Array.isArray(group) && group.every((item) => typeof item === "string")
      )
    ) {
      throw new ConfigError(
        `Configuration key "serviceKeyGroups" in "${filePath}" must be an array of string arrays`,
        { filePath }
      );
    }
    projectConfig.serviceKeyGroups = value;
  }

  for (const key of BOOLEAN_KEYS) {
    if (Object.hasOwn(record, key)) {
      const value = record[key];
      if (typeof value !== "boolean") {
        throw new ConfigError(`Configuration key "${key}" in "${filePath}" must be a boolean`, {
          filePath
        });
      }
      projectConfig[key] = value;
    }
  }

  const config = projectConfigToSorterConfig(projectConfig);
  return projectConfig.indent !== undefined ? { config, indent: projectConfig.indent } : { config };
}

export function loadProjectConfig(
  targetPath: string,
  options: LoadProjectConfigOptions = {}
): LoadedProjectConfig | null {
  const cwd = options.cwd ? path.resolve(options.cwd) : process.cwd();

  let configPath: string | null;
  if (options.explicitConfigPath !== undefined) {
    configPath = path.resolve(cwd, options.explicitConfigPath);
  } else {
    configPath = findProjectConfig(targetPath, { stopDir: options.stopDir, cwd });
    if (configPath === null) {
      return null;
    }
  }

  let stats: fs.Stats;
  try {
    stats = fs.statSync(configPath);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to access config file "${configPath}": ${msg}`, {
      filePath: configPath,
      cause: error
    });
  }

  if (!stats.isFile()) {
    throw new ConfigError(`Config path "${configPath}" is not a file`, {
      filePath: configPath
    });
  }

  if (stats.size > MAX_CONFIG_SIZE_BYTES) {
    throw new ConfigError(
      `Config file "${configPath}" exceeds maximum size of ${MAX_CONFIG_SIZE_BYTES} bytes`,
      { filePath: configPath }
    );
  }

  let rawJson: string;
  try {
    rawJson = fs.readFileSync(configPath, "utf8");
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`Failed to read config file "${configPath}": ${msg}`, {
      filePath: configPath,
      cause: error
    });
  }

  const parsed = parseProjectConfig(rawJson, configPath);
  return parsed.indent !== undefined
    ? { filePath: configPath, config: parsed.config, indent: parsed.indent }
    : { filePath: configPath, config: parsed.config };
}
