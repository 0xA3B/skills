import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";

// Run real Node I/O in tests that also drive an async fixture or assert a rejected promise.
export function runEffect<A, E>(
  program: Effect.Effect<A, E, NodeServices.NodeServices>,
): Promise<A> {
  return Effect.runPromise(Effect.provide(program, NodeServices.layer));
}
