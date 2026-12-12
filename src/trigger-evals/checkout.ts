import { Data, Effect } from "effect";

import { errorMessage } from "../error-message.ts";
import { git } from "../git.ts";

class CheckoutError extends Data.TaggedError("CheckoutError")<{ message: string; cause: Error }> {}

// The git checkout that supplies a run's staged skills, so a report names the code it measured.
export type Checkout = {
  root: string;
  // Undefined on a detached HEAD.
  branch?: string;
  // The abbreviated HEAD commit.
  head: string;
  // Tracked files with changes plus untracked files: staging copies the working tree, so these
  // are part of what the run measured.
  uncommittedFiles: number;
};

// Reads the checkout at root. Fails when root is not a git checkout, because a run whose code
// cannot be named is not one a report can trust.
export const readCheckout = Effect.fn("readCheckout")(function* (root: string) {
  const [branch, head, status] = yield* Effect.all(
    [
      git(root, "branch", "--show-current"),
      git(root, "rev-parse", "--short", "HEAD"),
      // A status refresh can take index.lock and block unrelated Git commands in this checkout.
      git(root, "--no-optional-locks", "status", "--porcelain", "--untracked-files=all"),
    ],
    { concurrency: "unbounded" },
  ).pipe(
    Effect.mapError(
      (cause) =>
        new CheckoutError({
          message: `cannot read the git checkout at ${root}: ${errorMessage(cause)}`,
          cause,
        }),
    ),
  );
  const uncommittedFiles = status.split("\n").filter(Boolean).length;
  return {
    root,
    ...(branch.trimEnd() === "" ? {} : { branch: branch.trimEnd() }),
    head: head.trimEnd(),
    uncommittedFiles,
  } satisfies Checkout;
});

export function formatCheckout(checkout: Checkout): string {
  const ref =
    checkout.branch === undefined
      ? `at ${checkout.head} (detached HEAD)`
      : `on ${checkout.branch} at ${checkout.head}`;
  const files = `${checkout.uncommittedFiles} uncommitted file${checkout.uncommittedFiles === 1 ? "" : "s"}`;
  return `Checkout: ${checkout.root} ${ref}, ${files}.`;
}
