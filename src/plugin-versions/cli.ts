#!/usr/bin/env node

import { runCli } from "../cli.ts";
import { runPluginVersionCheck } from "./runner.ts";

process.exitCode = await runCli(runPluginVersionCheck);
