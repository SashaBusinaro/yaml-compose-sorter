import type { SorterConfig } from "../core/types";

export interface ProjectConfig {
  $schema?: string;
  indent?: number;
  topLevelKeyOrder?: string[];
  serviceKeyOrder?: string[];
  serviceKeyGroups?: string[][];
  useServiceKeyGroups?: boolean;
  preserveBlankLinesWithinServiceKeyGroups?: boolean;
  addDocumentSeparator?: boolean;
  addBlankLinesBetweenTopLevelKeys?: boolean;
  addBlankLinesBetweenServices?: boolean;
  removeVersionKey?: boolean;
  transformKeyValueLists?: boolean;
}

export interface LoadedProjectConfig {
  filePath: string;
  config: SorterConfig;
  indent?: number;
}

export interface LoadProjectConfigOptions {
  stopDir?: string;
  explicitConfigPath?: string;
  cwd?: string;
}

export interface ConfigErrorOptions {
  filePath?: string;
  cause?: unknown;
}

export class ConfigError extends Error {
  public readonly filePath?: string;
  public readonly cause?: unknown;

  constructor(message: string, options: ConfigErrorOptions = {}) {
    super(message);
    this.name = "ConfigError";
    this.filePath = options.filePath;
    this.cause = options.cause;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
