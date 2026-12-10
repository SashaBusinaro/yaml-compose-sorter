import * as vscode from "vscode";
import {
  ConfigError,
  DEFAULT_CONFIG,
  DockerComposeSorter,
  loadProjectConfig,
  type SorterConfig
} from "docker-compose-sorter";

// Re-export core types and classes for backward compatibility
export { DockerComposeSorter, type SorterConfig } from "docker-compose-sorter";

// ============================================================================
// Constants & Configuration
// ============================================================================

export const DOCKER_COMPOSE_SELECTOR: vscode.DocumentSelector = [
  { language: "dockercompose" },
  { language: "yaml", pattern: "**/docker-compose.{yml,yaml}" },
  { language: "yaml", pattern: "**/compose.{yml,yaml}" },
  { language: "yaml", pattern: "**/{docker-compose,compose}.*.{yml,yaml}" },
  { pattern: "**/docker-compose.{yml,yaml}.j2" },
  { pattern: "**/compose.{yml,yaml}.j2" },
  { pattern: "**/{docker-compose,compose}.*.{yml,yaml}.j2" },
  { pattern: "**/{docker-compose,compose}*.{j2,jinja,jinja2}" },
  { language: "jinja-yaml", pattern: "**/{docker-compose,compose}*" },
  { language: "jinja", pattern: "**/{docker-compose,compose}*" }
];

// ============================================================================
// Extension Lifecycle
// ============================================================================

export function activate(context: vscode.ExtensionContext): void {
  const outputChannel = vscode.window.createOutputChannel("Docker Compose Sorter");
  context.subscriptions.push(outputChannel);

  const formatter = new DockerComposeFormattingProvider(outputChannel);

  context.subscriptions.push(
    vscode.languages.registerDocumentFormattingEditProvider(DOCKER_COMPOSE_SELECTOR, formatter)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("yaml-compose-sorter.sort", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        return;
      }

      const document = editor.document;
      const text = document.getText();
      const parsedTabSize = Number(editor.options.tabSize);
      const fallbackIndent =
        editor.options.insertSpaces !== false &&
        Number.isInteger(parsedTabSize) &&
        parsedTabSize > 0 &&
        parsedTabSize <= 16
          ? parsedTabSize
          : 2;

      try {
        const { config, indent } = formatter.resolveFormattingConfig(document, fallbackIndent);
        const formatted = DockerComposeSorter.sort(text, config, indent);
        if (text === formatted) {
          return;
        }

        const fullRange = new vscode.Range(
          document.positionAt(0),
          document.positionAt(text.length)
        );

        await editor.edit((editBuilder) => {
          editBuilder.replace(fullRange, formatted);
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        outputChannel.appendLine(
          `[${new Date().toISOString()}] Manual sort failed for ${document.fileName}: ${msg}`
        );
        vscode.window.showErrorMessage(`Compose Sorter failed: ${msg}`);
      }
    })
  );
}

export function deactivate(): void {}

// ============================================================================
// Formatter Provider
// ============================================================================

export class DockerComposeFormattingProvider implements vscode.DocumentFormattingEditProvider {
  constructor(private readonly outputChannel?: vscode.OutputChannel) {}

  provideDocumentFormattingEdits(
    document: vscode.TextDocument,
    options: vscode.FormattingOptions,
    token: vscode.CancellationToken
  ): vscode.TextEdit[] {
    if (token.isCancellationRequested) {
      return [];
    }

    const text = document.getText();
    // YAML forbids tab indentation, so fall back to 2 spaces when tabs or out-of-range sizes are requested
    const fallbackIndent =
      options.insertSpaces &&
      Number.isInteger(options.tabSize) &&
      options.tabSize > 0 &&
      options.tabSize <= 16
        ? options.tabSize
        : 2;

    try {
      const { config, indent } = this.resolveFormattingConfig(document, fallbackIndent);
      const formatted = DockerComposeSorter.sort(text, config, indent);

      if (text === formatted) {
        return [];
      }

      const fullRange = new vscode.Range(document.positionAt(0), document.positionAt(text.length));

      return [vscode.TextEdit.replace(fullRange, formatted)];
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const prefix = error instanceof ConfigError ? "Invalid project config" : "Formatting failed";
      this.outputChannel?.appendLine(
        `[${new Date().toISOString()}] ${prefix} for ${document.fileName}: ${msg}`
      );
      // Silently log to OutputChannel rather than displaying disruptive error popups on save
      return [];
    }
  }

  public resolveFormattingConfig(
    document: vscode.TextDocument,
    fallbackIndent: number
  ): { config: SorterConfig; indent: number } {
    if (document.uri.scheme === "file") {
      const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
      const stopDir = workspaceFolder?.uri.fsPath;
      const loaded = loadProjectConfig(document.uri.fsPath, stopDir ? { stopDir } : undefined);
      if (loaded !== null) {
        return {
          config: loaded.config,
          indent: loaded.indent ?? fallbackIndent
        };
      }
    }

    return {
      config: this.getConfiguration(document),
      indent: fallbackIndent
    };
  }

  public getConfiguration(scope?: vscode.ConfigurationScope): SorterConfig {
    const config = vscode.workspace.getConfiguration("yaml-compose-sorter", scope);
    return {
      topLevelKeyOrder: config.get<string[]>("topLevelKeyOrder") ?? DEFAULT_CONFIG.topLevelKeyOrder,
      serviceKeyOrder: config.get<string[]>("serviceKeyOrder") ?? DEFAULT_CONFIG.serviceKeyOrder,
      serviceKeyGroups:
        config.get<string[][]>("serviceKeyGroups") ?? DEFAULT_CONFIG.serviceKeyGroups,
      useServiceKeyGroups:
        config.get<boolean>("useServiceKeyGroups") ?? DEFAULT_CONFIG.useServiceKeyGroups,
      preserveBlankLinesWithinServiceKeyGroups:
        config.get<boolean>("preserveBlankLinesWithinServiceKeyGroups") ??
        DEFAULT_CONFIG.preserveBlankLinesWithinServiceKeyGroups,
      addDocumentSeparator:
        config.get<boolean>("addDocumentSeparator") ?? DEFAULT_CONFIG.addDocumentSeparator,
      addBlankLinesTopLevel:
        config.get<boolean>("addBlankLinesBetweenTopLevelKeys") ??
        DEFAULT_CONFIG.addBlankLinesTopLevel,
      removeVersionKey: config.get<boolean>("removeVersionKey") ?? DEFAULT_CONFIG.removeVersionKey,
      transformKeyValueLists:
        config.get<boolean>("transformKeyValueLists") ?? DEFAULT_CONFIG.transformKeyValueLists,
      addBlankLinesServices:
        config.get<boolean>("addBlankLinesBetweenServices") ?? DEFAULT_CONFIG.addBlankLinesServices
    };
  }
}
