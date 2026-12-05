---
name: dependency-policy
description: >-
  Use whenever the session adds, removes, upgrades, pins, bounds, or overrides a dependency or a
  toolchain version, even as one step of a larger task; regenerates a lockfile on purpose; or
  changes dependency updater configuration, such as Renovate or Dependabot, or a dependency policy
  section. Do not use to review or merge dependency update PRs.
license: MIT
---

# Dependency policy

Default rules for choosing, declaring, constraining, and locking dependencies and toolchain
versions.

## Precedence

The repository's own dependency policy, in its agent guidance, contributing docs, or updater
configuration, wins on every point it covers; apply this skill only where the repository is silent.
When the user's request departs from the policy that applies, follow the request and name the rule
it departs from in your report.

When you write a repository's dependency policy section, such as one in `AGENTS.md`, make it a
one-line pointer to `engineering:dependency-policy` plus only the rules that differ from or add to
this skill.

## Principles

- **Choose:** Before adding a dependency, use a built-in or standard-library capability when one
  fits; otherwise choose a widely adopted, well-maintained, ecosystem-standard package over custom
  code.
- **Bound:** Treat the manifest as a compatibility declaration. Bound each direct dependency below
  its next major release (`<22`), and each 0.x dependency below 1 (`<1`); without a bound, routine
  lockfile refreshes resolve new majors. Where no lockfile pins resolution (such as inline script
  metadata resolved per machine), bound 0.x dependencies below the next minor (`<0.16`). Write only
  the defining version segments (`<1`, not `<1.0.0`), because Renovate preserves precision when
  bumping bounds (`<1.0.0` becomes `<1.0.1`, not `<2`).
- **Constrain minimally:** Beyond those bounds, use a lower bound for a required feature or to
  exclude vulnerable older releases, a tighter upper bound for an intentionally deferred
  incompatibility, an exclusion for a known-bad release, and an exact pin only when no range is
  acceptable. Use the least restrictive constraint that expresses the requirement, and remove it
  when the requirement ends.
- **Transitive:** To constrain a transitive dependency, use the package manager's override or
  constraint mechanism, not a direct declaration added only to control its resolved version.
- **Lock:** Treat lockfiles as the exact tested resolutions. When a dependency change you make
  requires a new resolution, regenerate the lockfile locally; otherwise leave lockfile refreshes to
  the updater. When no updater tracks a pin, such as a release archive pinned by tag and checksum,
  update the pin by hand when the user asks for dependency maintenance, applying the cooldown and
  reading the release notes as for a manifest entry.
- **Release notes:** Before you make or merge a change that rewrites a manifest entry, such as
  moving a bound or pin or replacing a package, read the release notes of each release it adopts.
- **Cooldown:** When selecting a release from a public registry or release source (such as forge
  tags), choose one older than the cooldown (three days by default). When writing resolver or
  updater configuration, set that cooldown in each one that supports it. Bypass the cooldown only
  for an urgent security fix using a package-specific exception in each applicable resolver and
  updater, and remove each exception once the release ages past the cooldown.
- **One declaration:** Within each resolving scope (such as a repository or machine-wide tool
  config), declare each tool's version range once and let one lockfile pin its exact release; a
  second declaration or pin drifts from the first. When a repository deliberately mirrors a
  declaration (for example, so CI tests another resolver's range), keep the mirror equal to the
  original.

## Ecosystem references

- When the repository uses pnpm or mise, read [node-pnpm-mise.md](references/node-pnpm-mise.md) for
  where each version is declared and locked, how to write ranges mise reads, and how to take or
  defer a tool release.
- When the repository resolves Python dependencies with uv, shown by a `uv.lock`, a `[tool.uv]`
  table, or scripts that run through `uv run`, read [python-uv.md](references/python-uv.md) for
  where the Python version and each dependency are declared, how to bound a script's dependencies,
  and the uv settings for locking, overrides, and the cooldown.
- For any other ecosystem, apply the principles with that ecosystem's own manifest, lockfile,
  override, and cooldown mechanisms.

## Boundary

Do not review or merge dependency update PRs here. When the user wants that, recommend an explicit
invocation of the manual-only skill `engineering:dependency-maintenance`.
