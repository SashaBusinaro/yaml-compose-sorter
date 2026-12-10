export {
  DEFAULT_CONFIG,
  DEFAULT_SERVICE_KEY_GROUPS,
  DEFAULT_SERVICE_KEY_ORDER,
  DEFAULT_TOP_LEVEL_KEY_ORDER
} from "./constants";
export { ComposeSortError, DockerComposeSorter, resolveSorterConfig, sortCompose } from "./sorter";
export type { ComposeSortErrorOptions } from "./sorter";
export type { SorterConfig } from "./types";
