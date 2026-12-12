import { Cause, PlatformError } from "effect";

// Keep the original Node error code, operation and path in diagnostics and CLI output.
export function errorMessage(caught: unknown): string {
  if (PlatformError.isPlatformError(caught) && caught.cause instanceof Error) {
    return caught.cause.message;
  }
  return caught instanceof Error ? caught.message : String(caught);
}

// An operation and its finalizers can fail together. Squashing would hide the cleanup failure.
export function causeMessage(cause: Cause.Cause<unknown>): string {
  const messages = new Set<string>();
  for (const reason of cause.reasons) {
    if (Cause.isFailReason(reason)) messages.add(errorMessage(reason.error));
    if (Cause.isDieReason(reason)) messages.add(errorMessage(reason.defect));
  }
  return messages.size > 0 ? [...messages].join("\n") : errorMessage(Cause.squash(cause));
}
