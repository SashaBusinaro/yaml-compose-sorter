import * as fs from "node:fs";
import * as path from "node:path";
import { ConfigError, loadProjectConfig, type LoadedProjectConfig } from "../config/index";
import { ComposeSortError, DEFAULT_CONFIG, DockerComposeSorter } from "../core/index";
import { CliUsageError, USAGE_TEXT, parseCliArgs } from "./args";

export interface CliWritable {
  write(chunk: string): boolean | void;
}

export interface CliIo {
  cwd?: string;
  stdin?: AsyncIterable<string | Buffer | Uint8Array>;
  stdout?: CliWritable;
  stderr?: CliWritable;
  isTTY?: boolean;
  stopDir?: string;
  version?: string;
}

const GLOB_CHARS_PATTERN = /[*?[]/;

function readPackageVersion(): string {
  const candidates = [
    path.resolve(__dirname, "../../package.json"),
    path.resolve(__dirname, "../../../package.json")
  ];

  for (const candidate of candidates) {
    try {
      const raw = fs.readFileSync(candidate, "utf8");
      const parsed = JSON.parse(raw) as { name?: unknown; version?: unknown };
      if (parsed.name === "docker-compose-sorter" && typeof parsed.version === "string") {
        return parsed.version;
      }
    } catch {
      // Try next candidate path
    }
  }

  return "0.0.0";
}

async function readStreamToString(
  stream: AsyncIterable<string | Buffer | Uint8Array>
): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    if (typeof chunk === "string") {
      chunks.push(Buffer.from(chunk, "utf8"));
    } else {
      chunks.push(Buffer.from(chunk));
    }
  }
  return Buffer.concat(chunks).toString("utf8");
}

function formatComposeSortError(displayPath: string, error: ComposeSortError): string {
  if (error.line !== undefined && error.column !== undefined) {
    return `[error] ${displayPath}:${error.line}:${error.column}: ${error.message}\n`;
  }
  return `[error] ${displayPath}: ${error.message}\n`;
}

function getErrnoCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function formatReadError(displayPath: string, error: unknown): string {
  const code = getErrnoCode(error);
  if (code === "EISDIR") {
    return `[error] "${displayPath}" is a directory. Pass explicit YAML file paths instead.\n`;
  }
  if (code === "ENOENT") {
    if (GLOB_CHARS_PATTERN.test(displayPath)) {
      return `[error] File not found: "${displayPath}". Note: docker-compose-sorter does not expand glob patterns; expand them in your shell or pass explicit file paths.\n`;
    }
    return `[error] File not found: "${displayPath}"\n`;
  }
  const message = error instanceof Error ? error.message : String(error);
  return `[error] Failed to read "${displayPath}": ${message}\n`;
}

function resolveTargetConfig(
  targetPath: string,
  options: {
    cwd: string;
    stopDir?: string;
    noConfig: boolean;
    explicitConfig?: LoadedProjectConfig;
    indentOverride?: number;
  }
): { config: typeof DEFAULT_CONFIG; indent: number } {
  if (options.noConfig) {
    return {
      config: DEFAULT_CONFIG,
      indent: options.indentOverride ?? 2
    };
  }

  if (options.explicitConfig !== undefined) {
    return {
      config: options.explicitConfig.config,
      indent: options.indentOverride ?? options.explicitConfig.indent ?? 2
    };
  }

  const loaded = loadProjectConfig(targetPath, {
    cwd: options.cwd,
    stopDir: options.stopDir
  });

  if (loaded === null) {
    return {
      config: DEFAULT_CONFIG,
      indent: options.indentOverride ?? 2
    };
  }

  return {
    config: loaded.config,
    indent: options.indentOverride ?? loaded.indent ?? 2
  };
}

