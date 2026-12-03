#!/usr/bin/env node

import { runNoticesGenerate } from "./runner.js";

process.exitCode = await runNoticesGenerate(process.argv.slice(2), {
  cwd: process.cwd(),
  log: console.log,
  error: console.error,
});
