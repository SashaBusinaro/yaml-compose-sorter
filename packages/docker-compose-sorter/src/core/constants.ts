import { SorterConfig } from "./types";

export const DEFAULT_TOP_LEVEL_KEY_ORDER: readonly string[] = Object.freeze([
  "version",
  "name",
  "services",
  "volumes",
  "networks",
  "configs",
  "secrets"
]);

export const DEFAULT_SERVICE_KEY_ORDER: readonly string[] = Object.freeze([
  "container_name",
  "image",
  "build",
  "restart",
  "depends_on",
  "ports",
  "expose",
  "volumes",
  "environment",
  "env_file",
  "networks",
  "labels",
  "healthcheck"
]);

export const DEFAULT_SERVICE_KEY_GROUPS: readonly (readonly string[])[] = Object.freeze([
  Object.freeze(["container_name"]),
  Object.freeze(["image", "build"]),
  Object.freeze(["restart", "depends_on"]),
  Object.freeze(["ports", "expose"]),
  Object.freeze(["volumes"]),
  Object.freeze(["environment", "env_file"]),
  Object.freeze(["networks"]),
  Object.freeze(["labels", "healthcheck"])
]);

export const DEFAULT_CONFIG: Readonly<SorterConfig> = Object.freeze({
  topLevelKeyOrder: DEFAULT_TOP_LEVEL_KEY_ORDER,
  serviceKeyOrder: DEFAULT_SERVICE_KEY_ORDER,
  serviceKeyGroups: DEFAULT_SERVICE_KEY_GROUPS,
  useServiceKeyGroups: false,
  preserveBlankLinesWithinServiceKeyGroups: true,
  addDocumentSeparator: false,
  addBlankLinesTopLevel: true,
  addBlankLinesServices: true,
  removeVersionKey: false,
  transformKeyValueLists: false
});
