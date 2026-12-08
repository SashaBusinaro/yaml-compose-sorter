export interface SorterConfig {
  topLevelKeyOrder: readonly string[];
  serviceKeyOrder: readonly string[];
  serviceKeyGroups?: readonly (readonly string[])[];
  useServiceKeyGroups: boolean;
  preserveBlankLinesWithinServiceKeyGroups: boolean;
  addDocumentSeparator: boolean;
  addBlankLinesTopLevel: boolean;
  addBlankLinesServices: boolean;
  removeVersionKey: boolean;
  transformKeyValueLists: boolean;
}
