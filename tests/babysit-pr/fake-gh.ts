// A stand-in for `gh` that replays the GitHub responses a babysit-pr script reads, one snapshot per
// elapsed `sleep`, or records them from the real `gh`.
//
// startFakeGh writes `gh` and `sleep` stubs into a directory for the script's PATH and answers
// their calls from this process, so a call costs a shell start instead of a node start. Each stub
// sends its arguments down the named pipe `request` and reads the exit code and output from the
// named pipe `response`. The stubs take one call at a time, and each must read its whole answer: a
// script that runs two `gh` calls at once, or kills one, leaves an answer for the wrong call. Each
// answer names the process that asked, so a stub that reads another call's answer fails.
//
// A scenario is `{ "snapshots": [ { "<key>": <data>, ... }, ... ] }`. The clock counts the sleeps
// so far. Snapshot n holds only the keys that changed at clock n; a read at clock c sees every
// key's latest value at or before c. `--jq` and `-q` filters run through `jq -r -c`, which matches
// how `gh` prints a filter's strings raw.
//
// A GraphQL fixture may be an array of pages, each with its connection's `pageInfo`. Like `gh`, a
// `--paginate` call whose query declares `$endCursor` and reads `hasNextPage` gets every page up to
// the first without `"hasNextPage": true`, each filtered on its own; any other call gets the first.
//
// Writes, a GraphQL mutation or a POST to a review comment's reactions, are replayed only: each
// appends `{ call, fields }` to `writes`, where `call` is the mutation name or `POST <endpoint>`,
// and `fields` holds every `-f`/`-F` value except the query. A write changes the `reviewThreads`
// fixture at the current clock the way GitHub would: `addPullRequestReviewThreadReply` makes its
// body the thread's `lastComment`, and `resolveReviewThread` sets `isResolved`. The fixture key
// `faults` maps a `call` to `"fail"`, which exits 1 as `gh` does on an API error, or `"ignore"`,
// which answers but changes nothing.
//
// With `record`, each read goes to the real `gh` without its filter, the scenario gains a snapshot
// entry whenever an answer differs from the one before, and the `sleep` stub also sleeps.
//
// A call the fake cannot map to a fixture key fails with a message naming the call, so a script
// change that reads a new endpoint shows up as a failing test instead of an empty response.
import { execFile } from "node:child_process";
import { constants, openSync } from "node:fs";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";

import { writeStdin } from "../run-script.js";

const execFileAsync = promisify(execFile);

export type Snapshot = Record<string, unknown>;
export type Scenario = { snapshots: Snapshot[] };
// A write the fake gh recorded: a GraphQL mutation by name, or a REST call as `<METHOD> <endpoint>`,
// with the fields the script passed, except the GraphQL query itself.
export type Write = { call: string; fields: Record<string, string> };

export type FakeGh = {
  // The directory that holds the stubs; put it first on the script's PATH.
  bin: string;
  // The scenario as the calls left it: with each write applied, or as recorded so far.
  scenario: Scenario;
  // The writes the script made, in call order.
  writes: Write[];
  // Stops answering. Call it after the script exits.
  close: () => void;
};

// The real tools a recording passes calls to, as absolute paths.
export type RecordFrom = { gh: string; sleep: string };

// The timeline events the poll scripts read; recording drops the rest.
const TIMELINE_EVENTS = new Set([
  "automatic_base_change_succeeded",
  "base_ref_changed",
  "ready_for_review",
  "review_requested",
]);

// Fixture data is JSON whose shape each fixture key defines.
type Json = any;

type Call = {
  filter: string | undefined;
  passArgs: string[];
  query: string;
  fields: Record<string, string>;
  paginate: boolean;
  graphql: boolean;
  key?: string;
  write?: { call: string; mutation?: string };
};

class GhFailure extends Error {}

function fail(message: string): never {
  throw new GhFailure(`fake gh: ${message}`);
}

