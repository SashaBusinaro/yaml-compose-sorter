export {
  DEFAULT_CONFIG,
  DEFAULT_SERVICE_KEY_GROUPS,
  DEFAULT_SERVICE_KEY_ORDER,
  DEFAULT_TOP_LEVEL_KEY_ORDER,
  ComposeSortError,
  DockerComposeSorter,
  resolveSorterConfig,
  sortCompose
} from "./core/index";
export type { ComposeSortErrorOptions, SorterConfig } from "./core/index";

export {
  CONFIG_FILENAMES,
  MAX_CONFIG_SIZE_BYTES,
  ConfigError,
  findProjectConfig,
  loadProjectConfig,
  parseProjectConfig,
  projectConfigToSorterConfig
} from "./config/index";
export type {
  ConfigErrorOptions,
  LoadedProjectConfig,
  LoadProjectConfigOptions,
  ProjectConfig
} from "./config/index";
