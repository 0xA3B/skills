#!/usr/bin/env node

import { runCli } from "../cli.ts";
import { runLintPlugins } from "./runner.ts";

process.exitCode = await runCli(runLintPlugins);