// Starts a fake gh in the empty directory `dir`. The copy of `scenario` it answers from is its
// own, so the caller's object never changes.
export async function startFakeGh(
  dir: string,
  scenario: Scenario,
  record?: RecordFrom,
): Promise<FakeGh> {
  const bin = path.join(dir, "bin");
  const requestPath = path.join(dir, "request");
  const responsePath = path.join(dir, "response");
  await mkdir(bin);
  await execFileAsync("mkfifo", [requestPath, responsePath]);
  await writeStub(bin, "gh", dir, 'exit "$code"');
  await writeStub(
    bin,
    "sleep",
    dir,
    record === undefined ? 'exit "$code"' : `exec '${record.sleep}' "$@"`,
  );

  const state = new FakeGhState(structuredClone(scenario), record?.gh);
  // Opening a named pipe for reading and writing never waits for the other end, and a socket over
  // the descriptor reads and writes through the event loop instead of blocking a thread.
  const flags = constants.O_RDWR | constants.O_NONBLOCK;
  const requests = new net.Socket({
    fd: openSync(requestPath, flags),
    readable: true,
    writable: false,
  });
  const responses = new net.Socket({
    fd: openSync(responsePath, flags),
    readable: false,
    writable: true,
  });

  let unread = Buffer.alloc(0);
  let answering = Promise.resolve();
  requests.on("data", (chunk: Buffer) => {
    unread = Buffer.concat([unread, chunk]);
    answering = answerRequests(answering);
  });

  async function answerRequests(earlier: Promise<void>): Promise<void> {
    await earlier;
    for (let request = takeRequest(); request !== undefined; request = takeRequest()) {
      const { exitCode, output } = await state.answer(request.tool, request.args);
      responses.write(`${exitCode} ${Buffer.byteLength(output)} ${request.asker}\n${output}`);
    }
  }

  // A request is NUL-terminated fields: the argument count, the stub's process ID, the tool name,
  // then the arguments.
  function takeRequest(): { asker: string; tool: string; args: string[] } | undefined {
    const fields: string[] = [];
    let start = 0;
    for (let end = unread.indexOf(0); end !== -1; end = unread.indexOf(0, start)) {
      fields.push(unread.toString("utf8", start, end));
      start = end + 1;
      if (fields.length === Number(fields[0]) + 3) {
        unread = unread.subarray(start);
        return { asker: fields[1] ?? "", tool: fields[2] ?? "", args: fields.slice(3) };
      }
    }
    return undefined;
  }

  return {
    bin,
    scenario: state.scenario,
    writes: state.writes,
    close: () => {
      requests.destroy();
      responses.destroy();
    },
  };
}

// The stub sends its call and prints the answer: standard output for exit code 0, standard error
// for any other. `finish` runs after an answer with exit code 0.
async function writeStub(bin: string, tool: string, dir: string, finish: string): Promise<void> {
  const file = path.join(bin, tool);
  await writeFile(
    file,
    `#!/bin/sh
printf '%s\\0' "$#" "$$" ${tool} "$@" >'${dir}/request'
{
  IFS=' ' read -r code length asker
  if [ "$asker" != "$$" ]; then
    echo "fake ${tool}: read the answer to another call" >&2
    exit 1
  fi
  if [ "$length" -gt 0 ]; then
    if [ "$code" = 0 ]; then head -c "$length"; else head -c "$length" >&2; fi
  fi
} <'${dir}/response'
[ "$code" = 0 ] || exit "$code"
${finish}
`,
  );
  await chmod(file, 0o755);
}

class FakeGhState {
  readonly writes: Write[] = [];
  readonly scenario: Scenario;
  private readonly realGh: string | undefined;
  private clock = 0;

  constructor(scenario: Scenario, realGh: string | undefined) {
    this.scenario = scenario;
    this.realGh = realGh;
  }

  async answer(tool: string, args: string[]): Promise<{ exitCode: number; output: string }> {
    try {
      if (tool === "sleep") {
        this.clock++;
        return { exitCode: 0, output: "" };
      }
      return { exitCode: 0, output: await this.gh(args) };
    } catch (caught: unknown) {
      const message = caught instanceof GhFailure ? caught.message : String(caught);
      return { exitCode: 1, output: `${message}\n` };
    }
  }

  private async gh(args: string[]): Promise<string> {
    const call = parseCall(args);
    let data: Json;
    if (call.write !== undefined) {
      if (this.realGh !== undefined) {
        fail(`refusing to record a write: gh ${args.join(" ")}`);
      }
      data = this.replayWrite(call, call.write);
    } else if (call.key === undefined) {
      return fail(`no fixture key for: gh ${args.join(" ")}`);
    } else if (this.realGh !== undefined) {
      data = this.trim(call.key, await recordCall(this.realGh, call.passArgs));
      if (JSON.stringify(this.effective()[call.key]) !== JSON.stringify(data)) {
        this.snapshotAtClock()[call.key] = data;
      }
    } else {
      data = this.effective()[call.key];
      if (data === undefined) {
        fail(`no "${call.key}" fixture at clock ${this.clock} for: gh ${args.join(" ")}`);
      }
    }

    let output = "";
    for (const page of pagesOf(call, data)) {
      output +=
        call.filter === undefined
          ? `${JSON.stringify(page)}\n`
          : await runJq(call.filter, JSON.stringify(page));
    }
    return output;
  }

