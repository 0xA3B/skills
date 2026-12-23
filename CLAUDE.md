@AGENTS.md

## Worktrees

- A hook creates the worktrees that `claude --worktree`, `EnterWorktree`, and
  `isolation: "worktree"` make, under `.claude/worktrees/`. After you merge or discard the commits
  of one of these worktrees, run `pnpm worktree:remove <branch>` in the main checkout.
