import type { ValidationContext } from "./diagnostics.ts";
import { relativeDisplay } from "./paths.ts";

type DiagnosticWriter = (message: string) => void;

export function printDiagnostics(context: ValidationContext, write: DiagnosticWriter): void {
  const sortedDiagnostics = [...context.diagnostics].sort((left, right) =>
    relativeDisplay(context, left.filePath, left.pointer).localeCompare(
      relativeDisplay(context, right.filePath, right.pointer),
    ),
  );

  for (const diagnostic of sortedDiagnostics) {
    write(
      `- ${diagnostic.ruleId} ${relativeDisplay(
        context,
        diagnostic.filePath,
        diagnostic.pointer,
      )}: ${diagnostic.message}`,
    );
  }
}
