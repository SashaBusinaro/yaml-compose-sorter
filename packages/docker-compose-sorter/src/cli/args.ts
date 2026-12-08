import { parseArgs } from "node:util";

export type CliMode = "stdout" | "write" | "check";

export type ParsedCliAction =
  | { action: "help" }
  | { action: "version" }
  | {
      action: "run";
      mode: CliMode;
      input: { kind: "stdin"; filepath?: string } | { kind: "files"; files: string[] };
      configPath?: string;
      noConfig: boolean;
      indent?: number;
    };

export class CliUsageError extends Error {
  public readonly showUsage: boolean;

  constructor(message: string, showUsage: boolean = false) {
    super(message);
    this.name = "CliUsageError";
    this.showUsage = showUsage;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export const USAGE_TEXT = `Usage: docker-compose-sorter [options] [files...]

Sort and format Docker Compose YAML files while preserving comments and structure.

Options:
  -w, --write                  Format files in-place (writes only when changed)
  -c, --check                  Check if files are formatted; exit 1 if changes needed
      --config <path>          Path to a JSON configuration file
      --no-config              Ignore project configuration files and use defaults
      --indent <n>             Indentation width (integer 1..16, overrides config)
      --stdin-filepath <path>  Virtual file path for stdin config resolution
  -h, --help                   Show this help message
  -v, --version                Show version number

Examples:
  docker-compose-sorter compose.yaml
  docker-compose-sorter --write compose.yaml compose.prod.yaml
  docker-compose-sorter --check compose.yaml
  cat compose.yaml | docker-compose-sorter
  docker-compose-sorter --stdin-filepath compose.yaml < compose.yaml
`;

const STRICT_POSITIVE_INT_PATTERN = /^[1-9]\d*$/;

export interface ParseCliArgsOptions {
  isTTY?: boolean;
}

export function parseCliArgs(argv: string[], options: ParseCliArgsOptions = {}): ParsedCliAction {
  let values: {
    write?: boolean;
    check?: boolean;
    config?: string;
    "no-config"?: boolean;
    indent?: string;
    "stdin-filepath"?: string;
    help?: boolean;
    version?: boolean;
  };
  let positionals: string[];

  try {
    const parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        write: { type: "boolean", short: "w" },
        check: { type: "boolean", short: "c" },
        config: { type: "string" },
        "no-config": { type: "boolean" },
        indent: { type: "string" },
        "stdin-filepath": { type: "string" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" }
      }
    });
    values = parsed.values;
    positionals = parsed.positionals;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliUsageError(message);
  }

  if (values.help) {
    return { action: "help" };
  }

  if (values.version) {
    return { action: "version" };
  }

  const write = values.write === true;
  const check = values.check === true;
  const configPath = values.config;
  const noConfig = values["no-config"] === true;
  const rawIndent = values.indent;
  const stdinFilepath = values["stdin-filepath"];

  if (write && check) {
    throw new CliUsageError("Cannot combine --write and --check.");
  }

  if (configPath !== undefined && noConfig) {
    throw new CliUsageError("Cannot combine --config and --no-config.");
  }

  if (configPath !== undefined && configPath.trim() === "") {
    throw new CliUsageError("--config requires a non-empty file path.");
  }

  if (stdinFilepath !== undefined && stdinFilepath.trim() === "") {
    throw new CliUsageError("--stdin-filepath requires a non-empty file path.");
  }

  let indent: number | undefined;
  if (rawIndent !== undefined) {
    if (!STRICT_POSITIVE_INT_PATTERN.test(rawIndent)) {
      throw new CliUsageError(
        `Invalid --indent value "${rawIndent}". Expected an integer between 1 and 16.`
      );
    }
    const parsedIndent = Number(rawIndent);
    if (!Number.isInteger(parsedIndent) || parsedIndent < 1 || parsedIndent > 16) {
      throw new CliUsageError(
        `Invalid --indent value "${rawIndent}". Expected an integer between 1 and 16.`
      );
    }
    indent = parsedIndent;
  }

  const mode: CliMode = write ? "write" : check ? "check" : "stdout";

  if (stdinFilepath !== undefined) {
    const isValidStdinPositionals =
      positionals.length === 0 || (positionals.length === 1 && positionals[0] === "-");
    if (!isValidStdinPositionals) {
      throw new CliUsageError("Cannot combine --stdin-filepath with file arguments.");
    }
    if (write) {
      throw new CliUsageError("Cannot use --write when reading from stdin.");
    }
    return {
      action: "run",
      mode,
      input: { kind: "stdin", filepath: stdinFilepath },
      configPath,
      noConfig,
      indent
    };
  }

  if (positionals.length === 1 && positionals[0] === "-") {
    if (write) {
      throw new CliUsageError("Cannot use --write when reading from stdin.");
    }
    return {
      action: "run",
      mode,
      input: { kind: "stdin" },
      configPath,
      noConfig,
      indent
    };
  }

  if (positionals.includes("-")) {
    if (write) {
      throw new CliUsageError("Cannot use --write when reading from stdin.");
    }
    throw new CliUsageError('Cannot combine "-" (stdin) with other file arguments.');
  }

  if (positionals.length === 0) {
    if (write) {
      throw new CliUsageError("--write requires at least one file path.");
    }
    if (options.isTTY === true) {
      throw new CliUsageError(USAGE_TEXT, true);
    }
    return {
      action: "run",
      mode,
      input: { kind: "stdin" },
      configPath,
      noConfig,
      indent
    };
  }

  if (positionals.length > 1 && mode === "stdout") {
    throw new CliUsageError(
      "Multiple files provided without --write or --check. Pass --write (-w) to format in-place or --check (-c) to verify formatting."
    );
  }

  return {
    action: "run",
    mode,
    input: { kind: "files", files: positionals },
    configPath,
    noConfig,
    indent
  };
}