  // Every key's latest value at or before the current clock.
  private effective(): Snapshot {
    const view: Snapshot = {};
    for (const snapshot of this.scenario.snapshots.slice(0, this.clock + 1)) {
      Object.assign(view, snapshot);
    }
    return view;
  }

  private snapshotAtClock(): Snapshot {
    while (this.scenario.snapshots.length <= this.clock) {
      this.scenario.snapshots.push({});
    }
    return this.scenario.snapshots[this.clock] as Snapshot;
  }

  // Record a write, apply its effect unless a fault says otherwise, and return GitHub's answer.
  private replayWrite(call: Call, write: { call: string; mutation?: string }): Json {
    this.writes.push({ call: write.call, fields: call.fields });
    const fault = (this.effective()["faults"] as Record<string, string> | undefined)?.[write.call];
    if (fault === "fail") {
      fail(`injected failure for ${write.call}`);
    }
    if (fault !== undefined && fault !== "ignore") {
      fail(`unknown fault "${fault}" for ${write.call}`);
    }
    const { mutation } = write;
    if (fault === undefined && mutation !== undefined) {
      this.applyToThread(mutation, call.fields);
    }
    switch (mutation) {
      case "addPullRequestReviewThreadReply":
        return { data: { [mutation]: { comment: { id: "PRRC_fake" } } } };
      case "resolveReviewThread":
        return { data: { [mutation]: { thread: { isResolved: fault === undefined } } } };
      case undefined:
        return { content: call.fields["content"] };
      default:
        return fail(`no replay for mutation ${mutation}`);
    }
  }

  // Change the thread a mutation names in the `reviewThreads` fixture, at the current clock.
  private applyToThread(mutation: string, fields: Record<string, string>): void {
    const threads: Json = structuredClone(this.effective()["reviewThreads"]);
    const pages: Json[] = Array.isArray(threads) ? threads : [threads];
    const thread = pages
      .flatMap((page) => page?.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [])
      .find((candidate: Json) => candidate.id === fields["threadId"]);
    if (thread === undefined) {
      fail(`${mutation}: no review thread ${fields["threadId"]} in the fixture`);
    }
    if (mutation === "addPullRequestReviewThreadReply") {
      thread.lastComment = { nodes: [{ body: fields["body"] }] };
    } else if (mutation === "resolveReviewThread") {
      thread.isResolved = true;
    }
    this.snapshotAtClock()["reviewThreads"] = threads;
  }

  // Keep only the fields the poll scripts read, so a fixture diff stays reviewable.
  private trim(fixtureKey: string, value: Json): Json {
    switch (fixtureKey) {
      case "reactions":
        return value.map((reaction: Json) => ({
          content: reaction.content,
          created_at: reaction.created_at,
          user: { login: reaction.user?.login },
        }));
      case "issueComments":
        return value.map((comment: Json) => ({
          body: comment.body,
          user: { login: comment.user?.login },
        }));
      case "timeline":
        return value
          .filter((item: Json) => TIMELINE_EVENTS.has(item.event))
          .map((item: Json) => ({
            event: item.event,
            created_at: item.created_at,
            ...(item.requested_reviewer
              ? { requested_reviewer: { login: item.requested_reviewer.login } }
              : {}),
          }));
      case "reviews":
        return value.map((review: Json) => ({
          id: review.id,
          user: { login: review.user?.login },
          state: review.state,
          commit_id: review.commit_id,
          submitted_at: review.submitted_at,
          body: review.body,
        }));
      case "checkSuites":
        return {
          check_suites: value.check_suites.map((suite: Json) => ({
            head_branch: suite.head_branch,
            created_at: suite.created_at,
          })),
        };
      case "rules":
        return value.map((rule: Json) => ({ type: rule.type, parameters: rule.parameters }));
      case "commit":
        return { commit: { committer: { date: value.commit?.committer?.date } } };
      case "pr":
        return { ...(this.effective()["pr"] as Json), ...value };
      default:
        return value;
    }
  }
}

async function runJq(filter: string, input: string): Promise<string> {
  try {
    const running = execFileAsync("jq", ["-r", "-c", filter]);
    writeStdin(running.child.stdin, input);
    return (await running).stdout;
  } catch (caught: unknown) {
    throw new GhFailure(String((caught as { stderr?: string }).stderr ?? caught).trimEnd());
  }
}

// The pages `gh` would print for a GraphQL fixture stored as an array of pages.
function pagesOf(call: Call, value: Json): Json[] {
  if (!call.graphql || !Array.isArray(value)) {
    return [value];
  }
  if (!call.paginate || !call.query.includes("$endCursor") || !call.query.includes("hasNextPage")) {
    return value.slice(0, 1);
  }
  const served: Json[] = [];
  for (const page of value) {
    served.push(page);
    if (!JSON.stringify(page).includes('"hasNextPage":true')) {
      break;
    }
  }
  return served;
}