export async function runCli(argv: string[], io: CliIo = {}): Promise<number> {
  const cwd = io.cwd ? path.resolve(io.cwd) : process.cwd();
  const stdin = io.stdin ?? process.stdin;
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const isTTY = io.isTTY !== undefined ? io.isTTY : process.stdin.isTTY === true;

  let parsed;
  try {
    parsed = parseCliArgs(argv, { isTTY });
  } catch (error) {
    if (error instanceof CliUsageError) {
      if (error.showUsage) {
        stderr.write(error.message);
      } else {
        stderr.write(`[error] ${error.message}\n`);
      }
      return 2;
    }
    const message = error instanceof Error ? error.message : String(error);
    stderr.write(`[error] ${message}\n`);
    return 2;
  }

  if (parsed.action === "help") {
    stdout.write(USAGE_TEXT);
    return 0;
  }

  if (parsed.action === "version") {
    const version = io.version ?? readPackageVersion();
    stdout.write(`${version}\n`);
    return 0;
  }

  let explicitConfig: LoadedProjectConfig | undefined;
  if (parsed.configPath !== undefined) {
    try {
      const loaded = loadProjectConfig(path.join(cwd, "compose.yaml"), {
        cwd,
        explicitConfigPath: parsed.configPath
      });
      if (loaded !== null) {
        explicitConfig = loaded;
      }
    } catch (error) {
      if (error instanceof ConfigError) {
        stderr.write(`[error] ${error.message}\n`);
      } else {
        const message = error instanceof Error ? error.message : String(error);
        stderr.write(`[error] ${message}\n`);
      }
      return 2;
    }
  }

  if (parsed.input.kind === "stdin") {
    const displayPath = parsed.input.filepath ?? "<stdin>";
    const configTargetPath = parsed.input.filepath
      ? path.resolve(cwd, parsed.input.filepath)
      : path.join(cwd, "compose.yaml");

    let original: string;
    try {
      original = await readStreamToString(stdin);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      stderr.write(`[error] Failed to read stdin: ${message}\n`);
      return 2;
    }

    let formatted: string;
    try {
      const { config, indent } = resolveTargetConfig(configTargetPath, {
        cwd,
        stopDir: io.stopDir,
        noConfig: parsed.noConfig,
        explicitConfig,
        indentOverride: parsed.indent
      });
      formatted = DockerComposeSorter.sort(original, config, indent);
    } catch (error) {
      if (error instanceof ComposeSortError) {
        stderr.write(formatComposeSortError(displayPath, error));
      } else if (error instanceof ConfigError) {
        stderr.write(`[error] ${error.message}\n`);
      } else {
        const message = error instanceof Error ? error.message : String(error);
        stderr.write(`[error] ${displayPath}: ${message}\n`);
      }
      return 2;
    }

    if (parsed.mode === "check") {
      if (formatted !== original) {
        stderr.write(`[warn] ${displayPath}\n`);
        return 1;
      }
      return 0;
    }

    stdout.write(formatted);
    return 0;
  }

  let exitCode = 0;

  for (const fileArg of parsed.input.files) {
    const resolvedPath = path.resolve(cwd, fileArg);

    let original: string;
    try {
      original = fs.readFileSync(resolvedPath, "utf8");
    } catch (error) {
      stderr.write(formatReadError(fileArg, error));
      exitCode = 2;
      continue;
    }

    let formatted: string;
    try {
      const { config, indent } = resolveTargetConfig(resolvedPath, {
        cwd,
        stopDir: io.stopDir,
        noConfig: parsed.noConfig,
        explicitConfig,
        indentOverride: parsed.indent
      });
      formatted = DockerComposeSorter.sort(original, config, indent);
    } catch (error) {
      if (error instanceof ComposeSortError) {
        stderr.write(formatComposeSortError(fileArg, error));
      } else if (error instanceof ConfigError) {
        stderr.write(`[error] ${error.message}\n`);
      } else {
        const message = error instanceof Error ? error.message : String(error);
        stderr.write(`[error] ${fileArg}: ${message}\n`);
      }
      exitCode = 2;
      continue;
    }

    if (parsed.mode === "check") {
      if (formatted !== original) {
        stderr.write(`[warn] ${fileArg}\n`);
        if (exitCode < 1) {
          exitCode = 1;
        }
      }
    } else if (parsed.mode === "write") {
      if (formatted !== original) {
        try {
          fs.writeFileSync(resolvedPath, formatted, "utf8");
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          stderr.write(`[error] Failed to write "${fileArg}": ${message}\n`);
          exitCode = 2;
        }
      }
    } else {
      stdout.write(formatted);
    }
  }

  return exitCode;
}
