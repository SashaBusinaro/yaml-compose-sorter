import {
  isAlias,
  isMap,
  isNode,
  isPair,
  isScalar,
  isSeq,
  Pair,
  parseAllDocuments,
  Parser,
  Scalar,
  visit,
  YAMLMap,
  YAMLSeq,
  type Alias,
  type CST,
  type Document,
  type Node,
  type ToStringOptions
} from "yaml";
import { DEFAULT_CONFIG } from "./constants";
import { SorterConfig } from "./types";

const MERGE_KEY_GROUP_INDEX = -999;

type GroupPosition = { groupIndex: number; keyIndex: number };
type GroupKeyOrder = Map<string, GroupPosition>;
type InternalBlankLineState = {
  pairs: Set<Pair>;
  counts: Map<number, number>;
};

export interface ComposeSortErrorOptions {
  line?: number;
  column?: number;
  code?: string;
  cause?: unknown;
}

export class ComposeSortError extends Error {
  public readonly line?: number;
  public readonly column?: number;
  public readonly code?: string;
  public readonly cause?: unknown;

  constructor(message: string, options: ComposeSortErrorOptions = {}) {
    super(message);
    this.name = "ComposeSortError";
    this.line = options.line;
    this.column = options.column;
    this.code = options.code;
    this.cause = options.cause;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function resolveSorterConfig(partial?: Partial<SorterConfig>): SorterConfig {
  if (!partial) {
    return DEFAULT_CONFIG;
  }

  return {
    topLevelKeyOrder: partial.topLevelKeyOrder ?? DEFAULT_CONFIG.topLevelKeyOrder,
    serviceKeyOrder: partial.serviceKeyOrder ?? DEFAULT_CONFIG.serviceKeyOrder,
    serviceKeyGroups:
      partial.serviceKeyGroups !== undefined
        ? partial.serviceKeyGroups
        : DEFAULT_CONFIG.serviceKeyGroups,
    useServiceKeyGroups: partial.useServiceKeyGroups ?? DEFAULT_CONFIG.useServiceKeyGroups,
    preserveBlankLinesWithinServiceKeyGroups:
      partial.preserveBlankLinesWithinServiceKeyGroups ??
      DEFAULT_CONFIG.preserveBlankLinesWithinServiceKeyGroups,
    addDocumentSeparator: partial.addDocumentSeparator ?? DEFAULT_CONFIG.addDocumentSeparator,
    addBlankLinesTopLevel: partial.addBlankLinesTopLevel ?? DEFAULT_CONFIG.addBlankLinesTopLevel,
    addBlankLinesServices: partial.addBlankLinesServices ?? DEFAULT_CONFIG.addBlankLinesServices,
    removeVersionKey: partial.removeVersionKey ?? DEFAULT_CONFIG.removeVersionKey,
    transformKeyValueLists: partial.transformKeyValueLists ?? DEFAULT_CONFIG.transformKeyValueLists
  };
}

export function sortCompose(
  yamlText: string,
  config?: Partial<SorterConfig>,
  indent?: number
): string {
  return DockerComposeSorter.sort(yamlText, config, indent);
}

export class DockerComposeSorter {
  public static sort(
    yamlText: string,
    config: Partial<SorterConfig> = {},
    indent: number = 2
  ): string {
    if (!Number.isInteger(indent) || indent < 1 || indent > 16) {
      throw new RangeError("indent must be an integer between 1 and 16");
    }

    const resolvedConfig = resolveSorterConfig(config);
    const hasBom = yamlText.startsWith("\uFEFF");
    const withoutBom = hasBom ? yamlText.slice(1) : yamlText;
    const usesCrlf = withoutBom.includes("\r\n");
    const source = usesCrlf ? withoutBom.replace(/\r\n/g, "\n") : withoutBom;

    const docs = parseAllDocuments(source, {
      keepSourceTokens: false // Regenerate tokens for clean sorting
    });

    if (docs.length === 0) {
      return yamlText;
    }

    for (const doc of docs) {
      if (doc.errors.length > 0) {
        const parseError = doc.errors[0];
        const pos = parseError.linePos?.[0];
        throw new ComposeSortError(`Invalid YAML: ${parseError.message}`, {
          line: pos?.line,
          column: pos?.col,
          code: parseError.code,
          cause: parseError
        });
      }
    }

    // Single non-map document (scalar, list, empty): nothing to sort
    if (docs.length === 1 && (!docs[0].contents || !isMap(docs[0].contents))) {
      return yamlText;
    }

    this.preserveDocumentHeaders(source, docs);

    const output = docs
      .map((doc, index) => this.processDocument(doc, resolvedConfig, indent, index > 0))
      .join("");

    const formatted = usesCrlf ? output.replace(/\n/g, "\r\n") : output;
    return hasBom ? `\uFEFF${formatted}` : formatted;
  }

  private static isEmptyBareDocument(doc: Document): boolean {
    if (
      doc.comment ||
      doc.commentBefore ||
      doc.directives?.yaml?.explicit ||
      (doc.directives?.tags &&
        Object.keys(doc.directives.tags).some((handle) => handle !== "!" && handle !== "!!"))
    ) {
      return false;
    }
    if (doc.contents === null) {
      return true;
    }
    return (
      isScalar(doc.contents) &&
      doc.contents.value === null &&
      doc.contents.source === "" &&
      doc.contents.type === "PLAIN" &&
      !doc.contents.comment &&
      !doc.contents.commentBefore &&
      !doc.contents.anchor &&
      !doc.contents.tag
    );
  }

  private static processDocument(
    doc: Document,
    config: SorterConfig,
    indent: number,
    isSubsequentDocument: boolean = false
  ): string {
    if (config.addDocumentSeparator || isSubsequentDocument) {
      if (doc.directives) {
        doc.directives.docStart = true;
      }
    }

    if (this.isEmptyBareDocument(doc)) {
      const start = doc.directives?.docStart ? "---\n" : "";
      const end = doc.directives?.docEnd ? "...\n" : "";
      return `${start}${end}`;
    }

    const stringifyOptions: ToStringOptions = {
      lineWidth: 0,
      minContentWidth: 0,
      indent
    };

    if (!doc.contents || !isMap(doc.contents)) {
      return doc.toString(stringifyOptions);
    }

    const contents = doc.contents;

    // 1. Remove Version if requested
    if (config.removeVersionKey && contents.has("version")) {
      this.removeVersion(doc, contents);
    }

    // 2. Sort Top Level
    this.sortMap(contents, config.topLevelKeyOrder, true);

    // 3. Process Services
    const serviceKeyGroups = config.useServiceKeyGroups
      ? this.getServiceKeyGroups(config)
      : undefined;
    const groupKeyOrder = serviceKeyGroups ? this.createGroupKeyOrder(serviceKeyGroups) : undefined;
    const serviceInternalBlankLines = new Map<YAMLMap, InternalBlankLineState>();
    const services = contents.get("services");
    if (services && isMap(services)) {
      services.items.forEach((pair) => {
        if (isMap(pair.value)) {
          if (groupKeyOrder) {
            const serviceMap = pair.value;
            serviceInternalBlankLines.set(
              serviceMap,
              this.captureInternalBlankLines(serviceMap, groupKeyOrder)
            );
            this.sortMapByGroups(serviceMap, groupKeyOrder);
          } else {
            this.sortMap(pair.value, config.serviceKeyOrder);
          }
        }
      });
    }

    // 4. Transform Lists ["KEY=VAL"] -> { KEY: VAL }
    if (config.transformKeyValueLists) {
      this.transformListsToMaps(doc);
    }

    // 5. Apply Spacing
    this.applySpacing(contents, config, groupKeyOrder, serviceInternalBlankLines);

    // Normalize a leading comment on the first key of a bare document (no `---`)
    // to `doc.commentBefore` so Run 1 matches the header classification on Run 2.
    const firstKey = contents.items[0]?.key;
    if (
      !doc.commentBefore &&
      !contents.commentBefore &&
      !doc.directives?.docStart &&
      isNode(firstKey) &&
      firstKey.commentBefore
    ) {
      doc.commentBefore = firstKey.commentBefore;
      firstKey.commentBefore = undefined;
    }

    // 6. Serialize
    return doc.toString(stringifyOptions);
  }

  private static extractCommentBlocks(tokens: readonly CST.SourceToken[]): {
    blocks: string[][];
    trailingNewlines: number;
  } {
    const blocks: string[][] = [];
    let newlines = 0;

    for (const item of tokens) {
      if (item.type === "comment") {
        if (blocks.length === 0 || newlines > 1) {
          blocks.push([]);
        }
        blocks[blocks.length - 1].push(item.source.slice(1));
        newlines = 0;
      } else if (item.type === "newline") {
        newlines++;
      }
    }

    return { blocks, trailingNewlines: newlines };
  }

  private static preserveDocumentHeaders(source: string, docs: Document[]): void {
    const needsPreludeHeader = (doc: Document): boolean =>
      !doc.commentBefore &&
      isMap(doc.contents) &&
      !doc.contents.commentBefore &&
      isNode(doc.contents.items[0]?.key) &&
      Boolean(doc.contents.items[0].key.commentBefore);

    const needsPostSeparatorHeader = (doc: Document): boolean =>
      isMap(doc.contents) &&
      Boolean(doc.contents.commentBefore) &&
      isNode(doc.contents.items[0]?.key) &&
      !doc.contents.items[0].key.commentBefore;

    if (!docs.some((doc) => needsPreludeHeader(doc) || needsPostSeparatorHeader(doc))) {
      return;
    }

    // CST comments distinguish file/document headers from a first-key comment
    // that follows a blank line. The AST parser otherwise combines these blocks.
    let prelude: CST.SourceToken[] = [];
    let documentIndex = 0;
    for (const token of new Parser().parse(source)) {
      if (token.type === "document") {
        const doc = docs[documentIndex++];
        if (doc && isMap(doc.contents) && isNode(doc.contents.items[0]?.key)) {
          const firstKey = doc.contents.items[0].key;

          if (needsPreludeHeader(doc)) {
            const { blocks, trailingNewlines } = this.extractCommentBlocks(prelude);
            if (blocks.length === 1) {
              doc.commentBefore = blocks[0].join("\n");
              firstKey.commentBefore = undefined;
            } else if (blocks.length > 1) {
              if (trailingNewlines <= 1) {
                doc.commentBefore = blocks
                  .slice(0, -1)
                  .map((block) => block.join("\n"))
                  .join("\n\n");
                firstKey.commentBefore = blocks[blocks.length - 1].join("\n");
              } else {
                doc.commentBefore = blocks.map((block) => block.join("\n")).join("\n\n");
                firstKey.commentBefore = undefined;
              }
            }
          } else if (needsPostSeparatorHeader(doc)) {
            const docStartIndex = token.start.findIndex((item) => item.type === "doc-start");
            const afterDocStart =
              docStartIndex >= 0 ? token.start.slice(docStartIndex + 1) : token.start;
            const { blocks, trailingNewlines } = this.extractCommentBlocks(afterDocStart);
            if (blocks.length > 1 && trailingNewlines <= 1) {
              // Keep trailing newline so yaml preserves the blank line between the
              // post-separator header and the first key across subsequent runs.
              doc.contents.commentBefore = `${blocks
                .slice(0, -1)
                .map((block) => block.join("\n"))
                .join("\n\n")}\n`;
              firstKey.commentBefore = blocks[blocks.length - 1].join("\n");
            }
          }
        }
        prelude = [];
      } else if (token.type === "comment" || token.type === "newline" || token.type === "space") {
        prelude.push(token);
      } else {
        prelude = [];
      }
    }
  }

  private static joinComments(...comments: (string | null | undefined)[]): string | undefined {
    const present = comments.filter((comment): comment is string => Boolean(comment));
    return present.length > 0 ? present.join("\n") : undefined;
  }

  private static removeVersion(doc: Document, contents: YAMLMap): void {
    const versionIndex = contents.items.findIndex(
      (item) => isScalar(item.key) && item.key.value === "version"
    );
    if (versionIndex === -1) {
      return;
    }
    const pair = contents.items[versionIndex];
    const comments: string[] = [];
    const anchoredNodes = new Set<Node>();
    for (const node of [pair.key, pair.value]) {
      if (isNode(node)) {
        visit(node, {
          Node(_, child) {
            if (child.anchor) {
              anchoredNodes.add(child);
            }
            if (child.commentBefore) {
              comments.push(child.commentBefore);
            }
            if (child.comment) {
              comments.push(child.comment);
            }
          }
        });
      }
    }
    let referenced = false;
    if (anchoredNodes.size > 0) {
      visit(doc, {
        Alias(_, alias) {
          const target = alias.resolve(doc);
          if (target && anchoredNodes.has(target)) {
            referenced = true;
            return visit.BREAK;
          }
        }
      });
    }
    // Deleting a referenced anchor would leave an invalid YAML document.
    if (referenced) {
      return;
    }

    contents.items.splice(versionIndex, 1);
    const rescued = this.joinComments(...comments);
    if (!rescued) {
      return;
    }

    if (contents.items.length === 0) {
      contents.commentBefore = this.joinComments(contents.commentBefore, rescued);
      return;
    }

    if (versionIndex === 0) {
      if (!doc.commentBefore && !contents.commentBefore && !doc.directives?.docStart) {
        doc.commentBefore = rescued;
      } else {
        contents.commentBefore = this.joinComments(contents.commentBefore, rescued);
      }
      return;
    }

    // Keep rescued comments near `version`'s original position rather than
    // hoisting them above preceding keys (such as `x-*` blocks).
    const nextPair = contents.items[versionIndex];
    if (nextPair && isNode(nextPair.key)) {
      nextPair.key.commentBefore = this.joinComments(rescued, nextPair.key.commentBefore);
    } else {
      doc.comment = this.joinComments(doc.comment, rescued) ?? null;
    }
  }

  private static compareKeyNames(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }

  private static sortMap(
    map: YAMLMap,
    order: readonly string[],
    extensionKeysFirst: boolean = false
  ): void {
    const orderIndex = new Map<string, number>();
    order.forEach((key, index) => {
      if (!orderIndex.has(key)) {
        orderIndex.set(key, index);
      }
    });

    this.sortPreservingAnchors(
      map,
      (a, b) => {
        const keyA = String(a.key);
        const keyB = String(b.key);

        const idxA = orderIndex.get(keyA) ?? -1;
        const idxB = orderIndex.get(keyB) ?? -1;

        // Extension fields (x-*) usually hold YAML anchors, so they must stay
        // before the keys that reference them. Keep their original relative
        // order (anchors may reference each other), including explicit key orders.
        const extA = extensionKeysFirst && keyA.startsWith("x-");
        const extB = extensionKeysFirst && keyB.startsWith("x-");
        if (extA && extB) {
          return 0;
        }
        if (extA) {
          return -1;
        }
        if (extB) {
          return 1;
        }

        // Prioritize YAML merge keys ("<<") to the top of mappings unless explicitly ordered
        const isMergeA = keyA === "<<" && idxA === -1;
        const isMergeB = keyB === "<<" && idxB === -1;
        if (isMergeA && isMergeB) {
          return 0;
        }
        if (isMergeA) {
          return -1;
        }
        if (isMergeB) {
          return 1;
        }

        if (idxA > -1 && idxB > -1) {
          return idxA - idxB;
        }
        if (idxA > -1) {
          return -1;
        }
        if (idxB > -1) {
          return 1;
        }

        return this.compareKeyNames(keyA, keyB);
      },
      extensionKeysFirst
    );
  }

  private static setsIntersect(a: Set<string>, b: Set<string>): boolean {
    if (a.size === 0 || b.size === 0) {
      return false;
    }
    const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
    for (const value of smaller) {
      if (larger.has(value)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Sort map items while preserving true intra-map anchor/alias dependency order
   * (anchor -> alias, alias -> shadowed anchor, anchor -> shadowed anchor) and
   * top-level `x-*` relative order when `preserveExtensionOrder` is enabled.
   */
  private static sortPreservingAnchors(
    map: YAMLMap,
    compare: (a: Pair, b: Pair) => number,
    preserveExtensionOrder: boolean = false
  ): void {
    const items = map.items;
    const count = items.length;
    if (count <= 1) {
      return;
    }

    const anchors: Set<string>[] = new Array(count);
    const aliases: Set<string>[] = new Array(count);
    const isExtension: boolean[] = new Array(count);

    for (let i = 0; i < count; i++) {
      const pair = items[i];
      const pairAnchors = new Set<string>();
      const pairAliases = new Set<string>();

      for (const node of [pair.key, pair.value]) {
        if (!isNode(node)) {
          continue;
        }
        visit(node, {
          Node(_, child) {
            if (child.anchor) {
              pairAnchors.add(child.anchor);
            }
            if (isAlias(child)) {
              pairAliases.add(child.source);
            }
          }
        });
      }

      anchors[i] = pairAnchors;
      aliases[i] = pairAliases;
      isExtension[i] = preserveExtensionOrder && String(pair.key).startsWith("x-");
    }

    const dependents: number[][] = Array.from({ length: count }, () => []);
    const inDegree = new Array<number>(count).fill(0);
    let hasEdges = false;

    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const mustPrecede =
          (isExtension[i] && isExtension[j]) ||
          this.setsIntersect(anchors[i], aliases[j]) ||
          this.setsIntersect(aliases[i], anchors[j]) ||
          this.setsIntersect(anchors[i], anchors[j]);
        if (mustPrecede) {
          dependents[i].push(j);
          inDegree[j]++;
          hasEdges = true;
        }
      }
    }

    const priorityIndices = Array.from({ length: count }, (_, i) => i).sort(
      (a, b) => compare(items[a], items[b]) || a - b
    );

    if (!hasEdges) {
      map.items = priorityIndices.map((index) => items[index]);
      return;
    }

    const rank = new Array<number>(count);
    priorityIndices.forEach((itemIndex, r) => {
      rank[itemIndex] = r;
    });

    const ready: number[] = [];
    for (let i = 0; i < count; i++) {
      if (inDegree[i] === 0) {
        ready.push(i);
      }
    }

    const sorted: Pair[] = [];
    while (ready.length > 0) {
      let bestPos = 0;
      for (let i = 1; i < ready.length; i++) {
        if (rank[ready[i]] < rank[ready[bestPos]]) {
          bestPos = i;
        }
      }
      const next = ready.splice(bestPos, 1)[0];
      sorted.push(items[next]);
      for (const dep of dependents[next]) {
        inDegree[dep]--;
        if (inDegree[dep] === 0) {
          ready.push(dep);
        }
      }
    }

    map.items = sorted;
  }

  private static getServiceKeyGroups(
    config: SorterConfig
  ): readonly (readonly string[])[] | undefined {
    const groups = config.serviceKeyGroups;
    return groups && groups.length > 0 ? groups : undefined;
  }

  private static getGroupPosition(key: string, keyOrder: GroupKeyOrder): GroupPosition | undefined {
    const position = keyOrder.get(key);
    if (position !== undefined) {
      return position;
    }
    // Untracked merge key ("<<") gets prioritized before all configured groups
    if (key === "<<") {
      return { groupIndex: MERGE_KEY_GROUP_INDEX, keyIndex: 0 };
    }
    return undefined;
  }

  private static sortMapByGroups(map: YAMLMap, keyOrder: GroupKeyOrder): void {
    this.sortPreservingAnchors(map, (a, b) => {
      const keyA = String(a.key);
      const keyB = String(b.key);

      const positionA = this.getGroupPosition(keyA, keyOrder);
      const positionB = this.getGroupPosition(keyB, keyOrder);

      if (positionA && positionB) {
        if (positionA.groupIndex !== positionB.groupIndex) {
          return positionA.groupIndex - positionB.groupIndex;
        }
        return positionA.keyIndex - positionB.keyIndex;
      }
      if (positionA) {
        return -1;
      }
      if (positionB) {
        return 1;
      }

      return this.compareKeyNames(keyA, keyB);
    });
  }

  private static createGroupKeyOrder(groups: readonly (readonly string[])[]): GroupKeyOrder {
    const keyOrder: GroupKeyOrder = new Map();

    groups.forEach((keys, groupIndex) => {
      keys.forEach((key, keyIndex) => {
        if (!keyOrder.has(key)) {
          keyOrder.set(key, { groupIndex, keyIndex });
        }
      });
    });

    return keyOrder;
  }

  private static captureInternalBlankLines(
    map: YAMLMap,
    keyOrder: GroupKeyOrder
  ): InternalBlankLineState {
    const pairs = new Set<Pair>();
    const counts = new Map<number, number>();

    map.items.forEach((item, index) => {
      if (index === 0 || !isScalar(item.key) || !isScalar(map.items[index - 1].key)) {
        return;
      }

      const currentSection = this.getGroupPosition(String(item.key), keyOrder)?.groupIndex ?? -1;
      const previousSection =
        this.getGroupPosition(String(map.items[index - 1].key), keyOrder)?.groupIndex ?? -1;

      if (currentSection === previousSection && item.key.spaceBefore === true) {
        pairs.add(item);
        counts.set(currentSection, (counts.get(currentSection) ?? 0) + 1);
      }
    });

    return { pairs, counts };
  }

  private static transformListsToMaps(doc: Document): void {
    type Context = "compose" | "services" | "service" | "build" | "deploy" | "hook";
    const visited = new Map<Node, Set<Context>>();
    const sequences = new Set<YAMLSeq>();
    const directTransformableSeqs = new Set<YAMLSeq>();
    const approvedAliases = new Set<Alias>();
    const resolve = (node: unknown): unknown => (isAlias(node) ? node.resolve(doc) : node);

    const collect = (source: unknown, context: Context): void => {
      const node = resolve(source);
      if (!isMap(node)) {
        return;
      }
      const contexts = visited.get(node) ?? new Set<Context>();
      if (contexts.has(context)) {
        return;
      }
      contexts.add(context);
      visited.set(node, contexts);

      for (const pair of node.items) {
        if (!isScalar(pair.key) || typeof pair.key.value !== "string") {
          continue;
        }
        const key = pair.key.value;
        const value = resolve(pair.value);
        if (key === "<<") {
          // Only fragments actually used in a Compose context are transformed.
          for (const fragment of isSeq(value) ? value.items : [value]) {
            collect(fragment, context);
          }
        } else if (context === "compose") {
          if (key === "services") {
            collect(value, "services");
          }
        } else if (context === "services") {
          if (!key.startsWith("x-")) {
            collect(value, "service");
          }
        } else {
          const transformable =
            (key === "environment" && (context === "service" || context === "hook")) ||
            (key === "labels" && context !== "hook") ||
            (key === "extra_hosts" && (context === "service" || context === "build")) ||
            (key === "args" && context === "build");
          if (transformable && isSeq(value)) {
            sequences.add(value);
            if (isAlias(pair.value)) {
              approvedAliases.add(pair.value);
            } else {
              directTransformableSeqs.add(value);
            }
          } else if (context === "service") {
            if (key === "build" || key === "deploy") {
              collect(value, key);
            } else if ((key === "post_start" || key === "pre_stop") && isSeq(value)) {
              value.items.forEach((hook) => collect(hook, "hook"));
            }
          }
        }
      }
    };

    const extensionDefinedSeqs = new Set<YAMLSeq>();
    if (isMap(doc.contents)) {
      collect(doc.contents, "compose");
      for (const pair of doc.contents.items) {
        if (
          isScalar(pair.key) &&
          typeof pair.key.value === "string" &&
          pair.key.value.startsWith("x-")
        ) {
          if (isNode(pair.value)) {
            visit(pair.value, {
              Seq(_, seq) {
                extensionDefinedSeqs.add(seq);
              }
            });
          }
        }
      }
    }

    // Refuse to convert any anchored sequence if an alias resolving to it is
    // used outside an approved transformable Compose field (e.g., `command: *shared`
    // or an unrelated `x-*` block), or if its defining anchor sits outside both
    // transformable Compose fields and top-level `x-*` blocks.
    const unsafeSequences = new Set<YAMLSeq>();
    visit(doc, {
      Alias(_, alias) {
        if (approvedAliases.has(alias)) {
          return;
        }
        const target = alias.resolve(doc);
        if (isSeq(target) && sequences.has(target)) {
          unsafeSequences.add(target);
        }
      }
    });

    for (const seq of sequences) {
      if (!directTransformableSeqs.has(seq) && !extensionDefinedSeqs.has(seq)) {
        unsafeSequences.add(seq);
      }
    }

    visit(doc, {
      Seq(_, seq) {
        if (
          sequences.has(seq) &&
          !unsafeSequences.has(seq) &&
          DockerComposeSorter.canTransformSeq(seq)
        ) {
          return DockerComposeSorter.seqToMap(seq);
        }
      }
    });
  }

  private static canTransformSeq(seq: YAMLSeq): boolean {
    if (seq.items.length === 0 || (seq.tag && seq.tag !== "!override" && seq.tag !== "!reset")) {
      return false;
    }
    const seenKeys = new Set<string>();
    return seq.items.every((item) => {
      // Splitting an anchored/tagged scalar would change what its aliases mean.
      if (!isScalar(item) || typeof item.value !== "string" || item.anchor || item.tag) {
        return false;
      }
      const str = item.value;
      const eqIndex = str.indexOf("=");
      // Must contain '=' and have a non-empty key before '='
      if (eqIndex <= 0 || str.slice(0, eqIndex).trim().length === 0) {
        return false;
      }
      const key = str.slice(0, eqIndex);
      if (seenKeys.has(key)) {
        return false;
      }
      seenKeys.add(key);
      return true;
    });
  }

  private static seqToMap(seq: YAMLSeq): YAMLMap {
    const map = new YAMLMap(seq.schema);
    map.anchor = seq.anchor;
    map.tag = seq.tag;
    map.flow = seq.flow;
    map.spaceBefore = seq.spaceBefore;
    if (seq.commentBefore) {
      map.commentBefore = seq.commentBefore;
    }
    if (seq.comment) {
      map.comment = seq.comment;
    }

    seq.items.forEach((item) => {
      if (isScalar(item) && typeof item.value === "string") {
        const eqIndex = item.value.indexOf("=");
        const key = item.value.slice(0, eqIndex);
        const val = item.value.slice(eqIndex + 1);

        // Preserve comments
        const pair = new Pair(new Scalar(key), new Scalar(val));
        if (item.comment) {
          pair.value!.comment = item.comment;
        }
        if (item.commentBefore) {
          pair.key!.commentBefore = item.commentBefore;
        }
        pair.key!.spaceBefore = item.spaceBefore;

        map.add(pair);
      }
    });
    return map;
  }

  private static applySpacing(
    contents: YAMLMap,
    config: SorterConfig,
    groupKeyOrder?: GroupKeyOrder,
    serviceInternalBlankLines: Map<YAMLMap, InternalBlankLineState> = new Map()
  ): void {
    const resetSpacing = (pair: Pair): void => {
      if (isNode(pair.key)) {
        pair.key.spaceBefore = false;
      }
    };

    contents.items.forEach(resetSpacing);

    // Top Level Spacing
    if (config.addBlankLinesTopLevel) {
      contents.items.forEach((item, index) => {
        if (index > 0 && isScalar(item.key)) {
          item.key.spaceBefore = true;
          this.stripBoundaryCommentBlanks(contents.items[index - 1].value);
        }
      });
    } else {
      contents.items.forEach((_, index) => {
        if (index > 0) {
          this.stripBoundaryCommentBlanks(contents.items[index - 1].value);
        }
      });
    }

    // Service Level Spacing
    const services = contents.get("services");
    if (services && isMap(services)) {
      services.items.forEach(resetSpacing);

      if (config.addBlankLinesServices) {
        services.items.forEach((item, index) => {
          if (index > 0 && isScalar(item.key)) {
            item.key.spaceBefore = true;
            this.stripBoundaryCommentBlanks(services.items[index - 1].value);
          }
        });
      } else {
        services.items.forEach((_, index) => {
          if (index > 0) {
            this.stripBoundaryCommentBlanks(services.items[index - 1].value);
          }
        });
      }

      if (groupKeyOrder) {
        services.items.forEach((item) => {
          if (isMap(item.value)) {
            this.applyGroupSpacing(
              item.value,
              groupKeyOrder,
              config.preserveBlankLinesWithinServiceKeyGroups,
              serviceInternalBlankLines.get(item.value)
            );
          }
        });
      }
    }
  }

  private static applyGroupSpacing(
    map: YAMLMap,
    keyOrder: GroupKeyOrder,
    preserveInternalSpacing: boolean,
    internalBlankLines: InternalBlankLineState = { pairs: new Set(), counts: new Map() }
  ): void {
    type GroupRun = {
      sectionKey: number;
      indices: number[];
    };

    const runs: GroupRun[] = [];
    let previousGroupIndex: number | undefined;

    map.items.forEach((item, index) => {
      if (!isScalar(item.key)) {
        previousGroupIndex = undefined;
        return;
      }

      const groupPosition = this.getGroupPosition(String(item.key), keyOrder);
      const groupIndex = groupPosition?.groupIndex;

      const startsUntrackedSection = groupIndex === undefined && previousGroupIndex !== undefined;
      const startsConfiguredGroup = groupIndex !== undefined && groupIndex !== previousGroupIndex;

      if (index === 0) {
        item.key.spaceBefore = false;
        runs.push({ sectionKey: groupIndex ?? -1, indices: [index] });
      } else if (startsConfiguredGroup || startsUntrackedSection) {
        // Group boundaries are always normalized to one blank line.
        item.key.spaceBefore = true;
        this.stripBoundaryCommentBlanks(map.items[index - 1].value);
        runs.push({ sectionKey: groupIndex ?? -1, indices: [index] });
      } else if (!preserveInternalSpacing) {
        // In legacy grouped-spacing mode, remove blanks inside groups and the
        // implicit group containing unknown keys.
        item.key.spaceBefore = false;
        this.stripBoundaryCommentBlanks(map.items[index - 1].value);
      } else if (groupIndex === previousGroupIndex) {
        const currentRun = runs[runs.length - 1];
        if (currentRun) {
          currentRun.indices.push(index);
        }
      }

      previousGroupIndex = groupIndex;
    });

    if (!preserveInternalSpacing) {
      return;
    }

    // Preserve intra-group blank lines on their original Pair whenever that Pair
    // remains non-first in its group. Only if a blank-owning Pair moved to index 0
    // of its group (e.g. swapping a 2-key group) distribute the displaced blank
    // to another non-first item in the same group.
    for (const run of runs) {
      if (run.indices.length <= 1) {
        continue;
      }
      const nonFirstIndices = run.indices.slice(1);
      let remaining = internalBlankLines.counts.get(run.sectionKey) ?? 0;

      for (const idx of nonFirstIndices) {
        const pair = map.items[idx];
        if (!isScalar(pair.key)) {
          continue;
        }
        if (internalBlankLines.pairs.has(pair)) {
          pair.key.spaceBefore = true;
          if (remaining > 0) {
            remaining--;
          }
        } else {
          pair.key.spaceBefore = false;
        }
      }

      if (remaining > 0) {
        for (const idx of nonFirstIndices) {
          const pair = map.items[idx];
          if (!isScalar(pair.key) || pair.key.spaceBefore) {
            continue;
          }
          pair.key.spaceBefore = true;
          remaining--;
          if (remaining === 0) {
            break;
          }
        }
      }
    }
  }

  /**
   * The blank line that separates a block from the following sibling is owned
   * by that sibling's `spaceBefore` flag. A trailing comment that closes the
   * preceding block can *also* encode those blank lines as trailing newlines in
   * its `comment` string. Left untouched they stack with `spaceBefore` and grow
   * by one on every format run (issue #21), breaking idempotency.
   *
   * Strip the trailing blank-line newlines from the comment that renders right
   * before the next sibling: the outermost trailing comment along the rightmost
   * spine of `prevValue`. Inner comments and `commentBefore` are left alone, so
   * blank lines *inside* a block are preserved.
   */
  private static stripBoundaryCommentBlanks(prevValue: unknown): void {
    let node = prevValue as
      | {
          comment?: unknown;
          items?: unknown[];
          spaceBefore?: unknown;
          value?: unknown;
          type?: unknown;
        }
      | null
      | undefined;

    while (node) {
      if (typeof node.comment === "string") {
        // Outermost trailing comment found: normalize it only if it carries
        // boundary blank lines, then stop (deeper comments stay intra-block).
        node.comment = node.comment.replace(/\n+$/, "");
        if (
          isScalar(node) &&
          (node.value === null ||
            node.value === undefined ||
            (node.value === "" && node.type === "PLAIN"))
        ) {
          node.spaceBefore = false;
        }
        return;
      }

      // Descend along the rightmost spine (last child) toward the boundary.
      if (!isMap(node) && !isSeq(node)) {
        if (
          isScalar(node) &&
          (node.value === null ||
            node.value === undefined ||
            (node.value === "" && node.type === "PLAIN"))
        ) {
          node.spaceBefore = false;
        }
        return;
      }
      const items = node.items;
      if (!items || items.length === 0) {
        return;
      }
      const last = items[items.length - 1];
      node = (isPair(last) ? last.value : last) as typeof node;
    }
  }
}