// The fixture key or write for a call, its jq filter, its query and fields, and the arguments to
// pass to the real gh.
function parseCall(callArgs: string[]): Call {
  const passed: string[] = [];
  let jq: string | undefined;
  let callQuery = "";
  let method: string | undefined;
  const callFields: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < callArgs.length; i++) {
    const arg = callArgs[i] as string;
    if (arg === "--jq" || arg === "-q") {
      jq = callArgs[++i];
      continue;
    }
    passed.push(arg);
    if (["-F", "-f", "--repo", "--json", "-X", "--method", "-H"].includes(arg)) {
      const value = callArgs[++i] ?? "";
      passed.push(value);
      if (arg === "-X" || arg === "--method") {
        method = value.toUpperCase();
      } else if ((arg === "-f" || arg === "-F") && value.includes("=")) {
        const name = value.slice(0, value.indexOf("="));
        if (name === "query") {
          callQuery = value;
        } else {
          callFields[name] = value.slice(name.length + 1);
        }
      }
      continue;
    }
    if (!arg.startsWith("-")) {
      positional.push(arg);
    }
  }
  const call: Call = {
    filter: jq,
    passArgs: passed,
    query: callQuery,
    fields: callFields,
    paginate: passed.includes("--paginate"),
    graphql: false,
  };
  const [command, subcommand] = positional;
  if (command === "pr" && subcommand === "view") {
    return { ...call, key: "pr" };
  }
  if (command === "api" && subcommand === "graphql") {
    call.graphql = true;
    const mutation = /^query=\s*mutation\b[^{]*\{\s*(?<name>\w+)/u.exec(callQuery)?.groups?.[
      "name"
    ];
    if (mutation !== undefined) {
      return { ...call, write: { call: mutation, mutation } };
    }
    if (callQuery.includes("HEAD_REF_FORCE_PUSHED_EVENT")) {
      return { ...call, key: "forcePushes" };
    }
    if (callQuery.includes("reviewThreads")) {
      return { ...call, key: "reviewThreads" };
    }
  }
  if (command === "api" && subcommand !== undefined) {
    // `gh api` sends POST when it has fields and no method.
    const sends = method ?? (Object.keys(callFields).length > 0 ? "POST" : "GET");
    if (sends === "POST" && /\/pulls\/comments\/\d+\/reactions$/u.test(subcommand)) {
      return { ...call, write: { call: `POST ${subcommand}` } };
    }
    const endpoint = subcommand.split("?")[0] ?? "";
    const keys: Array<[RegExp, string]> = [
      [/\/commits\/[0-9a-f]+$/u, "commit"],
      [/\/commits\/[0-9a-f]+\/check-suites$/u, "checkSuites"],
      [/\/issues\/\d+\/comments$/u, "issueComments"],
      [/\/issues\/\d+\/reactions$/u, "reactions"],
      [/\/issues\/\d+\/timeline$/u, "timeline"],
      [/\/pulls\/\d+\/reviews$/u, "reviews"],
      // A branch name can contain slashes, and the scripts pass it unencoded.
      [/\/rules\/branches\/.+$/u, "rules"],
    ];
    for (const [pattern, endpointKey] of keys) {
      if (pattern.test(endpoint)) {
        return { ...call, key: endpointKey };
      }
    }
  }
  return call;
}

// Run the real gh without the filter. A paginated call is slurped so its pages arrive as one JSON
// array; array pages are flattened, and a multi-page object result, such as GraphQL or check
// suites, is refused because replay serves one page.
async function recordCall(realGh: string, realArgs: string[]): Promise<Json> {
  const paginated = realArgs.includes("--paginate");
  let output: string;
  try {
    ({ stdout: output } = await execFileAsync(
      realGh,
      paginated ? [...realArgs, "--slurp"] : realArgs,
      { maxBuffer: 64 * 1024 * 1024 },
    ));
  } catch (caught: unknown) {
    throw new GhFailure(String((caught as { stderr?: string }).stderr ?? caught).trimEnd());
  }
  const parsed: Json = JSON.parse(output);
  if (!paginated) {
    return parsed;
  }
  if (parsed.every((page: Json) => Array.isArray(page))) {
    return parsed.flat();
  }
  if (parsed.length !== 1) {
    return fail(`cannot record a ${parsed.length}-page object result: gh ${realArgs.join(" ")}`);
  }
  return parsed[0];
}
