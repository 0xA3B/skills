# Antigravity ships a separate target extension without a repository marketplace catalog

Antigravity loads plugins from a portable `plugin.json` manifest or from a higher-precedence
`.antigravity-plugin/plugin.json` manifest, and installs catalog plugins only from Google's curated
marketplaces (`antigravity-plugins-official` and `antigravity-plugins-partners`) without supporting
user-added repository marketplace catalogs. Each Antigravity-targeted plugin in this repository
ships an **Antigravity extension** at `.antigravity-plugin/plugin.json` without a marketplace
catalog entry, and `pnpm lint:plugins` enforces schema validity, repository packaging rules, and
alignment with the authoritative portable `plugin.json`. This gives plugins Antigravity presentation
metadata (`displayName`, `logo`, and `suggestedPrompts`) and a per-plugin target declaration.

## Considered options

- **Portable `plugin.json` only.** Antigravity loads the Agent Plugins 1.0.0 manifest directly and
  passes `agy plugin validate --strict` with zero warnings, but drops `displayName`, `logo`, and
  `suggestedPrompts` and leaves no per-plugin surface to declare Antigravity support.
- **`extensions["com.google.antigravity"]` inside `plugin.json`.** Antigravity recognizes the
  namespace but currently ignores presentation fields placed inside it and warns on each key.

## Consequences

- `agy plugin validate` emits one expected warning
  (`plugin.json: ignored: .antigravity-plugin/plugin.json takes precedence`) and loads the plugin as
  a native Antigravity plugin rather than an Agent Plugins 1.0.0 package.
- Plugin targets in this repository do not require a repository marketplace catalog; only targets
  that consume a repository catalog pair their target extension with a catalog entry.
- Omitting `.antigravity-plugin/plugin.json` removes this repository's Antigravity target
  declaration, though Antigravity can still discover a plugin's root `plugin.json` when a user loads
  the entire `plugins/` directory without an `exclude` list in `plugins.json`.
- If Antigravity adds presentation support under `extensions["com.google.antigravity"]` or adds
  user-added repository marketplace catalogs later, this repository can retire
  `.antigravity-plugin/plugin.json` or add a catalog in a follow-up change.
